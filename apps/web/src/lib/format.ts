// Datų formatai bendri su API laiškais (parduotuvės laiku): žr. packages/shared/src/time.ts.
import { formatDateTime, SHOP_TIMEZONE } from '@desert-web/shared';

export {
  capitalize,
  formatDateTime,
  formatDateTimeWithWeekday,
  formatDay,
  formatTime,
} from '@desert-web/shared';

/** Lietuviška daugiskaita (bendra su API): plural(1, ['prekė', 'prekės', 'prekių']) -> „prekė“. */
export { pluralLt as plural } from '@desert-web/shared';

const weekdayFormatter = new Intl.DateTimeFormat('lt-LT', {
  timeZone: SHOP_TIMEZONE,
  weekday: 'long',
});

/** Savaitės diena galininku sakinio viduriui: „sekmadienį“, „pirmadienį“. */
export function formatWeekdayAccusative(value: string | Date): string {
  return weekdayFormatter.format(new Date(value)).replace(/is$/, 'į');
}

/** „sekmadienį, gruodžio 20 d. 10:00“ (sakinio viduriui, parduotuvės laiku). */
export function formatOnDateTime(value: string | Date): string {
  return `${formatWeekdayAccusative(value)}, ${formatDateTime(value)}`;
}
