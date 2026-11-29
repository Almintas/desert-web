'use server';

import {
  type AdminSaleWindowDto,
  adminSaleWindowInputSchema,
  parseEurToCents,
  vilniusLocalToUtc,
} from '@desert-web/shared';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api';
import { requireAdmin } from '@/lib/dal';
import { getSessionToken } from '@/lib/session';
import { saleWindowApiErrorState } from './api-errors';
import { type SaleWindowFormState, WINDOW_COMMANDS, type WindowCommand } from './form-state';

const ITEM_KEY = /^items\.(\d+)\.row$/;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

async function adminToken(): Promise<string> {
  await requireAdmin();
  const token = await getSessionToken();
  if (!token) redirect('/login');
  return token;
}

/**
 * FormData -> API input. Dates are entered in Vilnius time (datetime-local) and converted
 * to UTC ISO; prices as text ("12,50") and converted to cents. Form errors (invalid date,
 * price, no item selected) are returned separately, and the invalid values are passed to the schema.
 */
function readSaleWindowForm(formData: FormData) {
  const errors: Record<string, string> = {};

  const date = (key: string): string => {
    const raw = text(formData, key);
    if (!raw) {
      errors[key] = 'Įvesk datą ir laiką';
      return '';
    }
    const utc = vilniusLocalToUtc(raw);
    if (!utc) {
      errors[key] = 'Netinkama data';
      return '';
    }
    return utc.toISOString();
  };

  const integer = (raw: string): number => (/^\d+$/.test(raw) ? Number(raw) : Number.NaN);

  const indexes = [...new Set([...formData.keys()].flatMap((k) => ITEM_KEY.exec(k)?.[1] ?? []))]
    .map(Number)
    .sort((a, b) => a - b);
  const variantIds: string[] = [];
  const items = indexes.map((formIndex, i) => {
    const prefix = `items.${formIndex}`;
    const productId = text(formData, `${prefix}.productId`);
    const variantId = text(formData, `${prefix}.variantId`);
    variantIds.push(variantId);
    if (!productId || !variantId) errors[`items.${i}.variantId`] = 'Pasirink produktą ir variantą';

    const rawPrice = text(formData, `${prefix}.price`);
    const priceCents = parseEurToCents(rawPrice);
    if (priceCents === null) {
      errors[`items.${i}.priceCents`] = rawPrice ? 'Netinkama kaina (pvz., 12,50)' : 'Įvesk kainą';
    }
    return {
      productId,
      variantId,
      priceCents: priceCents ?? Number.NaN,
      quantityTotal: integer(text(formData, `${prefix}.quantityTotal`)),
      // The hidden field is always sent (even with wrapping disabled in the window), so the value is kept.
      giftWrapAllowed: text(formData, `${prefix}.giftWrapAllowed`) !== '0',
    };
  });

  // Gift wrapping: price in euros ("2,00") -> cents. With wrapping disabled the price is only
  // saved (invalid or empty -> 0), so it does not have to be re-entered when enabled again.
  const giftWrapEnabled = text(formData, 'giftWrap.enabled') === 'on';
  const rawGiftWrapPrice = text(formData, 'giftWrap.price');
  const giftWrapPriceCents = parseEurToCents(rawGiftWrapPrice);
  if (giftWrapEnabled && giftWrapPriceCents === null) {
    errors['giftWrap.priceCents'] = rawGiftWrapPrice
      ? 'Netinkama kaina (pvz., 2,00)'
      : 'Įvesk kainą';
  }

  const pickupDates = formData
    .getAll('pickupDates')
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);

  const input = {
    title: text(formData, 'title'),
    opensAt: date('opensAt'),
    closesAt: date('closesAt'),
    // For now only pickup (location and time are in settings): delivery is always disabled
    // (it stays in the data model).
    fulfillment: { pickupAvailable: true, deliveryAvailable: false },
    giftWrap: {
      enabled: giftWrapEnabled,
      priceCents: giftWrapPriceCents ?? (giftWrapEnabled ? Number.NaN : 0),
    },
    // Empty day rows are skipped (a draft may have no days).
    pickupDates,
    items,
  };
  return { input, errors, variantIds, pickupDates };
}

/** Creates (windowId = null) or updates a window. On success redirects to the window page. */
export async function saveSaleWindowAction(
  windowId: string | null,
  _prev: SaleWindowFormState,
  formData: FormData,
): Promise<SaleWindowFormState> {
  const token = await adminToken();
  const { input, errors, variantIds, pickupDates } = readSaleWindowForm(formData);

  const parsed = adminSaleWindowInputSchema.safeParse(input);
  const fieldErrors: Record<string, string> = { ...errors };
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
    }
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return { error: 'Patikrink pažymėtus laukus.', fieldErrors };
  }

  let saved: AdminSaleWindowDto;
  try {
    saved = await apiFetch<AdminSaleWindowDto>(
      windowId ? `/admin/sale-windows/${encodeURIComponent(windowId)}` : '/admin/sale-windows',
      { method: windowId ? 'PUT' : 'POST', body: parsed.data, token },
    );
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/auth/clear');
      return saleWindowApiErrorState(
        error,
        (id) => variantIds.indexOf(id),
        (date) => pickupDates.indexOf(date),
      );
    }
    return { error: 'Nepavyko susisiekti su serveriu. Bandyk vėliau.' };
  }

  redirect(`/sale-windows/${saved.id}?done=${windowId ? 'saved' : 'created'}`);
}

/** Status actions (publish, unpublish, open-now, close-now, cancel, delete). */
export async function saleWindowCommandAction(
  windowId: string,
  _prev: SaleWindowFormState,
  formData: FormData,
): Promise<SaleWindowFormState> {
  const token = await adminToken();
  const command = formData.get('command') as WindowCommand;
  if (!WINDOW_COMMANDS.includes(command)) return { error: 'Nežinomas veiksmas' };

  const path = `/admin/sale-windows/${encodeURIComponent(windowId)}`;
  try {
    await apiFetch(command === 'delete' ? path : `${path}/${command}`, {
      method: command === 'delete' ? 'DELETE' : 'POST',
      token,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/auth/clear');
      const state = saleWindowApiErrorState(error);
      if (error.code === 'WINDOW_HAS_ORDERS') {
        return { ...state, ordersHref: `/orders?window=${encodeURIComponent(windowId)}` };
      }
      if (error.code === 'PICKUP_DATE_REQUIRED' || error.code === 'PICKUP_DATE_BEFORE_CLOSE') {
        return { ...state, editHref: `/sale-windows/${encodeURIComponent(windowId)}/edit` };
      }
      return state;
    }
    return { error: 'Nepavyko susisiekti su serveriu. Bandyk vėliau.' };
  }

  if (command === 'delete') redirect('/sale-windows?done=deleted');
  // An action from the overview (open / close now): we go back to the same place.
  if (formData.get('returnTo') === 'dashboard') redirect(`/?done=${command}`);
  redirect(`/sale-windows/${windowId}?done=${command}`);
}
