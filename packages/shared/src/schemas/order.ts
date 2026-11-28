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
    /** Kiek šios eilutės vienetų supakuoti kaip dovaną (0..quantity). */
    giftWrapQuantity: z.number().int().nonnegative().max(1000).default(0),
  })
  .refine((i) => i.giftWrapQuantity <= i.quantity, {
    message: 'Supakuoti kaip dovaną galima ne daugiau vienetų, nei užsakyta',
    path: ['giftWrapQuantity'],
  });

export const createOrderInputSchema = z
  .object({
    /**
     * Kliento sugeneruotas UUID vienam pateikimo bandymui (pakartojant tas pats). Užsakymas su
     * jau naudotu ID nekuriamas iš naujo: grąžinamas pirmasis (200 vietoj 201).
     */
    clientRequestId: z.uuid('Netinkamas užklausos ID'),
    saleWindowId: objectIdSchema,
    customer: customerInputSchema,
    items: z.array(orderItemInputSchema).min(1).max(50),
    fulfillment: fulfillmentInputSchema,
    /**
     * Atsiėmimo diena iš lango `pickupDates`. Kai lange viena diena, neprivaloma (API ją
     * nustato pats); kai kelios, privaloma (INVALID_PICKUP_DATE).
     */
    pickupDate: calendarDateSchema.optional(),
    /**
     * Cloudflare Turnstile atsakymo tokenas (iki 2048 simbolių). Neprivalomas schemoje, nes
     * pakartojimui jau sukurto užsakymo (tas pats clientRequestId) jo nereikia; naujas
     * užsakymas be galiojančio tokeno atmetamas su 403 TURNSTILE_FAILED.
     */
    turnstileToken: z.string().trim().min(1).max(2048).optional(),
  })
  .refine((o) => new Set(o.items.map((i) => i.variantId)).size === o.items.length, {
    message: 'Ta pati prekė kartojasi',
    path: ['items'],
  });
export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;
/** Ką siunčia klientas (giftWrapQuantity neprivalomas). */
export type CreateOrderInputBody = z.input<typeof createOrderInputSchema>;

export interface OrderItemDto {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  unitPriceCents: number;
  quantity: number;
  /** Tik prekės (unitPriceCents × quantity), be dovanų pakavimo. */
  lineTotalCents: number;
  /** Kiek vienetų supakuoti kaip dovaną (seni užsakymai: 0). */
  giftWrapQuantity: number;
  /** Pakavimo kaina už vienetą užsakymo metu (0, kai nepakuojama). */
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
  /** Prekių suma (be pakavimo). Seni užsakymai: = totalCents. */
  itemsTotalCents: number;
  /** Dovanų pakavimo suma (seni užsakymai: 0). */
  giftWrapTotalCents: number;
  /** itemsTotalCents + giftWrapTotalCents. */
  totalCents: number;
  currency: 'EUR';
  fulfillment: { method: FulfillmentMethod; address: string | null; notes: string | null };
  /** Atsiėmimo diena „YYYY-MM-DD“ (kopija iš lango); seni užsakymai ir langai be dienų: null. */
  pickupDate: string | null;
  status: OrderStatus;
  payment: { status: PaymentStatus; method: string | null; paidAt: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * POST /orders atsakymas: 201 naujam užsakymui, 200 pakartotinei užklausai su tuo pačiu
 * clientRequestId (tas pats užsakymas ir tas pats accessToken). Frontas iš accessToken
 * sudaro pirkėjo nuorodą į užsakymą (GET /orders/access/:accessToken).
 */
export interface CreateOrderResponse {
  order: OrderDto;
  accessToken: string;
}

/**
 * GET /orders/access/:accessToken: užsakymas su lango pavadinimu. Atsiėmimo vieta ir laikas
 * bendri visiems langams: GET /shop-info (`pickup`).
 */
export interface OrderAccessDto extends OrderDto {
  saleWindow: { id: string; title: string };
}

/**
 * Viena probleminė užsakymo eilutė (`details.items` klaidos atsakyme).
 * `allowed`: kiek šios prekės dabar dar galima užsakyti (0: nebegalima visai).
 */
export interface OrderItemProblemDto {
  variantId: string;
  requested: number;
  allowed: number;
}

/**
 * Prekių klaidų (ITEM_NOT_IN_WINDOW, ITEM_UNAVAILABLE, INSUFFICIENT_STOCK,
 * GIFT_WRAP_UNAVAILABLE) atsakymo body. `details.items` išvardija
 * visas tos rūšies problemines eilutes.
 */
export interface OrderItemErrorBody {
  code: OrderErrorCode;
  message: string;
  details: { items: OrderItemProblemDto[] };
}

/** Klaidos, kurių `details.items` nurodo, kurias krepšelio eilutes reikia pakeisti. */
export const ORDER_ITEM_ERROR_CODES = [
  'ITEM_NOT_IN_WINDOW',
  'ITEM_UNAVAILABLE',
  'INSUFFICIENT_STOCK',
] as const satisfies readonly OrderErrorCode[];

/** Klaidų kodai, kuriuos grąžina POST /orders ir /admin/orders (laukas `code` klaidos atsakyme). */
export const ORDER_ERROR_CODES = [
  'SALE_WINDOW_NOT_FOUND',
  'SALE_WINDOW_CLOSED',
  'FULFILLMENT_NOT_AVAILABLE',
  'ITEM_NOT_IN_WINDOW',
  'ITEM_UNAVAILABLE',
  'INSUFFICIENT_STOCK',
  /**
   * 409: prašoma supakuoti kaip dovaną, bet lange pakavimas išjungtas arba prekė jo neleidžia.
   * `details.items`: { variantId, requested (giftWrapQuantity), allowed: 0 }. Kiekių tai
   * nekeičia, todėl šis kodas nėra ORDER_ITEM_ERROR_CODES: klientas išima tik pakavimą.
   */
  'GIFT_WRAP_UNAVAILABLE',
  /**
   * 400: atsiėmimo dienos nėra (kai lange kelios) arba ji ne iš lango dienų.
   * `details.pickupDates`: lango dienos.
   */
  'INVALID_PICKUP_DATE',
  /** 409: tas pats clientRequestId jau panaudotas kitam pirkėjui ar kitame lange. */
  'IDEMPOTENCY_CONFLICT',
  /** 403: Turnstile tokeno nėra, jis netinkamas arba pasibaigęs. */
  'TURNSTILE_FAILED',
  /** 503: Cloudflare nepasiekiamas (užsakymas nepriimamas, fail closed). */
  'TURNSTILE_UNAVAILABLE',
  /** 403: produkcijoje POST /orders priimamas tik iš web serverio (INTERNAL_API_SECRET). */
  'FORBIDDEN_CLIENT',
  /** 429: per daug bandymų iš vieno IP (antraštė Retry-After). */
  'TOO_MANY_REQUESTS',
  /** Admin: 404. */
  'ORDER_NOT_FOUND',
  /** Admin: 409, būsenos keisti taip negalima (atgal, iš galutinės, pakartotinis atšaukimas). */
  'INVALID_STATUS_TRANSITION',
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

// --- Admin: /admin/orders ---

/** Kelios būsenos per kablelį ("pending,confirmed") arba pakartotiniu parametru. */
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
  /** Atsiėmimo diena „YYYY-MM-DD“. */
  pickupDate: optionalCalendarDate,
  status: statusListSchema,
  /** Užsakymo numeris, vardas, el. paštas arba telefonas. */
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

/** POST /admin/orders/:id/status. Tik pirmyn pagal ORDER_STATUS_FLOW (žr. nextOrderStatuses). */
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
  /** Vienetų skaičius (visų eilučių kiekių suma). */
  itemCount: number;
  /** Kiek vienetų supakuoti kaip dovaną (0: nė vieno). */
  giftWrapQuantity: number;
  totalCents: number;
  fulfillmentMethod: FulfillmentMethod;
  /** null: senas užsakymas ar langas be dienų. */
  pickupDate: string | null;
  status: OrderStatus;
  saleWindow: { id: string; title: string };
}

export interface AdminOrderListResponse {
  items: AdminOrderListItemDto[];
  /** Kiek užsakymų atitinka visus filtrus (puslapiavimui). */
  total: number;
  page: number;
  pageSize: number;
  /** Kiekiai pagal būseną su lango ir paieškos filtrais, bet be būsenos filtro (skirtukams). */
  counts: Record<OrderStatus, number> & { all: number };
}

export interface OrderStatusHistoryEntryDto {
  status: OrderStatus;
  at: string;
  /** null: pakeitė sistema (pvz., užsakymo sukūrimas). */
  adminId: string | null;
  /** Admino el. paštas; null, kai pakeitė sistema arba adminas ištrintas (adminId lieka). */
  adminEmail: string | null;
}

export interface AdminOrderDto extends OrderDto {
  saleWindow: { id: string; title: string };
  /** Seni užsakymai be istorijos gauna vieną „pending“ įrašą su createdAt. */
  statusHistory: OrderStatusHistoryEntryDto[];
  cancellation: { reason: string | null; cancelledAt: string; cancelledBy: string | null } | null;
}

// --- Admin: atsiėmimo sąrašas (GET /admin/orders/pickup-list) ---

export const adminPickupListQuerySchema = z.object({
  saleWindowId: objectIdSchema,
  /** Tik šios atsiėmimo dienos užsakymai (be jo: visi lango užsakymai). */
  pickupDate: optionalCalendarDate,
});
export type AdminPickupListQuery = z.infer<typeof adminPickupListQuerySchema>;

/** Viena atsiėmimo sąrašo eilutė: tik tai, ko reikia prie durų. */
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
  /** Pirkėjo pastabos (null, jei nėra). */
  notes: string | null;
  pickupDate: string | null;
}

// --- Admin: masinis būsenos keitimas (POST /admin/orders/bulk-status) ---

/** Masiškai leidžiamos tik šios būsenos (atšaukimui reikia priežasties, jis lieka po vieną). */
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
 * Vieno užsakymo rezultatas: `updated` (būsena pakeista, laiškas išsiųstas kaip įprastai),
 * `unchanged` (jau buvo šios būsenos: sėkmė, antro laiško nėra), `error` (`code`, `message`).
 */
export type AdminOrderBulkResultDto =
  | { id: string; outcome: 'updated'; orderNumber: string; status: OrderStatus }
  | { id: string; outcome: 'unchanged'; orderNumber: string; status: OrderStatus }
  | {
      id: string;
      outcome: 'error';
      /** null, kai užsakymas nerastas. */
      orderNumber: string | null;
      /** Dabartinė būsena (null, kai nerastas). */
      status: OrderStatus | null;
      code: OrderErrorCode | 'UNKNOWN';
      message: string;
    };

export interface AdminOrderBulkStatusResponse {
  /** Ta pačia tvarka kaip `ids` užklausoje. */
  results: AdminOrderBulkResultDto[];
  summary: { updated: number; unchanged: number; failed: number };
}
