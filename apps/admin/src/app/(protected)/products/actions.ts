'use server';

import {
  type AdminProductInput,
  adminProductInputSchema,
  type AdminProductDto,
  parseEurToCents,
  type VariantInUseErrorBody,
} from '@desert-web/shared';
import { redirect } from 'next/navigation';
import { ApiError, type ApiIssue, apiFetch } from '@/lib/api';
import { requireAdmin } from '@/lib/dal';
import { getSessionToken } from '@/lib/session';
import { FIELD, type ProductFormState } from './form-state';

const VARIANT_KEY = /^variants\.(\d+)\.name$/;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

/** Allergen field errors (allergens.2) are shown on the whole field. */
function fieldKey(path: string): string {
  return path.startsWith('allergens.') ? 'allergens' : path;
}

function addErrors(target: Record<string, string>, issues: ApiIssue[]): void {
  for (const issue of issues) {
    const key = fieldKey(issue.path);
    target[key] ??= issue.message;
  }
}

/**
 * FormData -> API input. Prices are entered as text ("12,50") and converted to cents;
 * an invalid price error is returned separately, and NaN is passed to the schema.
 */
function readProductForm(formData: FormData): {
  input: Record<string, unknown>;
  priceErrors: Record<string, string>;
} {
  const priceErrors: Record<string, string> = {};
  const indexes = [...new Set([...formData.keys()].flatMap((k) => VARIANT_KEY.exec(k)?.[1] ?? []))]
    .map(Number)
    .sort((a, b) => a - b);

  const variants = indexes.map((formIndex, i) => {
    const prefix = `variants.${formIndex}`;
    const rawPrice = text(formData, `${prefix}.price`);
    const priceCents = parseEurToCents(rawPrice);
    if (priceCents === null) {
      priceErrors[`variants.${i}.priceCents`] = rawPrice.trim()
        ? 'Netinkama kaina (pvz., 12,50)'
        : 'Įvesk kainą';
    }
    const id = text(formData, `${prefix}.id`).trim();
    return {
      ...(id ? { id } : {}),
      name: text(formData, `${prefix}.name`),
      priceCents: priceCents ?? Number.NaN,
    };
  });

  const specialOrderEnabled = formData.get(FIELD.specialOrderEnabled) === 'on';
  const rawMin = text(formData, FIELD.specialOrderMinQuantity).trim();
  // With special orders disabled an empty minimum quantity does not block saving.
  const minQuantity = rawMin ? Number(rawMin) : specialOrderEnabled ? Number.NaN : 1;

  return {
    input: {
      // The slug is not shown in the form: on create the API builds it from the name, on edit it keeps the existing one.
      name: text(formData, FIELD.name),
      category: text(formData, FIELD.category),
      description: text(formData, FIELD.description),
      // The checked EU 14 allergen codes (old free-text entries are not saved).
      allergens: formData.getAll(FIELD.allergens).filter((a): a is string => typeof a === 'string'),
      variants,
      specialOrder: { enabled: specialOrderEnabled, minQuantity },
      isActive: formData.get(FIELD.isActive) === 'on',
    },
    priceErrors,
  };
}

function apiErrorState(error: ApiError): ProductFormState {
  switch (error.code) {
    case 'SLUG_TAKEN':
      return { error: error.message };
    case 'VARIANT_IN_USE': {
      const body = error.body as VariantInUseErrorBody;
      return { error: error.message, saleWindows: body.saleWindows ?? [] };
    }
    case 'VARIANT_NOT_FOUND':
      return {
        error: `${error.message}. Atnaujink puslapį: produktas galėjo būti pakeistas kitame lange.`,
      };
    case 'PRODUCT_NOT_FOUND':
      return { error: 'Produktas nerastas: galbūt jis buvo pašalintas.' };
  }
  const fieldErrors: Record<string, string> = {};
  addErrors(fieldErrors, error.issues);
  if (Object.keys(fieldErrors).length > 0) {
    return { error: 'Patikrink pažymėtus laukus.', fieldErrors };
  }
  return { error: error.message };
}

/**
 * Creates (productId = null) or updates a product. After an update redirects to /products,
 * and after creating a new product to its edit page. If images were selected on create
 * (FIELD.withImages), `createdId` is returned: the browser uploads the images and then redirects.
 */
export async function saveProductAction(
  productId: string | null,
  _prev: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  await requireAdmin();
  const token = await getSessionToken();
  if (!token) redirect('/login');

  const { input, priceErrors } = readProductForm(formData);
  const parsed = adminProductInputSchema.safeParse(input);
  const fieldErrors: Record<string, string> = { ...priceErrors };
  if (!parsed.success) {
    addErrors(
      fieldErrors,
      parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
    );
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return { error: 'Patikrink pažymėtus laukus.', fieldErrors };
  }

  const body: AdminProductInput = parsed.data;
  let saved: AdminProductDto;
  try {
    saved = await apiFetch<AdminProductDto>(
      productId ? `/admin/products/${encodeURIComponent(productId)}` : '/admin/products',
      { method: productId ? 'PUT' : 'POST', body, token },
    );
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/auth/clear');
      return apiErrorState(error);
    }
    return { error: 'Nepavyko susisiekti su serveriu. Bandyk vėliau.' };
  }

  if (!productId && formData.get(FIELD.withImages) === '1') return { createdId: saved.id };

  // A new product: to the edit page, so images can be added right away.
  redirect(productId ? '/products?saved=updated' : `/products/${saved.id}?created=1`);
}
