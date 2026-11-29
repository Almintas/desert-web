import type { SaleWindowStatus } from './enums';
import { shopToday } from './time';

export interface SaleWindowTiming {
  status: SaleWindowStatus;
  opensAt: Date | string;
  closesAt: Date | string;
}

/**
 * A window is open when it is published and the current time is in [opensAt, closesAt).
 * The backend MUST check this on every order; the frontend only displays it.
 */
export function isSaleWindowOpen(saleWindow: SaleWindowTiming, now: Date = new Date()): boolean {
  if (saleWindow.status !== 'published') return false;
  const t = now.getTime();
  return new Date(saleWindow.opensAt).getTime() <= t && t < new Date(saleWindow.closesAt).getTime();
}

export type SaleWindowPhase = 'draft' | 'cancelled' | 'upcoming' | 'open' | 'closed';

export function getSaleWindowPhase(
  saleWindow: SaleWindowTiming,
  now: Date = new Date(),
): SaleWindowPhase {
  if (saleWindow.status === 'draft' || saleWindow.status === 'cancelled') return saleWindow.status;
  const t = now.getTime();
  if (t < new Date(saleWindow.opensAt).getTime()) return 'upcoming';
  if (t < new Date(saleWindow.closesAt).getTime()) return 'open';
  return 'closed';
}

/** Maximum number of pickup days in one window. */
export const PICKUP_DATES_MAX = 7;

/**
 * The first pickup day earlier than the window's closing day (Vilnius calendar), or
 * null. Pickup is only allowed on the day the window closes or later.
 */
export function pickupDateBeforeClose(
  pickupDates: readonly string[],
  closesAt: Date | string,
): string | null {
  const closeDay = shopToday(closesAt);
  return pickupDates.find((d) => d < closeDay) ?? null;
}
