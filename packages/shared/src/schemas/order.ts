import { z } from 'zod';
import {
  type FulfillmentMethod,
  ORDER_STATUSES,
  type OrderStatus,
  type PaymentStatus,
} from '../enums';
import {
  calendarDateSchema,
  customerInputSchema,
  fulfillmentInputSchema,
  objectIdSchema,
} from './common';

export const orderItemInputSchema = z
  .object({
    variantId: objectIdSchema,
    quantity: z.number().int().positive().max(1000),
    /** How many units of this line to gift-wrap (0..quantity). */
    giftWrapQuantity: z.number().int().nonnegative().max(1000).default(0),
  })
  .refine((i) => i.giftWrapQuantity <= i.quantity, {
    message: 'Supakuoti kaip dovaną galima ne daugiau vienetų, nei užsakyta',
    path: ['giftWrapQuantity'],
  });

export const createOrderInputSchema = z
  .object({
    /**
     * Client-generated UUID for one submission attempt (the same on retry). An order with an
     * already used ID is not created again: the first one is returned (200 instead of 201).
     */
    clientRequestId: z.uuid('Netinkamas užklausos ID'),
    saleWindowId: objectIdSchema,
    customer: customerInputSchema,
    items: z.array(orderItemInputSchema).min(1).max(50),
    fulfillment: fulfillmentInputSchema,
    /**
     * Pickup day from the window's `pickupDates`. Optional when the window has one day (the API
     * sets it itself); required when it has several (INVALID_PICKUP_DATE).
     */
    pickupDate: calendarDateSchema.optional(),
    /**
     * Cloudflare Turnstile response token (up to 2048 characters). Optional in the schema because
     * a retry of an already created order (same clientRequestId) does not need it; a new
     * order without a valid token is rejected with 403 TURNSTILE_FAILED.
     */
    turnstileToken: z.string().trim().min(1).max(2048).optional(),
  })
  .refine((o) => new Set(o.items.map((i) => i.variantId)).size === o.items.length, {
    message: 'Ta pati prekė kartojasi',
    path: ['items'],
  });
export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;
/** What the client sends (giftWrapQuantity is optional). */
export type CreateOrderInputBody = z.input<typeof createOrderInputSchema>;

export interface OrderItemDto {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  unitPriceCents: number;
  quantity: number;
  /** Items only (unitPriceCents × quantity), without gift wrapping. */
  lineTotalCents: number;
  /** How many units to gift-wrap (old orders: 0). */
  giftWrapQuantity: number;
  /** Gift wrap price per unit at the time of the order (0 when not wrapped). */
  giftWrapUnitPriceCents: number;
  /** giftWrapUnitPriceCents × giftWrapQuantity. */
  giftWrapTotalCents: number;
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  saleWindowId: string;
  customer: { name: string; email: string; phone: string };
  items: OrderItemDto[];
  /** Items total (without wrapping). Old orders: = totalCents. */
  itemsTotalCents: number;
  /** Gift wrapping total (old orders: 0). */
  giftWrapTotalCents: number;
  /** itemsTotalCents + giftWrapTotalCents. */
  totalCents: number;
  currency: 'EUR';
  fulfillment: { method: FulfillmentMethod; address: string | null; notes: string | null };
  /** Pickup day "YYYY-MM-DD" (copied from the window); old orders and windows without days: null. */
  pickupDate: string | null;
  status: OrderStatus;
  payment: { status: PaymentStatus; method: string | null; paidAt: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * POST /orders response: 201 for a new order, 200 for a repeated request with the same
 * clientRequestId (the same order and the same accessToken). The frontend builds the
 * customer's order link from accessToken (GET /orders/access/:accessToken).
 */
export interface CreateOrderResponse {
  order: OrderDto;
  accessToken: string;
}

/**
 * GET /orders/access/:accessToken: the order with the window title. The pickup location and time
 * are shared by all windows: GET /shop-info (`pickup`).
 */
export interface OrderAccessDto extends OrderDto {
  saleWindow: { id: string; title: string };
}

/**
 * One problematic order line (`details.items` in the error response).
 * `allowed`: how many of this item can still be ordered now (0: none at all).
 */
export interface OrderItemProblemDto {
  variantId: string;
  requested: number;
  allowed: number;
}

/**
 * Response body for item errors (ITEM_NOT_IN_WINDOW, ITEM_UNAVAILABLE, INSUFFICIENT_STOCK,
 * GIFT_WRAP_UNAVAILABLE). `details.items` lists
 * all problematic lines of that kind.
 */
export interface OrderItemErrorBody {
  code: OrderErrorCode;
  message: string;
  details: { items: OrderItemProblemDto[] };
}

/** Errors whose `details.items` say which cart lines need to change. */
export const ORDER_ITEM_ERROR_CODES = [
  'ITEM_NOT_IN_WINDOW',
  'ITEM_UNAVAILABLE',
  'INSUFFICIENT_STOCK',
] as const satisfies readonly OrderErrorCode[];

/** Error codes returned by POST /orders and /admin/orders (the `code` field in the error response). */
export const ORDER_ERROR_CODES = [
  'SALE_WINDOW_NOT_FOUND',
  'SALE_WINDOW_CLOSED',
  'FULFILLMENT_NOT_AVAILABLE',
  'ITEM_NOT_IN_WINDOW',
  'ITEM_UNAVAILABLE',
  'INSUFFICIENT_STOCK',
  /**
   * 409: gift wrapping requested, but the window has wrapping disabled or the item does not allow it.
   * `details.items`: { variantId, requested (giftWrapQuantity), allowed: 0 }. Quantities are not
   * affected, so this code is not in ORDER_ITEM_ERROR_CODES: the client only removes the wrapping.
   */
  'GIFT_WRAP_UNAVAILABLE',
  /**
   * 400: the pickup day is missing (when the window has several) or is not one of the window's days.
   * `details.pickupDates`: the window's days.
   */
  'INVALID_PICKUP_DATE',
  /** 409: the same clientRequestId was already used for another customer or in another window. */
  'IDEMPOTENCY_CONFLICT',
  /** 403: the Turnstile token is missing, invalid or expired. */
  'TURNSTILE_FAILED',
  /** 503: Cloudflare is unreachable (the order is not accepted, fail closed). */
  'TURNSTILE_UNAVAILABLE',
  /** 403: in production POST /orders is accepted only from the web server (INTERNAL_API_SECRET). */
  'FORBIDDEN_CLIENT',
  /** 429: too many attempts from one IP (Retry-After header). */
  'TOO_MANY_REQUESTS',
  /** Admin: 404. */
  'ORDER_NOT_FOUND',
  /** Admin: 409, the status cannot be changed this way (backwards, from a final status, repeated cancellation). */
  'INVALID_STATUS_TRANSITION',
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

// --- Admin: /admin/orders ---

/** Several statuses comma-separated ("pending,confirmed") or as a repeated parameter. */
const statusListSchema = z.preprocess(
  (v) => (v === undefined ? undefined : [v].flat().flatMap((s) => String(s).split(','))),
  z.array(z.enum(ORDER_STATUSES, { error: 'Netinkama būsena' })).optional(),
);

const optionalCalendarDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined)
  .pipe(calendarDateSchema.optional());

export const adminOrderListQuerySchema = z.object({
  saleWindowId: objectIdSchema.optional(),
  /** Pickup day "YYYY-MM-DD". */
  pickupDate: optionalCalendarDate,
  status: statusListSchema,
  /** Order number, name, email or phone. */
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => v || undefined),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});
export type AdminOrderListQuery = z.output<typeof adminOrderListQuerySchema>;

/** POST /admin/orders/:id/status. Forward only per ORDER_STATUS_FLOW (see nextOrderStatuses). */
export const adminOrderStatusInputSchema = z.object({
  status: z.enum(ORDER_STATUSES, { error: 'Netinkama būsena' }),
});
export type AdminOrderStatusInput = z.infer<typeof adminOrderStatusInputSchema>;

/** POST /admin/orders/:id/cancel. */
export const adminCancelOrderInputSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, 'Per ilga priežastis')
    .optional()
    .transform((v) => v || undefined),
});
export type AdminCancelOrderInput = z.infer<typeof adminCancelOrderInputSchema>;

export interface AdminOrderListItemDto {
  id: string;
  orderNumber: string;
  createdAt: string;
  customer: { name: string; phone: string };
  /** Number of units (sum of all line quantities). */
  itemCount: number;
  /** How many units to gift-wrap (0: none). */
  giftWrapQuantity: number;
  totalCents: number;
  fulfillmentMethod: FulfillmentMethod;
  /** null: an old order or a window without days. */
  pickupDate: string | null;
  status: OrderStatus;
  saleWindow: { id: string; title: string };
}

export interface AdminOrderListResponse {
  items: AdminOrderListItemDto[];
  /** How many orders match all filters (for pagination). */
  total: number;
  page: number;
  pageSize: number;
  /** Counts per status with the window and search filters, but without the status filter (for tabs). */
  counts: Record<OrderStatus, number> & { all: number };
}

export interface OrderStatusHistoryEntryDto {
  status: OrderStatus;
  at: string;
  /** null: changed by the system (e.g. order creation). */
  adminId: string | null;
  /** Admin email; null when changed by the system or the admin was deleted (adminId stays). */
  adminEmail: string | null;
}

export interface AdminOrderDto extends OrderDto {
  saleWindow: { id: string; title: string };
  /** Old orders without history get a single "pending" entry with createdAt. */
  statusHistory: OrderStatusHistoryEntryDto[];
  cancellation: { reason: string | null; cancelledAt: string; cancelledBy: string | null } | null;
}

// --- Admin: pickup list (GET /admin/orders/pickup-list) ---

export const adminPickupListQuerySchema = z.object({
  saleWindowId: objectIdSchema,
  /** Only orders for this pickup day (without it: all orders of the window). */
  pickupDate: optionalCalendarDate,
});
export type AdminPickupListQuery = z.infer<typeof adminPickupListQuerySchema>;

/** One pickup list row: only what is needed at the door. */
export interface AdminPickupOrderDto {
  id: string;
  orderNumber: string;
  customer: { name: string; phone: string };
  items: {
    productName: string;
    variantName: string;
    quantity: number;
    giftWrapQuantity: number;
  }[];
  totalCents: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  /** Customer notes (null if none). */
  notes: string | null;
  pickupDate: string | null;
}

// --- Admin: bulk status change (POST /admin/orders/bulk-status) ---

/** Only these statuses are allowed in bulk (cancelling needs a reason, so it stays one at a time). */
export const BULK_ORDER_STATUSES = ['confirmed', 'ready'] as const;
export type BulkOrderStatus = (typeof BULK_ORDER_STATUSES)[number];
export const BULK_ORDER_MAX_IDS = 100;

export const adminOrderBulkStatusInputSchema = z.object({
  ids: z
    .array(objectIdSchema)
    .min(1, 'Pasirink bent vieną užsakymą')
    .max(BULK_ORDER_MAX_IDS, `Vienu kartu galima ne daugiau kaip ${BULK_ORDER_MAX_IDS} užsakymų`)
    .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
      message: 'Užsakymai kartojasi',
    }),
  status: z.enum(BULK_ORDER_STATUSES, { error: 'Masiškai galima tik patvirtinti arba paruošti' }),
});
export type AdminOrderBulkStatusInput = z.infer<typeof adminOrderBulkStatusInputSchema>;

/**
 * Result for one order: `updated` (status changed, email sent as usual),
 * `unchanged` (already had this status: success, no second email), `error` (`code`, `message`).
 */
export type AdminOrderBulkResultDto =
  | { id: string; outcome: 'updated'; orderNumber: string; status: OrderStatus }
  | { id: string; outcome: 'unchanged'; orderNumber: string; status: OrderStatus }
  | {
      id: string;
      outcome: 'error';
      /** null when the order was not found. */
      orderNumber: string | null;
      /** Current status (null when not found). */
      status: OrderStatus | null;
      code: OrderErrorCode | 'UNKNOWN';
      message: string;
    };

export interface AdminOrderBulkStatusResponse {
  /** In the same order as `ids` in the request. */
  results: AdminOrderBulkResultDto[];
  summary: { updated: number; unchanged: number; failed: number };
}
