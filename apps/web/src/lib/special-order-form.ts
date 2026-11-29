import {
  createSpecialOrderInputSchema,
  formatCalendarDay,
  formatPackages,
  isCalendarDate,
  SPECIAL_ORDER_MAX_QUANTITY,
  type SpecialOrderProductDto,
} from '@desert-web/shared';
import {
  SHOP_ERROR_MESSAGE,
  SPECIAL_TIMEOUT_MESSAGE,
  TOO_MANY_REQUESTS_MESSAGE,
  TURNSTILE_FAILED_MESSAGE,
  TURNSTILE_UNAVAILABLE_MESSAGE,
} from './order-errors';

/**
 * Special order form logic (no React and no server): line selection, minimum
 * quantity, estimated total, validation before submitting and turning API errors into form state.
 */

/** Fields whose errors are shown next to the fields themselves (`items`: the dessert list error). */
export type SpecialOrderField =
  'name' | 'email' | 'phone' | 'desiredDate' | 'customerNotes' | 'items';

export type FieldErrors = Partial<Record<SpecialOrderField, string>>;

/** Entered quantities by variantId (as typed in the field: empty = 0). */
export type QuantityValues = Readonly<Record<string, string>>;

export interface SpecialOrderLine {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  quantity: number;
  priceCents: number;
  minQuantity: number;
}

export interface SpecialOrderFormValues {
  name: string;
  email: string;
  phone: string;
  desiredDate: string;
  customerNotes: string;
}

export const CUSTOMER_NOTES_MAX = 2000;

export const CHECK_FIELDS_MESSAGE = 'Patikrinkite pažymėtus laukus.';
export const NO_ITEMS_MESSAGE = 'Pasirinkite bent vieną desertą ir jo kiekį.';
export const NO_DATE_MESSAGE = 'Pasirinkite pageidaujamą datą';
export const DISABLED_MESSAGE =
  'Šiuo metu specialių užsakymų nepriimame. Jūsų užklausa neišsiųsta.';
export const QUANTITY_FIX_MESSAGE =
  'Kai kurių desertų kiekis mažesnis nei leidžiama. Pataisykite pažymėtus kiekius.';
export const UNAVAILABLE_MESSAGE =
  'Kai kurių desertų specialiu užsakymu užsakyti nebegalima: juos pašalinome iš užklausos. Patikrinkite užklausą ir pateikite ją dar kartą arba atnaujinkite puslapį.';

// --- Quantities ---

/** Field value -> quantity. Empty: 0; not an integer: NaN. */
export function parseQuantity(raw: string | undefined): number {
  const value = (raw ?? '').trim();
  if (value === '') return 0;
  return /^\d+$/.test(value) ? Number(value) : Number.NaN;
}

/** Digits only, no leading zeros, not longer than the maximum quantity ("007" -> "7"). */
export function sanitizeQuantityInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.slice(0, String(SPECIAL_ORDER_MAX_QUANTITY).length);
}

/** "+": from 0 straight to the minimum quantity (a smaller one would not fit anyway). */
export function stepUp(quantity: number, minQuantity: number): number {
  const q = Number.isFinite(quantity) ? quantity : 0;
  return q < minQuantity ? minQuantity : Math.min(q + 1, SPECIAL_ORDER_MAX_QUANTITY);
}

/** "−": from the minimum quantity (or less) straight to 0, i.e. the line is removed. */
export function stepDown(quantity: number, minQuantity: number): number {
  const q = Number.isFinite(quantity) ? quantity : 0;
  return q <= minQuantity ? 0 : q - 1;
}

/** One line's quantity error or null (0 means "not selected", not an error). */
export function quantityError(quantity: number, minQuantity: number): string | null {
  if (Number.isNaN(quantity)) return 'Įveskite sveikąjį skaičių';
  if (quantity === 0) return null;
  if (quantity < minQuantity) return `Mažiausias kiekis: ${formatPackages(minQuantity)}`;
  if (quantity > SPECIAL_ORDER_MAX_QUANTITY) {
    return `Daugiausia ${formatPackages(SPECIAL_ORDER_MAX_QUANTITY)}`;
  }
  return null;
}

/** All quantity errors by variantId. */
export function quantityErrors(
  products: readonly SpecialOrderProductDto[],
  quantities: QuantityValues,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const product of products) {
    for (const variant of product.variants) {
      const error = quantityError(parseQuantity(quantities[variant.id]), product.minQuantity);
      if (error) errors[variant.id] = error;
    }
  }
  return errors;
}

/** Lines whose quantity > 0 (product and variant order). Invalid quantities are skipped. */
export function selectedLines(
  products: readonly SpecialOrderProductDto[],
  quantities: QuantityValues,
): SpecialOrderLine[] {
  return products.flatMap((product) =>
    product.variants.flatMap((variant) => {
      const quantity = parseQuantity(quantities[variant.id]);
      if (!(quantity > 0)) return [];
      return [
        {
          productId: product.id,
          variantId: variant.id,
          productName: product.name,
          variantName: variant.name,
          quantity,
          priceCents: variant.priceCents,
          minQuantity: product.minQuantity,
        },
      ];
    }),
  );
}

/** The estimated total by base prices (in cents). */
export function estimatedTotalCents(lines: readonly SpecialOrderLine[]): number {
  return lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
}

// --- Validation ---

const FIELD_BY_PATH: Record<string, SpecialOrderField> = {
  'customer.name': 'name',
  'customer.email': 'email',
  'customer.phone': 'phone',
  desiredDate: 'desiredDate',
  customerNotes: 'customerNotes',
};

/** API or Zod error paths -> field errors (the first one for each field). */
export function fieldErrorsFromIssues(
  issues: readonly { path: string; message: string }[],
): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const field = FIELD_BY_PATH[issue.path] ?? (issue.path.startsWith('items') ? 'items' : null);
    if (field) errors[field] ??= issue.message;
  }
  return errors;
}

/** Date limits (inclusive) from the config; messages as in the API. */
export function desiredDateError(
  date: string,
  limits: { earliestDate: string; latestDate: string },
): string | null {
  if (!isCalendarDate(date)) return null; // the schema checks the format
  if (date < limits.earliestDate) {
    return `Anksčiausia galima data: ${formatCalendarDay(limits.earliestDate)}`;
  }
  if (date > limits.latestDate) {
    return `Vėliausia galima data: ${formatCalendarDay(limits.latestDate)}`;
  }
  return null;
}

/** Any valid UUID for checking the schema (the real ID is added when submitting). */
const PLACEHOLDER_REQUEST_ID = '00000000-0000-4000-8000-000000000000';

export interface ClientValidation {
  ok: boolean;
  fieldErrors: FieldErrors;
  quantityErrors: Record<string, string>;
}

/**
 * The check in the browser before submitting: the same schema as the API (createSpecialOrderInputSchema),
 * the minimum quantity and the date limits from the config.
 */
export function validateSpecialOrder(
  values: SpecialOrderFormValues,
  products: readonly SpecialOrderProductDto[],
  quantities: QuantityValues,
  limits: { earliestDate: string; latestDate: string },
): ClientValidation {
  const qtyErrors = quantityErrors(products, quantities);
  const lines = selectedLines(products, quantities);
  const parsed = createSpecialOrderInputSchema.safeParse({
    clientRequestId: PLACEHOLDER_REQUEST_ID,
    customer: { name: values.name, email: values.email, phone: values.phone },
    desiredDate: values.desiredDate,
    items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
    customerNotes: values.customerNotes,
  });
  const fieldErrors = parsed.success
    ? {}
    : fieldErrorsFromIssues(
        parsed.error.issues.map((i) => ({
          path: i.path.map(String).join('.'),
          message: i.message,
        })),
      );
  if (lines.length === 0) {
    // An invalid quantity is already marked on the line; otherwise we ask to select something.
    if (Object.keys(qtyErrors).length === 0) fieldErrors.items = NO_ITEMS_MESSAGE;
    else delete fieldErrors.items;
  }
  if (values.desiredDate.trim() === '') fieldErrors.desiredDate = NO_DATE_MESSAGE;
  const dateError = desiredDateError(values.desiredDate.trim(), limits);
  if (dateError) fieldErrors.desiredDate ??= dateError;
  return {
    ok: Object.keys(fieldErrors).length === 0 && Object.keys(qtyErrors).length === 0,
    fieldErrors,
    quantityErrors: qtyErrors,
  };
}

// --- Server Action state ---

export type SpecialOrderFormState =
  | { status: 'idle' }
  | { status: 'success'; accessToken: string }
  | {
      status: 'error';
      message: string;
      fieldErrors?: FieldErrors;
      /** Quantity errors on the lines (variantId -> text). */
      quantityErrors?: Record<string, string>;
      /** A new minimum quantity from the API (the admin has just changed it). */
      minimums?: Record<string, number>;
      /** Variants that can no longer be ordered: the form removes and marks them. */
      unavailableVariantIds?: string[];
      /** New date limits from the API (e.g. after midnight). */
      dateLimits?: { earliestDate?: string; latestDate?: string };
      /** The request ID was already used for another customer: the browser must generate a new one. */
      resetRequestId?: boolean;
    }
  /** Special orders have just been disabled: the form is locked. */
  | { status: 'disabled'; message: string };

export interface ApiFailure {
  status: number;
  /** The error response body (`code`, `details`, `issues`). */
  body: unknown;
  /** The API message (in Lithuanian). */
  message: string;
}

const detailsOf = (body: unknown): Record<string, unknown> => {
  const details = (body as { details?: unknown } | null)?.details;
  return details && typeof details === 'object' ? (details as Record<string, unknown>) : {};
};

const detailItems = (body: unknown): Record<string, unknown>[] => {
  const items = detailsOf(body).items;
  return Array.isArray(items)
    ? items.filter((i): i is Record<string, unknown> => !!i && typeof i === 'object')
    : [];
};

const calendarDateOrUndefined = (v: unknown) =>
  typeof v === 'string' && isCalendarDate(v) ? v : undefined;

/**
 * API error -> form state. `log`: what to write to the server logs (a configuration or
 * server error, not the customer's).
 */
export function stateFromApiError(error: ApiFailure): {
  state: SpecialOrderFormState;
  log?: string;
} {
  const code = (error.body as { code?: unknown } | null)?.code;
  switch (code) {
    case 'QUANTITY_BELOW_MINIMUM': {
      const quantityErrors: Record<string, string> = {};
      const minimums: Record<string, number> = {};
      for (const item of detailItems(error.body)) {
        if (typeof item.variantId !== 'string' || typeof item.minimum !== 'number') continue;
        quantityErrors[item.variantId] = `Mažiausias kiekis: ${formatPackages(item.minimum)}`;
        minimums[item.variantId] = item.minimum;
      }
      return {
        state: { status: 'error', message: QUANTITY_FIX_MESSAGE, quantityErrors, minimums },
      };
    }
    case 'PRODUCT_NOT_AVAILABLE':
      return {
        state: {
          status: 'error',
          message: UNAVAILABLE_MESSAGE,
          unavailableVariantIds: detailItems(error.body)
            .map((i) => i.variantId)
            .filter((id): id is string => typeof id === 'string'),
        },
      };
    case 'DESIRED_DATE_TOO_EARLY':
    case 'DESIRED_DATE_TOO_LATE': {
      const details = detailsOf(error.body);
      const earliestDate = calendarDateOrUndefined(details.earliestDate);
      const latestDate = calendarDateOrUndefined(details.latestDate);
      const message =
        code === 'DESIRED_DATE_TOO_EARLY'
          ? earliestDate
            ? `Anksčiausia galima data: ${formatCalendarDay(earliestDate)}`
            : error.message
          : latestDate
            ? `Vėliausia galima data: ${formatCalendarDay(latestDate)}`
            : error.message;
      return {
        state: {
          status: 'error',
          message: CHECK_FIELDS_MESSAGE,
          fieldErrors: { desiredDate: message },
          dateLimits: {
            ...(earliestDate ? { earliestDate } : {}),
            ...(latestDate ? { latestDate } : {}),
          },
        },
      };
    }
    case 'SPECIAL_ORDERS_DISABLED':
      return { state: { status: 'disabled', message: DISABLED_MESSAGE } };
    case 'IDEMPOTENCY_CONFLICT':
      return { state: { status: 'error', message: error.message, resetRequestId: true } };
    case 'TURNSTILE_FAILED':
      return { state: { status: 'error', message: TURNSTILE_FAILED_MESSAGE } };
    case 'TURNSTILE_UNAVAILABLE':
      return { state: { status: 'error', message: TURNSTILE_UNAVAILABLE_MESSAGE } };
    case 'API_TIMEOUT':
      return {
        state: { status: 'error', message: SPECIAL_TIMEOUT_MESSAGE },
        log: `POST /special-orders: ${error.message}`,
      };
    case 'FORBIDDEN_CLIENT':
      return {
        state: { status: 'error', message: SHOP_ERROR_MESSAGE },
        log: 'API rejected POST /special-orders: FORBIDDEN_CLIENT (check INTERNAL_API_SECRET)',
      };
  }
  if (error.status === 429 || code === 'TOO_MANY_REQUESTS') {
    return { state: { status: 'error', message: TOO_MANY_REQUESTS_MESSAGE } };
  }
  if (error.status === 400) {
    const issues = (error.body as { issues?: unknown } | null)?.issues;
    const fieldErrors = fieldErrorsFromIssues(
      Array.isArray(issues)
        ? issues.filter(
            (i): i is { path: string; message: string } =>
              !!i && typeof i.path === 'string' && typeof i.message === 'string',
          )
        : [],
    );
    if (Object.keys(fieldErrors).length > 0) {
      return { state: { status: 'error', message: CHECK_FIELDS_MESSAGE, fieldErrors } };
    }
  }
  if (error.status >= 500) {
    return {
      state: { status: 'error', message: SHOP_ERROR_MESSAGE },
      log: `POST /special-orders ${error.status}: ${JSON.stringify(error.body)}`,
    };
  }
  return { state: { status: 'error', message: error.message } };
}
