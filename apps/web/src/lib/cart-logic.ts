import {
  canGiftWrap,
  type OrderItemProblemDto,
  type PublicSaleWindowDto,
  type PublicSaleWindowItemDto,
} from '@desert-web/shared';

/** A cart line. `label` is stored so we can also report an item that disappeared. */
export interface CartLine {
  variantId: string;
  quantity: number;
  label: string;
  /** How many units to gift-wrap (1..quantity); missing or 0: not wrapped. */
  giftWrapQuantity?: number;
}

/** The line's wrapping quantity, clamped to [0, quantity]. */
export const giftWrapQuantityOf = (line: Pick<CartLine, 'quantity' | 'giftWrapQuantity'>) =>
  Math.max(0, Math.min(line.giftWrapQuantity ?? 0, line.quantity));

/** The line with the given wrapping quantity (0: the field is removed, so localStorage stays clean). */
export function withGiftWrap(line: CartLine, giftWrapQuantity: number): CartLine {
  const { giftWrapQuantity: _drop, ...rest } = line;
  const g = Math.max(0, Math.min(Math.trunc(giftWrapQuantity), line.quantity));
  return g > 0 ? { ...rest, giftWrapQuantity: g } : rest;
}

/** Whether two lines are equal (quantity, name and wrapping). */
export const sameLine = (a: CartLine, b: CartLine | undefined) =>
  !!b &&
  a.variantId === b.variantId &&
  a.quantity === b.quantity &&
  a.label === b.label &&
  giftWrapQuantityOf(a) === giftWrapQuantityOf(b);

export const itemLabel = (item: Pick<PublicSaleWindowItemDto, 'productName' | 'variantName'>) =>
  `${item.productName} ${item.variantName}`;

/** How many of this item can be put in the cart: as many as are left (no per-customer limit). */
export function maxQuantity(item: Pick<PublicSaleWindowItemDto, 'quantityAvailable'>): number {
  return Math.max(0, item.quantityAvailable);
}

export interface CartAdjustment {
  lines: CartLine[];
  /** What exactly we changed (in Lithuanian, shown to the customer). Empty: nothing changed. */
  changes: string[];
}

/**
 * Reconciles the cart with the window: removes items that are not in the window and reduces quantities to
 * the stock. `problems` (from the API error `details.items`) additionally limit the quantity: the server
 * may have seen newer stock than the window on the page.
 *
 * Gift wrapping is silently clamped to the quantity, and if it is disabled in the window or the item does not
 * allow it, it is removed (without a notice: quantities and items do not change).
 */
export function adjustCart(
  lines: CartLine[],
  window: PublicSaleWindowDto,
  problems: OrderItemProblemDto[] = [],
): CartAdjustment {
  const items = new Map(window.items.map((i) => [i.variantId, i]));
  const allowedByProblem = new Map(problems.map((p) => [p.variantId, p.allowed]));
  const result: CartLine[] = [];
  const changes: string[] = [];

  for (const line of lines) {
    const item = items.get(line.variantId);
    if (!item) {
      changes.push(`${line.label}: prekė nebeparduodama, pašalinta iš krepšelio`);
      continue;
    }
    const label = itemLabel(item);
    const available = item.quantityAvailable;
    const allowed = allowedByProblem.get(line.variantId) ?? Number.POSITIVE_INFINITY;
    const cap = Math.max(0, Math.min(available, allowed));

    const giftWrap = (l: CartLine) =>
      withGiftWrap(l, canGiftWrap(window, item) ? giftWrapQuantityOf(l) : 0);

    if (line.quantity <= cap) {
      result.push(giftWrap({ ...line, label }));
      continue;
    }
    if (cap === 0) {
      changes.push(
        available === 0
          ? `${label}: išparduota, pašalinta iš krepšelio`
          : `${label}: nebegalima užsakyti, pašalinta iš krepšelio`,
      );
      continue;
    }
    changes.push(`${label}: liko tik ${cap}, kiekis sumažintas`);
    result.push(giftWrap({ ...line, label, quantity: cap }));
  }
  return { lines: result, changes };
}

/**
 * After GIFT_WRAP_UNAVAILABLE: removes wrapping from the given lines (quantities do not change) and
 * reports which ones. The other lines are reconciled with the (updated) window as usual.
 */
export function removeGiftWrap(
  lines: CartLine[],
  window: PublicSaleWindowDto,
  variantIds: string[],
): CartAdjustment {
  const ids = new Set(variantIds);
  const changes: string[] = [];
  const stripped = lines.map((l) => {
    if (!ids.has(l.variantId) || giftWrapQuantityOf(l) === 0) return l;
    changes.push(`${l.label}: supakuoti kaip dovaną nebegalima, pakavimas pašalintas`);
    return withGiftWrap(l, 0);
  });
  const adjusted = adjustCart(stripped, window);
  return { lines: adjusted.lines, changes: [...changes, ...adjusted.changes] };
}

export interface CartTotals {
  /** Number of units. */
  count: number;
  /** Items total (without wrapping). */
  itemsCents: number;
  /** How many units to gift-wrap. */
  giftWrapCount: number;
  giftWrapCents: number;
  /** itemsCents + giftWrapCents. */
  totalCents: number;
}

/** Totals by the current window prices (wrapping is counted only where it is available). */
export function cartTotals(lines: CartLine[], window: PublicSaleWindowDto | null): CartTotals {
  const items = new Map(window?.items.map((i) => [i.variantId, i]) ?? []);
  const giftWrapPrice = window?.giftWrap?.priceCents ?? 0;
  let count = 0;
  let itemsCents = 0;
  let giftWrapCount = 0;
  for (const l of lines) {
    const item = items.get(l.variantId);
    count += l.quantity;
    itemsCents += (item?.priceCents ?? 0) * l.quantity;
    if (window && canGiftWrap(window, item)) giftWrapCount += giftWrapQuantityOf(l);
  }
  const giftWrapCents = giftWrapCount * giftWrapPrice;
  return {
    count,
    itemsCents,
    giftWrapCount,
    giftWrapCents,
    totalCents: itemsCents + giftWrapCents,
  };
}
