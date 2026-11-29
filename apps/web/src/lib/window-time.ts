import type { CurrentSaleWindowResponse } from '@desert-web/shared';

/**
 * Whether the cached view already contradicts the clock: an open window has already closed or
 * the nearest one should already have opened (e.g. nobody looked for longer than the cache time).
 */
export function isOutdated(current: CurrentSaleWindowResponse, now = Date.now()): boolean {
  return (
    current.openWindows.some((w) => Date.parse(w.closesAt) <= now) ||
    (current.upcoming !== null && Date.parse(current.upcoming.opensAt) <= now)
  );
}

/** The cached view without windows that have already ended (when the API is unreachable). */
export function withoutEnded(
  current: CurrentSaleWindowResponse,
  now = Date.now(),
): CurrentSaleWindowResponse {
  const openWindows = current.openWindows.filter((w) => Date.parse(w.closesAt) > now);
  return { ...current, openWindows, open: openWindows[0] ?? null };
}
