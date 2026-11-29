import { z } from 'zod';
import type { SaleWindowStatus } from '../enums';
import { PICKUP_DATES_MAX, type SaleWindowPhase } from '../sale-window';
import { calendarDateSchema, objectIdSchema } from './common';
import type { PublicProductImageDto } from './product-image';

/** ISO date with a time zone (the admin app builds it from Vilnius time, see vilniusLocalToUtc). */
const isoDateSchema = z.iso
  .datetime({ offset: true, error: 'Netinkama data' })
  .transform((v) => new Date(v));

/**
 * Window item. Its identity is `variantId` (as in orders): on PUT the existing item
 * is found by it, so the quantity and price are changed in place.
 */
export const adminSaleWindowItemInputSchema = z.object({
  productId: objectIdSchema,
  variantId: objectIdSchema,
  /** Window price (may differ from the variant's base price). Affects only new orders. */
  priceCents: z
    .number({ error: 'Įvesk kainą' })
    .int('Kaina turi būti nurodyta centais')
    .nonnegative('Kaina negali būti neigiama'),
  /** Total quantity. Sold = quantityTotal - quantityAvailable; less than sold is not allowed. */
  quantityTotal: z
    .number({ error: 'Įvesk kiekį' })
    .int('Turi būti sveikasis skaičius')
    .nonnegative('Kiekis negali būti neigiamas')
    .max(100_000, 'Per didelis kiekis'),
  /** Whether this item can be gift-wrapped (when wrapping is enabled in the window). */
  giftWrapAllowed: z.boolean().default(true),
});
export type AdminSaleWindowItemInput = z.infer<typeof adminSaleWindowItemInputSchema>;

/** Maximum gift wrap price per unit (100,00 €). */
export const GIFT_WRAP_MAX_PRICE_CENTS = 10_000;

/**
 * Window gift wrapping. The price and the toggle can be changed at any time (also in an open window):
 * orders keep a copy of the price, so a change affects only new orders.
 */
export const giftWrapInputSchema = z
  .object({
    enabled: z.boolean(),
    priceCents: z
      .number({ error: 'Įvesk kainą' })
      .int('Kaina turi būti nurodyta centais')
      .nonnegative('Kaina negali būti neigiama')
      .max(GIFT_WRAP_MAX_PRICE_CENTS, 'Kaina negali būti didesnė nei 100,00 €'),
  })
  .refine((g) => !g.enabled || g.priceCents > 0, {
    message: 'Įjungus pakavimą, kaina turi būti didesnė už 0',
    path: ['priceCents'],
  });
export type GiftWrapInput = z.infer<typeof giftWrapInputSchema>;

/** A window without gift wrapping (and old windows without this field). */
export const GIFT_WRAP_DISABLED: GiftWrapInput = { enabled: false, priceCents: 0 };

/**
 * POST / PUT /admin/sale-windows. There is no status here: a window is always created as a draft,
 * and the status is changed by separate actions (publish, unpublish, cancel, open-now, close-now).
 */
export const adminSaleWindowInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Įvesk pavadinimą').max(120, 'Per ilgas pavadinimas'),
    opensAt: isoDateSchema,
    closesAt: isoDateSchema,
    /** The pickup location and time are shared by all windows: in settings (settings.pickup). */
    fulfillment: z.object({
      pickupAvailable: z.boolean(),
      deliveryAvailable: z.boolean(),
    }),
    /** Optional: without it wrapping is disabled. */
    giftWrap: giftWrapInputSchema.default(() => ({ ...GIFT_WRAP_DISABLED })),
    /**
     * Pickup days ("YYYY-MM-DD", Vilnius calendar), stored sorted. The location and
     * time are shared (settings.pickup). A draft may have none; it cannot be published without them
     * (PICKUP_DATE_REQUIRED), and each must not be earlier than the closing day (PICKUP_DATE_BEFORE_CLOSE).
     */
    pickupDates: z
      .array(calendarDateSchema)
      .max(PICKUP_DATES_MAX, `Daugiausia ${PICKUP_DATES_MAX} atsiėmimo dienos`)
      .default([]),
    items: z
      .array(adminSaleWindowItemInputSchema)
      .min(1, 'Lange turi būti bent viena prekė')
      .max(100, 'Per daug prekių'),
  })
  .superRefine((w, ctx) => {
    if (w.closesAt <= w.opensAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['closesAt'],
        message: 'Pabaiga turi būti vėliau nei pradžia',
      });
    }
    const f = w.fulfillment;
    if (!f.pickupAvailable && !f.deliveryAvailable) {
      ctx.addIssue({
        code: 'custom',
        path: ['fulfillment'],
        message: 'Reikia bent atsiėmimo arba pristatymo',
      });
    }
    const seenDates = new Set<string>();
    w.pickupDates.forEach((date, i) => {
      if (seenDates.has(date)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pickupDates', i],
          message: 'Ši diena jau pridėta',
        });
      }
      seenDates.add(date);
    });
    const seen = new Set<string>();
    w.items.forEach((item, i) => {
      if (seen.has(item.variantId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'variantId'],
          message: 'Ši prekė lange jau yra',
        });
      }
      seen.add(item.variantId);
    });
  })
  .transform((w) => ({ ...w, pickupDates: [...w.pickupDates].sort() }));
/** Input (what the client sends: dates as ISO strings). */
export type AdminSaleWindowInputBody = z.input<typeof adminSaleWindowInputSchema>;
/** After validation (dates as Date). */
export type AdminSaleWindowInput = z.output<typeof adminSaleWindowInputSchema>;

/** Public window view for customers (without quantityTotal and other internal data). */
export interface PublicSaleWindowItemDto {
  productId: string;
  variantId: string;
  productName: string;
  productSlug: string;
  variantName: string;
  /** Product description ('' if none). */
  description: string;
  /** Allergen codes (ALLERGENS, display via allergenLabel); [] if none. */
  allergens: string[];
  /** Main image URL (= images[0].url) or null. */
  imageUrl: string | null;
  /** Product images, main one first. */
  images: PublicProductImageDto[];
  priceCents: number;
  /** The customer can buy as many as they want: only this remaining stock limits it. */
  quantityAvailable: number;
  /**
   * Whether the item can be gift-wrapped. Applies only when the window's `giftWrap` is not null
   * (see canGiftWrap).
   */
  giftWrapAllowed: boolean;
}

export interface PublicSaleWindowDto {
  id: string;
  title: string;
  phase: SaleWindowPhase;
  opensAt: string;
  closesAt: string;
  fulfillment: {
    pickupAvailable: boolean;
    deliveryAvailable: boolean;
  };
  /** Gift wrap price per unit; null when wrapping is disabled in the window. */
  giftWrap: { priceCents: number } | null;
  /** Pickup days "YYYY-MM-DD", sorted; old windows: []. */
  pickupDates: string[];
  items: PublicSaleWindowItemDto[];
}

/** Whether this window item can be gift-wrapped (the window allows it and the item allows it). */
export function canGiftWrap(
  saleWindow: Pick<PublicSaleWindowDto, 'giftWrap'>,
  item: Pick<PublicSaleWindowItemDto, 'giftWrapAllowed'> | undefined,
): boolean {
  return saleWindow.giftWrap !== null && item?.giftWrapAllowed === true;
}

/** /sale-windows/current response: the open window, or the nearest upcoming one. */
export interface CurrentSaleWindowResponse {
  /** The earliest opened one from `openWindows` (null if none is open). */
  open: PublicSaleWindowDto | null;
  /** All currently open windows (they may overlap), the earliest opened first. */
  openWindows: PublicSaleWindowDto[];
  upcoming: PublicSaleWindowDto | null;
}

export interface AdminSaleWindowItemDto extends PublicSaleWindowItemDto {
  /** false: the product is archived (it stays in the window and is sold until the admin removes it). */
  productActive: boolean;
  quantityTotal: number;
  /** quantityTotal - quantityAvailable. The smallest allowed new quantityTotal. */
  sold: number;
  /** Number of non-cancelled orders with this item. If > 0, the item cannot be removed. */
  ordersCount: number;
}

export interface AdminSaleWindowDto extends Omit<PublicSaleWindowDto, 'items' | 'giftWrap'> {
  status: SaleWindowStatus;
  /** The price is kept even when disabled (so it does not have to be re-entered when enabled again). */
  giftWrap: GiftWrapInput;
  items: AdminSaleWindowItemDto[];
  /** Number of non-cancelled orders in the window. */
  ordersCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Error codes returned by /admin/sale-windows (the `code` field in the error response). */
export const SALE_WINDOW_ERROR_CODES = [
  /** 404 */
  'SALE_WINDOW_NOT_FOUND',
  /** 409: the new quantity is less than sold (`variantId`, `sold`, `requestedTotal`). */
  'QUANTITY_BELOW_SOLD',
  /** 409: removing an item that non-cancelled orders contain (`variantId`). */
  'ITEM_HAS_ORDERS',
  /** 409: cannot return to draft, cancel or delete because there are non-cancelled orders. */
  'WINDOW_HAS_ORDERS',
  /** 409: a cancelled window is read-only. */
  'WINDOW_CANCELLED',
  /** 409: the action is not allowed in the current status (e.g. closing a window that is not open). */
  'INVALID_STATUS',
  /** 400: the product does not exist (`variantId`). */
  'PRODUCT_NOT_FOUND',
  /** 400: a newly added product is archived (`variantId`). */
  'PRODUCT_INACTIVE',
  /** 400: the variant does not belong to the given product (`variantId`). */
  'VARIANT_NOT_FOUND',
  /** 409: cannot publish (or keep published) without a pickup day. */
  'PICKUP_DATE_REQUIRED',
  /** 400: the pickup day is earlier than the closing day (`pickupDate`, `closesDate`). */
  'PICKUP_DATE_BEFORE_CLOSE',
  /** 409: the pickup day being removed has already been chosen by non-cancelled orders (`pickupDates`). */
  'PICKUP_DATE_HAS_ORDERS',
] as const;
export type SaleWindowErrorCode = (typeof SALE_WINDOW_ERROR_CODES)[number];
