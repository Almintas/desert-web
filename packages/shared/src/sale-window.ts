import type { SaleWindowStatus } from './enums';
import { shopToday } from './time';

export interface SaleWindowTiming {
  status: SaleWindowStatus;
  opensAt: Date | string;
  closesAt: Date | string;
}

/**
 * Langas atidarytas, kai jis paskelbtas ir dabartinis laikas yra [opensAt, closesAt).
 * Backendas TURI tai tikrinti kiekvieno užsakymo metu; frontendas tik rodo.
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

/** Daugiausia atsiėmimo dienų viename lange. */
export const PICKUP_DATES_MAX = 7;

/**
 * Pirmoji atsiėmimo diena, ankstesnė už lango uždarymo dieną (Vilniaus kalendorius), arba
 * null. Atsiimti galima tik tą dieną, kai langas užsidaro, arba vėliau.
 */
export function pickupDateBeforeClose(
  pickupDates: readonly string[],
  closesAt: Date | string,
): string | null {
  const closeDay = shopToday(closesAt);
  return pickupDates.find((d) => d < closeDay) ?? null;
}
