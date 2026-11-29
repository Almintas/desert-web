import type { CurrentSaleWindowResponse } from '@desert-web/shared';

/**
 * Ar talpintas vaizdas jau prieštarauja laikrodžiui: atidarytas langas jau uždarytas arba
 * artimiausias jau turėjo atsidaryti (pvz., niekas nežiūrėjo ilgiau nei talpinimo laikas).
 */
export function isOutdated(current: CurrentSaleWindowResponse, now = Date.now()): boolean {
  return (
    current.openWindows.some((w) => Date.parse(w.closesAt) <= now) ||
    (current.upcoming !== null && Date.parse(current.upcoming.opensAt) <= now)
  );
}

/** Talpintas vaizdas be jau pasibaigusių langų (kai API nepasiekiamas). */
export function withoutEnded(
  current: CurrentSaleWindowResponse,
  now = Date.now(),
): CurrentSaleWindowResponse {
  const openWindows = current.openWindows.filter((w) => Date.parse(w.closesAt) > now);
  return { ...current, openWindows, open: openWindows[0] ?? null };
}
