import { formatPickupInfo, type PickupInfo } from './shop';
import { isCalendarDate } from './time';

/**
 * Pickup day texts for customers, the admin and emails. Days are calendar dates
 * "YYYY-MM-DD" (Vilnius calendar), so they are formatted without time zones.
 */

const MONTHS_GENITIVE = [
  'sausio',
  'vasario',
  'kovo',
  'balandžio',
  'gegužės',
  'birželio',
  'liepos',
  'rugpjūčio',
  'rugsėjo',
  'spalio',
  'lapkričio',
  'gruodžio',
] as const;

const MONTHS_SHORT = [
  'saus.',
  'vas.',
  'kov.',
  'bal.',
  'geg.',
  'birž.',
  'liep.',
  'rugpj.',
  'rugs.',
  'spal.',
  'lapkr.',
  'gruod.',
] as const;

/** Accusative case ("atsiimkite antradienį"). Index = Date.getUTCDay(). */
const WEEKDAYS_ACCUSATIVE = [
  'sekmadienį',
  'pirmadienį',
  'antradienį',
  'trečiadienį',
  'ketvirtadienį',
  'penktadienį',
  'šeštadienį',
] as const;

/** Non-breaking space between the number and "d.". */
const D = ' d.';

function parts(date: string): { month: number; day: number; weekday: number } {
  if (!isCalendarDate(date)) throw new Error(`Invalid date: ${date}`);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { month: m - 1, day: d, weekday: new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() };
}

/** „gruodžio 23 d.“ */
export function formatPickupDay(date: string): string {
  const p = parts(date);
  return `${MONTHS_GENITIVE[p.month]} ${p.day}${D}`;
}

/** „antradienį“ */
export function pickupWeekday(date: string): string {
  return WEEKDAYS_ACCUSATIVE[parts(date).weekday]!;
}

/** „gruodžio 23 d., antradienį“ */
export function formatPickupDate(date: string): string {
  return `${formatPickupDay(date)}, ${pickupWeekday(date)}`;
}

/** Short (for tabs): "gruod. 23 d." */
export function formatPickupDayShort(date: string): string {
  const p = parts(date);
  return `${MONTHS_SHORT[p.month]} ${p.day}${D}`;
}

const isNextDay = (a: string, b: string) =>
  new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime() === 86_400_000;

/** „a, b arba c“ */
const joinOr = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} arba ${items.at(-1)}`;

/**
 * Several days as one text (without weekdays):
 * - one: "gruodžio 23 d.";
 * - same month: "gruodžio 23 arba 24 d.", "gruodžio 20, 22 arba 24 d.";
 * - 3 or more consecutive days in the same month: "gruodžio 22–24 d.";
 * - different months: "gruodžio 31 d. arba sausio 2 d.".
 * `short`: short month names ("gruod. 23 arba 24 d.").
 */
export function formatPickupDates(dates: readonly string[], short = false): string {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length === 0) return '';
  const months = short ? MONTHS_SHORT : MONTHS_GENITIVE;
  const ps = sorted.map(parts);
  const sameMonth =
    ps.every((p) => p.month === ps[0]!.month) &&
    sorted.every((d) => d.slice(0, 4) === sorted[0]!.slice(0, 4));
  if (!sameMonth) {
    return joinOr(ps.map((p) => `${months[p.month]} ${p.day}${D}`));
  }
  const month = months[ps[0]!.month];
  const consecutive = sorted.every((d, i) => i === 0 || isNextDay(sorted[i - 1]!, d));
  if (sorted.length >= 3 && consecutive) {
    return `${month} ${ps[0]!.day}–${ps.at(-1)!.day}${D}`;
  }
  return `${month} ${joinOr(ps.map((p) => String(p.day)))}${D}`;
}

/**
 * A single pickup line: "gruodžio 23 d. (antradienį), 17:00–20:00, Kovo 11-osios g. 33,
 * Kaunas". Without a day (old windows and orders): as before, only the location and time.
 */
export function formatPickupLine(date: string | null | undefined, pickup: PickupInfo): string {
  if (!date) return formatPickupInfo(pickup);
  return `${formatPickupDay(date)} (${pickupWeekday(date)}), ${pickup.hours}, ${pickup.location}`;
}

/**
 * The nearest pickup day from `today` (inclusive), otherwise the last one: the default day
 * of the pickup list.
 */
export function defaultPickupDate(dates: readonly string[], today: string): string | null {
  const sorted = [...dates].sort();
  return sorted.find((d) => d >= today) ?? sorted.at(-1) ?? null;
}

/**
 * Pickup by the window's days: a single day like formatPickupLine; several: "gruodžio 23 arba
 * 24 d., 17:00–20:00, Kovo 11-osios g. 33, Kaunas"; no days (old windows): location and time.
 */
export function formatPickupSummary(dates: readonly string[], pickup: PickupInfo): string {
  if (dates.length === 0) return formatPickupInfo(pickup);
  if (dates.length === 1) return formatPickupLine(dates[0], pickup);
  return `${formatPickupDates(dates)}, ${pickup.hours}, ${pickup.location}`;
}
