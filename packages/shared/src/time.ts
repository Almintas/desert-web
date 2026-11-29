/**
 * The DB stores times in UTC. Customers and the admin see them in shop time.
 */
export const SHOP_TIMEZONE = 'Europe/Vilnius';

const dateTimeFormatter = new Intl.DateTimeFormat('lt-LT', {
  timeZone: SHOP_TIMEZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

const dateFormatter = new Intl.DateTimeFormat('lt-LT', {
  timeZone: SHOP_TIMEZONE,
  dateStyle: 'medium',
});

export function formatShopDateTime(value: Date | string): string {
  return dateTimeFormatter.format(new Date(value));
}

export function formatShopDate(value: Date | string): string {
  return dateFormatter.format(new Date(value));
}

const yearFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: SHOP_TIMEZONE,
  year: 'numeric',
});

/** Year in shop time (e.g. December 31, 23:30 in Vilnius is still the old year). */
export function getShopYear(value: Date | string = new Date()): number {
  return Number(yearFormatter.format(new Date(value)));
}

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: SHOP_TIMEZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function vilniusParts(instant: number): LocalParts {
  const parts: Record<string, number> = {};
  for (const p of partsFormatter.formatToParts(new Date(instant))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year!,
    month: parts.month!,
    day: parts.day!,
    hour: parts.hour!,
    minute: parts.minute!,
    second: parts.second!,
  };
}

/** Vilnius offset from UTC in milliseconds at that instant (+2 h in winter, +3 h in summer). */
function vilniusOffset(instant: number): number {
  const truncated = Math.floor(instant / 1000) * 1000;
  const p = vilniusParts(truncated);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - truncated;
}

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const DAY_MS = 86_400_000;

/**
 * Vilnius local time from `<input type="datetime-local">` ("2026-12-20T10:00") -> UTC Date.
 * Returns null if the string is invalid (e.g. 2026-02-30T10:00).
 *
 * Clock changes (Europe/Vilnius, last Sunday of March and October):
 * - In March, local time 03:00–03:59 does not exist (03:00 EET -> 04:00 EEST). Such a time is
 *   pushed forward across the gap: 03:30 -> 04:30 EEST (01:30 UTC).
 * - In October, 03:00–03:59 happens twice (04:00 EEST -> 03:00 EET). The earlier one is taken,
 *   i.e. summer time: 03:30 -> 03:30 EEST (00:30 UTC).
 * This is the same rule as Temporal `disambiguation: 'compatible'`.
 */
export function vilniusLocalToUtc(local: string): Date | null {
  const m = LOCAL_DATE_TIME.exec(local.trim());
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map((v) => Number(v ?? 0)) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
  // Fields read "as UTC"; check that the day exists (February 30 etc.).
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(asUtc);
  if (check.getUTCFullYear() !== year || check.getUTCDate() !== day) return null;

  // Offsets a day before and after: a clock change in Vilnius happens at most once a day.
  const offsetBefore = vilniusOffset(asUtc - DAY_MS);
  const offsetAfter = vilniusOffset(asUtc + DAY_MS);
  const candidates = [asUtc - offsetBefore, asUtc - offsetAfter].filter(
    (t) => t + vilniusOffset(t) === asUtc,
  );
  // Both fit: a repeated hour, take the earlier one. Neither: a non-existent hour,
  // take the offset before the change (the result lands after the gap).
  return new Date(candidates.length > 0 ? Math.min(...candidates) : asUtc - offsetBefore);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** UTC Date / ISO -> Vilnius local time for an `<input type="datetime-local">` field ("2026-12-20T10:00"). */
export function utcToVilniusLocal(value: Date | string): string {
  const p = vilniusParts(new Date(value).getTime());
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

// --- Lithuanian date formats for customers (web and emails), in shop time ---

const ltFormatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('lt-LT', { timeZone: SHOP_TIMEZONE, ...options });

const dayFormatter = ltFormatter({ month: 'long', day: 'numeric' });
const weekdayFormatter = ltFormatter({ weekday: 'long' });
const timeFormatter = ltFormatter({ hour: '2-digit', minute: '2-digit' });
const dayKeyFormatter = ltFormatter({ year: 'numeric', month: '2-digit', day: '2-digit' });

/** "gruodžio 20 d." (no line break between the number and "d."). */
export const formatDay = (value: string | Date) =>
  dayFormatter.format(new Date(value)).replace(/(\d+) d\./, '$1 d.');

/** "10:00" */
export const formatTime = (value: string | Date) => timeFormatter.format(new Date(value));

/** "gruodžio 20 d. 10:00" (in shop time). */
export const formatDateTime = (value: string | Date) => `${formatDay(value)} ${formatTime(value)}`;

/** "sekmadienis, gruodžio 20 d., 10:00" (for the start of a sentence: capitalize). */
export function formatDateTimeWithWeekday(value: string | Date): string {
  return `${weekdayFormatter.format(new Date(value))}, ${formatDay(value)}, ${formatTime(value)}`;
}

export const capitalize = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/**
 * Pickup time (for the start of a sentence): "Sekmadienis, gruodžio 20 d., 10:00–14:00" or, if on different days,
 * "gruodžio 20 d. 10:00 – gruodžio 21 d. 14:00".
 */
export function formatPickupRange(from: string | Date, to: string | Date): string {
  const sameDay = dayKeyFormatter.format(new Date(from)) === dayKeyFormatter.format(new Date(to));
  // A dash with word joiners: the time range does not break in half.
  if (sameDay) return capitalize(`${formatDateTimeWithWeekday(from)}⁠–⁠${formatTime(to)}`);
  return `${formatDateTime(from)} – ${formatDateTime(to)}`;
}

// --- Calendar dates ("YYYY-MM-DD", no time) ---
//
// A calendar date (e.g. the desired day of a special order) is not an instant: it is
// stored and passed as a "YYYY-MM-DD" string, so it cannot shift by a day because of the time
// zone or daylight saving time. "Today" is always computed in Vilnius time (shopToday).

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether the string is an existing calendar date "YYYY-MM-DD" (2026-02-30 is not). */
export function isCalendarDate(value: string): boolean {
  const m = CALENDAR_DATE.exec(value);
  if (!m) return false;
  const [year, month, day] = m.slice(1).map(Number) as [number, number, number];
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** Today's date in Vilnius time ("YYYY-MM-DD"), e.g. 2026-12-31T22:30Z -> "2027-01-01". */
export function shopToday(now: Date | string = new Date()): string {
  const p = vilniusParts(new Date(now).getTime());
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Calendar date + `days` days (pure calendar arithmetic, no time zones). */
export function addCalendarDays(date: string, days: number): string {
  const m = CALENDAR_DATE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const calendarDayFormatter = new Intl.DateTimeFormat('lt-LT', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
});
const calendarWeekdayFormatter = new Intl.DateTimeFormat('lt-LT', {
  timeZone: 'UTC',
  weekday: 'long',
});

/** Calendar date "YYYY-MM-DD" -> Date (noon UTC), only for formatting in the UTC zone. */
function calendarNoon(date: string): Date {
  const m = CALENDAR_DATE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
}

/** "2026-12-20" -> "gruodžio 20 d." (without the weekday; fits after "nuo", "iki"). */
export function formatCalendarDay(date: string): string {
  return calendarDayFormatter.format(calendarNoon(date)).replace(/(\d+) d\./, '$1 d.');
}

/** "2026-12-20" -> "gruodžio 20 d., sekmadienis" (without a time zone shift). */
export function formatCalendarDate(date: string): string {
  const noon = calendarNoon(date);
  const day = calendarDayFormatter.format(noon).replace(/(\d+) d\./, '$1 d.');
  return `${day}, ${calendarWeekdayFormatter.format(noon)}`;
}

// --- Relative time for the admin ("po 2 val. 15 min.", "rytoj 10:00") ---

/** Accusative case: "atsidaro penktadienį 10:00". Index = Date.getUTCDay() for a calendar date. */
const WEEKDAY_ACCUSATIVE = [
  'sekmadienį',
  'pirmadienį',
  'antradienį',
  'trečiadienį',
  'ketvirtadienį',
  'penktadienį',
  'šeštadienį',
] as const;

const RELATIVE_DURATION_MAX_MS = 12 * 3_600_000;

/** Duration in minutes -> "2 val. 15 min.", "45 min.", "3 val.". */
function formatDurationMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min.`;
  return m === 0 ? `${h} val.` : `${h} val. ${m} min.`;
}

/** Number of calendar days (Vilnius time) from `from` to `to` (may be negative). */
function calendarDayDiff(from: string, to: string): number {
  const ms = (d: string) => calendarNoon(d).getTime();
  return Math.round((ms(to) - ms(from)) / DAY_MS);
}

/**
 * Simple relative time in shop time, suitable after a verb ("uždaroma …",
 * "atsidaro …", "uždarytas …"):
 * - within 12 h ahead: "po 2 val. 15 min." (less than a minute: "po 1 min.");
 * - within 12 h back: "prieš 40 min." (less than a minute: "ką tik");
 * - otherwise by day: "šiandien 18:00", "rytoj 10:00", "vakar 18:00",
 *   "penktadienį 10:00" (up to 6 days ahead), "gruodžio 20 d. 10:00".
 */
export function formatRelativeShopTime(
  target: Date | string,
  now: Date | string = new Date(),
): string {
  const targetDate = new Date(target);
  const nowDate = new Date(now);
  const diff = targetDate.getTime() - nowDate.getTime();

  if (diff >= 0 && diff < RELATIVE_DURATION_MAX_MS) {
    return `po ${formatDurationMinutes(Math.max(1, Math.ceil(diff / 60_000)))}`;
  }
  if (diff < 0 && -diff < RELATIVE_DURATION_MAX_MS) {
    const minutes = Math.floor(-diff / 60_000);
    return minutes < 1 ? 'ką tik' : `prieš ${formatDurationMinutes(minutes)}`;
  }

  const days = calendarDayDiff(shopToday(nowDate), shopToday(targetDate));
  const time = formatTime(targetDate);
  if (days === 0) return `šiandien ${time}`;
  if (days === 1) return `rytoj ${time}`;
  if (days === -1) return `vakar ${time}`;
  if (days > 1 && days < 7) {
    return `${WEEKDAY_ACCUSATIVE[calendarNoon(shopToday(targetDate)).getUTCDay()]} ${time}`;
  }
  return formatDateTime(targetDate);
}

/** Whether the instant `value` is today in shop time. */
export function isShopToday(value: Date | string, now: Date | string = new Date()): boolean {
  return shopToday(value) === shopToday(now);
}
