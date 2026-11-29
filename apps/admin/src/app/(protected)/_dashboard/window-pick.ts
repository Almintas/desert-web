import type { AdminSaleWindowDto, AdminSaleWindowItemDto } from '@desert-web/shared';

const time = (iso: string) => new Date(iso).getTime();

/**
 * The overview window: the open one (the earliest opened), otherwise the nearest published
 * upcoming one, otherwise the newest (by opening time) non-cancelled one. Cancelled ones are not shown.
 */
export function pickDashboardWindow(windows: AdminSaleWindowDto[]): AdminSaleWindowDto | null {
  const byOpensAsc = [...windows].sort((a, b) => time(a.opensAt) - time(b.opensAt));
  return (
    byOpensAsc.find((w) => w.phase === 'open') ??
    byOpensAsc.find((w) => w.phase === 'upcoming') ??
    byOpensAsc.reverse().find((w) => w.phase !== 'cancelled') ??
    null
  );
}

export type StockLevel = 'sold-out' | 'low' | 'ok';

/** Sold out (0) or running low (≤ 20 % of the quantity, but with a threshold of at least 3 units). */
export function stockLevel(
  item: Pick<AdminSaleWindowItemDto, 'quantityAvailable' | 'quantityTotal'>,
): StockLevel {
  if (item.quantityAvailable <= 0) return 'sold-out';
  const threshold = Math.max(3, Math.ceil(item.quantityTotal * 0.2));
  return item.quantityAvailable <= threshold ? 'low' : 'ok';
}

/**
 * Windows for the pickup list button: published and already opened (running or finished). Whether
 * they still have unfinished orders is checked by the overview. It may also be a window other than the overview one
 * (e.g. closed yesterday when another one is already published).
 */
export function windowsForPickupList(
  windows: AdminSaleWindowDto[],
  now: Date = new Date(),
): AdminSaleWindowDto[] {
  return windows.filter((w) => w.status === 'published' && time(w.opensAt) <= now.getTime());
}
