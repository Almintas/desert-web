'use server';

import {
  type CreateOrderResponse,
  createOrderInputSchema,
  ORDER_ITEM_ERROR_CODES,
  type OrderItemProblemDto,
} from '@desert-web/shared';
import { updateTag } from 'next/cache';
import { API_TIMEOUT_CODE, ApiError, apiFetch } from '@/lib/api';
import { forwardedClientHeaders } from '@/lib/client-headers';
import { ordersDisabledReason, webEnv } from '@/lib/env';
import {
  NETWORK_ERROR_MESSAGE,
  SHOP_ERROR_MESSAGE,
  TIMEOUT_MESSAGE,
  TOO_MANY_REQUESTS_MESSAGE,
  TURNSTILE_FAILED_MESSAGE,
  TURNSTILE_UNAVAILABLE_MESSAGE,
} from '@/lib/order-errors';
import { loadCurrentWindows, SALE_WINDOWS_TAG } from '@/lib/window';
import type { CheckoutField, CheckoutState } from './checkout-state';

const FIELD_BY_PATH: Record<string, CheckoutField> = {
  'customer.name': 'name',
  'customer.email': 'email',
  'customer.phone': 'phone',
  'fulfillment.notes': 'notes',
  pickupDate: 'pickupDate',
};

/** Serverio konfigūracijos klaida (ne pirkėjo): detalės tik serverio loguose. */
const ORDER_UNAVAILABLE_MESSAGE = 'Užsakymo pateikti nepavyko. Bandykite vėliau.';

const CLOSED_MESSAGE =
  'Pardavimas ką tik baigėsi, todėl užsakymo pateikti nebegalima. Jūsų krepšelis neišsiųstas.';

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

function parseItems(
  raw: string,
): { variantId: string; quantity: number; giftWrapQuantity?: number }[] {
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data)
      ? data.map((i: { variantId?: unknown; quantity?: unknown; giftWrapQuantity?: unknown }) => ({
          variantId: String(i?.variantId ?? ''),
          quantity: Number(i?.quantity),
          ...(i?.giftWrapQuantity === undefined
            ? {}
            : { giftWrapQuantity: Number(i.giftWrapQuantity) }),
        }))
      : [];
  } catch {
    return [];
  }
}

function problemsFrom(body: unknown): OrderItemProblemDto[] {
  const items = (body as { details?: { items?: unknown } } | null)?.details?.items;
  return Array.isArray(items)
    ? items.filter(
        (p): p is OrderItemProblemDto =>
          !!p && typeof p.variantId === 'string' && typeof p.allowed === 'number',
      )
    : [];
}

/**
 * Pateikia užsakymą: POST /orders iš serverio su pirkėjo IP (X-Client-IP + INTERNAL_API_SECRET).
 * Visada tik atsiėmimas. clientRequestId sugeneruoja naršyklė vienam pateikimo bandymui ir
 * siunčia tą patį kartojant, todėl dvigubas paspaudimas ar pakartojimas sukuria vieną užsakymą.
 */
export async function placeOrderAction(
  _prev: CheckoutState,
  formData: FormData,
): Promise<CheckoutState> {
  // Produkcijoje be INTERNAL_API_SECRET ar Turnstile site key užsakymo nesiunčiam: API visus
  // pirkėjus ribotų kaip vieną (Vercel IP) arba atmestų tokeną. Žr. lib/env.ts.
  const disabledReason = ordersDisabledReason(webEnv());
  if (disabledReason) {
    console.error(`[web] ${disabledReason}`);
    return { status: 'error', message: ORDER_UNAVAILABLE_MESSAGE };
  }

  const windowId = text(formData, 'saleWindowId');
  const notes = text(formData, 'notes').trim();
  const input = {
    clientRequestId: text(formData, 'clientRequestId'),
    saleWindowId: windowId,
    customer: {
      name: text(formData, 'name'),
      email: text(formData, 'email'),
      phone: text(formData, 'phone'),
    },
    items: parseItems(text(formData, 'items')),
    fulfillment: { method: 'pickup' as const, notes: notes || undefined },
    // Tik kai lange kelios dienos (viena nustatoma API pusėje).
    pickupDate: text(formData, 'pickupDate').trim() || undefined,
    turnstileToken: text(formData, 'turnstileToken').trim() || undefined,
  };

  const parsed = createOrderInputSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<CheckoutField, string>> = {};
    let other: string | undefined;
    for (const issue of parsed.error.issues) {
      const field = FIELD_BY_PATH[issue.path.map(String).join('.')];
      if (field) fieldErrors[field] ??= issue.message;
      else other ??= issue.message;
    }
    if (Object.keys(fieldErrors).length > 0) {
      return { status: 'error', message: 'Patikrinkite pažymėtus laukus.', fieldErrors };
    }
    return {
      status: 'error',
      message:
        input.items.length === 0
          ? 'Krepšelis tuščias.'
          : `Nepavyko pateikti užsakymo (${other ?? 'netinkami duomenys'}). Atnaujinkite puslapį ir bandykite dar kartą.`,
    };
  }

  let created: CreateOrderResponse;
  try {
    created = await apiFetch<CreateOrderResponse>('/orders', {
      method: 'POST',
      body: parsed.data,
      headers: await forwardedClientHeaders(),
    });
  } catch (error) {
    // Bet kokia klaida rodoma formoje (niekada ne bendras klaidos puslapis).
    if (!(error instanceof ApiError)) {
      console.error('[web] POST /orders failed', error);
      return { status: 'error', message: NETWORK_ERROR_MESSAGE };
    }
    const code = error.code;
    if (code === 'SALE_WINDOW_CLOSED' || code === 'SALE_WINDOW_NOT_FOUND') {
      return { status: 'closed', message: CLOSED_MESSAGE };
    }
    if (code && (ORDER_ITEM_ERROR_CODES as readonly string[]).includes(code)) {
      const current = await loadCurrentWindows();
      const saleWindow = current?.openWindows.find((w) => w.id === windowId);
      if (!saleWindow) {
        return { status: 'closed', message: CLOSED_MESSAGE };
      }
      return {
        status: 'stock',
        message: error.message,
        window: saleWindow,
        problems: problemsFrom(error.body),
      };
    }
    if (code === 'GIFT_WRAP_UNAVAILABLE') {
      // Pakavimą adminas ką tik išjungė (lange ar prekei): išimam jį iš krepšelio, kiekiai lieka.
      const current = await loadCurrentWindows();
      const saleWindow = current?.openWindows.find((w) => w.id === windowId);
      if (!saleWindow) {
        return { status: 'closed', message: CLOSED_MESSAGE };
      }
      return {
        status: 'gift-wrap',
        message: error.message,
        window: saleWindow,
        variantIds: problemsFrom(error.body).map((p) => p.variantId),
      };
    }
    if (code === 'INVALID_PICKUP_DATE') {
      // Dienos galėjo pasikeisti: grąžinam naują lango vaizdą, kad pirkėjas pasirinktų iš naujų.
      const current = await loadCurrentWindows();
      const saleWindow = current?.openWindows.find((w) => w.id === windowId);
      if (!saleWindow) return { status: 'closed', message: CLOSED_MESSAGE };
      return {
        status: 'error',
        message: 'Pasirinkite atsiėmimo dieną.',
        fieldErrors: { pickupDate: error.message },
        window: saleWindow,
      };
    }
    if (code === API_TIMEOUT_CODE) {
      console.error('[web] POST /orders:', error.message);
      return { status: 'error', message: TIMEOUT_MESSAGE };
    }
    if (code === 'IDEMPOTENCY_CONFLICT') {
      return { status: 'error', message: error.message, resetRequestId: true };
    }
    if (code === 'FULFILLMENT_NOT_AVAILABLE') {
      return {
        status: 'error',
        message: 'Šiame pardavime atsiėmimas negalimas. Susisiekite su mumis.',
      };
    }
    if (error.status === 429 || code === 'TOO_MANY_REQUESTS') {
      return { status: 'error', message: TOO_MANY_REQUESTS_MESSAGE };
    }
    if (code === 'TURNSTILE_FAILED') {
      return { status: 'error', message: TURNSTILE_FAILED_MESSAGE };
    }
    if (code === 'TURNSTILE_UNAVAILABLE') {
      return { status: 'error', message: TURNSTILE_UNAVAILABLE_MESSAGE };
    }
    if (code === 'FORBIDDEN_CLIENT') {
      // Web ir API INTERNAL_API_SECRET nesutampa: konfigūracijos klaida, ne pirkėjo.
      console.error(
        '[web] API rejected POST /orders: FORBIDDEN_CLIENT (check INTERNAL_API_SECRET)',
      );
      return { status: 'error', message: SHOP_ERROR_MESSAGE };
    }
    if (error.status === 400) {
      const issues =
        (error.body as { issues?: { path: string; message: string }[] } | null)?.issues ?? [];
      const fieldErrors: Partial<Record<CheckoutField, string>> = {};
      for (const issue of issues) {
        const field = FIELD_BY_PATH[issue.path];
        if (field) fieldErrors[field] ??= issue.message;
      }
      if (Object.keys(fieldErrors).length > 0) {
        return { status: 'error', message: 'Patikrinkite pažymėtus laukus.', fieldErrors };
      }
    }
    if (error.status >= 500) console.error('[web] POST /orders', error.status, error.body);
    return {
      status: 'error',
      message: error.status >= 500 ? SHOP_ERROR_MESSAGE : error.message,
    };
  }

  // Likučiai pasikeitė: pagrindinis puslapis (talpinamas) iškart rodo naujus.
  updateTag(SALE_WINDOWS_TAG);
  return { status: 'success', accessToken: created.accessToken, windowId };
}
