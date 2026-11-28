import { formatPickupInfo, type PickupInfo } from './shop';
import { isCalendarDate } from './time';

/**
 * Atsiėmimo dienų tekstai pirkėjams, adminui ir laiškams. Dienos yra kalendorinės datos
 * „YYYY-MM-DD“ (Vilniaus kalendorius), todėl formatuojamos be laiko zonų.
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

/** Galininkas („atsiimkite antradienį“). Indeksas = Date.getUTCDay(). */
const WEEKDAYS_ACCUSATIVE = [
  'sekmadienį',
  'pirmadienį',
  'antradienį',
  'trečiadienį',
  'ketvirtadienį',
  'penktadienį',
  'šeštadienį',
] as const;

/** Nelaužomas tarpas tarp skaičiaus ir „d.“. */
const D = ' d.';

function parts(date: string): { month: number; day: number; weekday: number } {
  if (!isCalendarDate(date)) throw new Error(`Netinkama data: ${date}`);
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

/** Trumpai (skirtukams): „gruod. 23 d.“ */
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
 * Kelios dienos vienu tekstu (be savaitės dienų):
 * - viena: „gruodžio 23 d.“;
 * - tas pats mėnuo: „gruodžio 23 arba 24 d.“, „gruodžio 20, 22 arba 24 d.“;
 * - 3 ir daugiau iš eilės tą patį mėnesį: „gruodžio 22–24 d.“;
 * - skirtingi mėnesiai: „gruodžio 31 d. arba sausio 2 d.“.
 * `short`: trumpi mėnesių pavadinimai („gruod. 23 arba 24 d.“).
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
 * Viena atsiėmimo eilutė: „gruodžio 23 d. (antradienį), 17:00–20:00, Kovo 11-osios g. 33,
 * Kaunas“. Be dienos (seni langai ir užsakymai): kaip anksčiau, tik vieta ir laikas.
 */
export function formatPickupLine(date: string | null | undefined, pickup: PickupInfo): string {
  if (!date) return formatPickupInfo(pickup);
  return `${formatPickupDay(date)} (${pickupWeekday(date)}), ${pickup.hours}, ${pickup.location}`;
}

/**
 * Artimiausia atsiėmimo diena nuo `today` (imtinai), kitaip paskutinė: atsiėmimo sąrašo
 * numatytoji diena.
 */
export function defaultPickupDate(dates: readonly string[], today: string): string | null {
  const sorted = [...dates].sort();
  return sorted.find((d) => d >= today) ?? sorted.at(-1) ?? null;
}

/**
 * Atsiėmimas pagal lango dienas: viena diena kaip formatPickupLine; kelios: „gruodžio 23 arba
 * 24 d., 17:00–20:00, Kovo 11-osios g. 33, Kaunas“; be dienų (seni langai): vieta ir laikas.
 */
export function formatPickupSummary(dates: readonly string[], pickup: PickupInfo): string {
  if (dates.length === 0) return formatPickupInfo(pickup);
  if (dates.length === 1) return formatPickupLine(dates[0], pickup);
  return `${formatPickupDates(dates)}, ${pickup.hours}, ${pickup.location}`;
}
