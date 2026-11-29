import { z } from 'zod';
import {
  type FulfillmentMethod,
  type PaymentStatus,
  SPECIAL_ORDER_STATUSES,
  type SpecialOrderStatus,
} from '../enums';
import { isCalendarDate } from '../time';
import { calendarDateSchema, centsSchema, customerInputSchema, objectIdSchema } from './common';
import type { PublicProductImageDto } from './product-image';

/** ISO time with a zone (the admin app builds it from Vilnius time, see vilniusLocalToUtc). */
const isoDateTimeSchema = z.iso
  .datetime({ offset: true, error: 'Netinkamas laikas' })
  .transform((v) => new Date(v));

/** Maximum quantity per line (special orders are large, but not infinite). */
export const SPECIAL_ORDER_MAX_QUANTITY = 10_000;

/**
 * POST /special-orders. The minimum quantity (product.specialOrder.minQuantity), product
 * eligibility and desired date limits (settings.specialOrders) are checked in the backend.
 * There is no fulfillment method: special orders are always picked up (fulfillment = pickup).
 */
export const createSpecialOrderInputSchema = z
  .object({
    /** Client UUID for one submission (idempotency, as in POST /orders). */
    clientRequestId: z.uuid('Netinkamas užklausos ID'),
    customer: customerInputSchema,
    desiredDate: calendarDateSchema,
    items: z
      .array(
        z.object({
          variantId: objectIdSchema,
          quantity: z
            .number({ error: 'Įveskite kiekį' })
            .int('Kiekis turi būti sveikasis skaičius')
            .positive('Kiekis turi būti bent 1')
            .max(SPECIAL_ORDER_MAX_QUANTITY, 'Per didelis kiekis'),
        }),
      )
      .min(1, 'Pasirinkite bent vieną prekę')
      .max(50, 'Per daug prekių'),
    customerNotes: z
      .string()
      .trim()
      .max(2000, 'Per ilgos pastabos (iki 2000 simbolių)')
      .optional()
      .transform((v) => v || undefined),
    /** Turnstile token. Optional only for an idempotent retry (as in POST /orders). */
    turnstileToken: z.string().trim().min(1).max(2048).optional(),
  })
  .refine((o) => new Set(o.items.map((i) => i.variantId)).size === o.items.length, {
    message: 'Ta pati prekė kartojasi',
    path: ['items'],
  });
export type CreateSpecialOrderInput = z.infer<typeof createSpecialOrderInputSchema>;
export type CreateSpecialOrderInputBody = z.input<typeof createSpecialOrderInputSchema>;

/**
 * POST /admin/special-orders/:id/confirm. The final price may differ from the estimate.
 * Pickup time: a day and a time range in Vilnius time (the admin app converts it to UTC ISO).
 */
export const confirmSpecialOrderInputSchema = z
  .object({
    totalCents: centsSchema.max(100_000_000, 'Per didelė suma'),
    adminMessage: z
      .string()
      .trim()
      .max(2000, 'Per ilga žinutė (iki 2000 simbolių)')
      .optional()
      .transform((v) => v || undefined),
    pickupFrom: isoDateTimeSchema,
    pickupTo: isoDateTimeSchema,
    pickupLocation: z
      .string({ error: 'Įvesk atsiėmimo vietą' })
      .trim()
      .min(1, 'Įvesk atsiėmimo vietą')
      .max(300, 'Per ilgas adresas'),
  })
  .refine((c) => c.pickupTo > c.pickupFrom, {
    message: 'Pabaiga turi būti vėliau nei pradžia',
    path: ['pickupTo'],
  });
export type ConfirmSpecialOrderInput = z.output<typeof confirmSpecialOrderInputSchema>;
export type ConfirmSpecialOrderInputBody = z.input<typeof confirmSpecialOrderInputSchema>;

export const rejectSpecialOrderInputSchema = z.object({
  reason: z
    .string({ error: 'Įvesk priežastį' })
    .trim()
    .min(1, 'Įvesk priežastį')
    .max(2000, 'Per ilga priežastis'),
});
export type RejectSpecialOrderInput = z.infer<typeof rejectSpecialOrderInputSchema>;

export const cancelSpecialOrderInputSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(2000, 'Per ilga priežastis')
    .optional()
    .transform((v) => v || undefined),
});
export type CancelSpecialOrderInput = z.infer<typeof cancelSpecialOrderInputSchema>;

// --- DTO ---

export interface SpecialOrderItemDto {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  quantity: number;
  /** Variant base price at the time of the request (copy). */
  estimatedUnitPriceCents: number;
  /** estimatedUnitPriceCents × quantity. */
  estimatedLineTotalCents: number;
}

export interface SpecialOrderConfirmationDto {
  /** Final total (may differ from estimatedTotalCents). */
  totalCents: number;
  adminMessage: string | null;
  pickupFrom: string;
  pickupTo: string;
  pickupLocation: string;
  confirmedAt: string;
}

/**
 * Special order for the customer (POST /special-orders and GET /special-orders/access/:token):
 * without internal fields (status history, admin IDs, clientRequestId, accessToken).
 */
export interface SpecialOrderDto {
  id: string;
  /** „SP-2026-0007“ */
  requestNumber: string;
  customer: { name: string; email: string; phone: string };
  /** Desired date "YYYY-MM-DD" (Vilnius calendar). */
  desiredDate: string;
  items: SpecialOrderItemDto[];
  estimatedTotalCents: number;
  currency: 'EUR';
  customerNotes: string | null;
  /** Always pickup (delivery stays in the model but is not offered). */
  fulfillment: { method: FulfillmentMethod; address: string | null };
  status: SpecialOrderStatus;
  confirmation: SpecialOrderConfirmationDto | null;
  rejectionReason: string | null;
  cancellation: { reason: string | null; cancelledAt: string } | null;
  payment: { status: PaymentStatus; method: string | null; paidAt: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

/** 201 for a new request, 200 for a retry with the same clientRequestId. */
export interface CreateSpecialOrderResponse {
  specialOrder: SpecialOrderDto;
  accessToken: string;
}

/** A product that can be ordered as a special order (GET /special-orders/config). */
export interface SpecialOrderProductDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  allergens: string[];
  images: PublicProductImageDto[];
  /** Minimum quantity for each line (variant) of this product. */
  minQuantity: number;
  /** Base prices (the admin sets the final price when confirming). */
  variants: { id: string; name: string; priceCents: number }[];
}

/** GET /special-orders/config. When disabled: enabled false and empty products. */
export interface SpecialOrderConfigDto {
  enabled: boolean;
  leadTimeDays: number;
  maxDaysAhead: number;
  /** Earliest allowed date "YYYY-MM-DD" (today in Vilnius + leadTimeDays). */
  earliestDate: string;
  /** Latest allowed date "YYYY-MM-DD" (today in Vilnius + maxDaysAhead). */
  latestDate: string;
  products: SpecialOrderProductDto[];
}

/** A QUANTITY_BELOW_MINIMUM `details.items` row. */
export interface SpecialOrderQuantityProblemDto {
  variantId: string;
  requested: number;
  minimum: number;
}

/** Error codes (the `code` field in the error response) from /special-orders and /admin/special-orders. */
export const SPECIAL_ORDER_ERROR_CODES = [
  /** 409: special orders are disabled in settings. */
  'SPECIAL_ORDERS_DISABLED',
  /**
   * 400: the product is archived, special orders are disabled for it, or the variant does not exist.
   * `details.items`: [{ variantId, requested }].
   */
  'PRODUCT_NOT_AVAILABLE',
  /** 400: `details.items`: SpecialOrderQuantityProblemDto[]. */
  'QUANTITY_BELOW_MINIMUM',
  /** 400: `details.earliestDate`. */
  'DESIRED_DATE_TOO_EARLY',
  /** 400: `details.latestDate`. */
  'DESIRED_DATE_TOO_LATE',
  /** 409: the same clientRequestId was already used for another customer. */
  'IDEMPOTENCY_CONFLICT',
  /** 403 / 503: as in POST /orders. */
  'TURNSTILE_FAILED',
  'TURNSTILE_UNAVAILABLE',
  /** 403: in production only from the web server (INTERNAL_API_SECRET). */
  'FORBIDDEN_CLIENT',
  /** 429 (Retry-After header). */
  'TOO_MANY_REQUESTS',
  /** Admin: 404. */
  'SPECIAL_ORDER_NOT_FOUND',
  /** Admin: 409, the transition is not allowed from the current status (`status`, `requestedStatus`). */
  'INVALID_STATUS_TRANSITION',
] as const;
export type SpecialOrderErrorCode = (typeof SPECIAL_ORDER_ERROR_CODES)[number];

// --- Admin: /admin/special-orders ---

const statusListSchema = z.preprocess(
  (v) =>
    v === undefined || v === ''
      ? undefined
      : [v].flat().flatMap((s) => String(s).split(',').filter(Boolean)),
  z.array(z.enum(SPECIAL_ORDER_STATUSES, { error: 'Netinkama būsena' })).optional(),
);

const optionalCalendarDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined)
  .refine((v) => v === undefined || isCalendarDate(v), 'Netinkama data');

/** Sorted by the desired date (nearest first). */
export const adminSpecialOrderListQuerySchema = z.object({
  /** Several statuses comma-separated ("requested,confirmed"). Without it: all. */
  status: statusListSchema,
  /** Desired date from / to (inclusive, "YYYY-MM-DD"). */
  desiredFrom: optionalCalendarDate,
  desiredTo: optionalCalendarDate,
  /** Request number, name, email or phone. */
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => v || undefined),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});
export type AdminSpecialOrderListQuery = z.output<typeof adminSpecialOrderListQuerySchema>;

export interface AdminSpecialOrderListItemDto {
  id: string;
  requestNumber: string;
  createdAt: string;
  customer: { name: string; email: string; phone: string };
  desiredDate: string;
  items: { productName: string; variantName: string; quantity: number }[];
  estimatedTotalCents: number;
  /** Final total (null until confirmed). */
  totalCents: number | null;
  status: SpecialOrderStatus;
}

export interface AdminSpecialOrderListResponse {
  items: AdminSpecialOrderListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  /** Counts per status with the date and search filters, but without the status filter (for tabs). */
  counts: Record<SpecialOrderStatus, number> & { all: number };
}

/** GET /admin/special-orders/stats: for the navigation badge. */
export interface AdminSpecialOrderStatsDto {
  requested: number;
}

export interface SpecialOrderStatusHistoryEntryDto {
  status: SpecialOrderStatus;
  at: string;
  /** null: a request submitted by the customer. */
  adminId: string | null;
  /** null when submitted by the customer or the admin was deleted. */
  adminEmail: string | null;
}

export interface AdminSpecialOrderDto extends SpecialOrderDto {
  statusHistory: SpecialOrderStatusHistoryEntryDto[];
  cancellation: { reason: string | null; cancelledAt: string; cancelledBy: string | null } | null;
}
