/**
 * Page addresses with window and item params. Without `server-only`: also used in client
 * components (the card, the cart bar).
 */

/** The query param that selects one of several open windows. */
export const WINDOW_PARAM = 'langas';

/** The query param on the order page: the item (variant ID) the customer opened. */
export const PRODUCT_PARAM = 'preke';

/** A page address for a specific window (without the param if only one is open). */
export function windowHref(path: string, windowId: string, openCount: number): string {
  return openCount > 1 ? `${path}?${WINDOW_PARAM}=${encodeURIComponent(windowId)}` : path;
}

/** The order page (with `?langas=` when several windows are open), optionally with an item. */
export function checkoutHref(windowId: string, openCount: number, variantId?: string): string {
  const params = new URLSearchParams();
  if (openCount > 1) params.set(WINDOW_PARAM, windowId);
  if (variantId) params.set(PRODUCT_PARAM, variantId);
  const query = params.toString();
  return query ? `/uzsakymas?${query}` : '/uzsakymas';
}

/**
 * Where the cart bar summary links to (the whole bar except "Užsakyti"): back to the last
 * item opened on the order page. If it is no longer in the window, to the item most recently put in the cart
 * (a new line is added at the end of the cart), and if there is none either, to the regular order.
 */
export function cartBarHref({
  windowId,
  openCount,
  itemVariantIds,
  lastProductId,
  cartLines,
}: {
  windowId: string;
  openCount: number;
  /** The current window's items (variant IDs). */
  itemVariantIds: readonly string[];
  /** The last item shown on the order page (sessionStorage) or null. */
  lastProductId: string | null;
  /** Cart lines in the order they were added. */
  cartLines: readonly { variantId: string; quantity: number }[];
}): string {
  const inWindow = (id: string) => itemVariantIds.includes(id);
  const target =
    lastProductId !== null && inWindow(lastProductId)
      ? lastProductId
      : cartLines.findLast((l) => l.quantity > 0 && inWindow(l.variantId))?.variantId;
  return checkoutHref(windowId, openCount, target);
}
