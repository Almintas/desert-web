// Date formats are shared with the API emails (in shop time): see packages/shared/src/time.ts.
import { formatDateTime, SHOP_TIMEZONE } from '@desert-web/shared';

export {
  capitalize,
  formatDateTime,
  formatDateTimeWithWeekday,
  formatDay,
  formatTime,
} from '@desert-web/shared';

/** Lithuanian plural (shared with the API): plural(1, ['prekė', 'prekės', 'prekių']) -> "prekė". */
export { pluralLt as plural } from '@desert-web/shared';

const weekdayFormatter = new Intl.DateTimeFormat('lt-LT', {
  timeZone: SHOP_TIMEZONE,
  weekday: 'long',
});

/** Weekday in the accusative for the middle of a sentence: "sekmadienį", "pirmadienį". */
export function formatWeekdayAccusative(value: string | Date): string {
  return weekdayFormatter.format(new Date(value)).replace(/is$/, 'į');
}

/** "sekmadienį, gruodžio 20 d. 10:00" (for the middle of a sentence, in shop time). */
export function formatOnDateTime(value: string | Date): string {
  return `${formatWeekdayAccusative(value)}, ${formatDateTime(value)}`;
}
