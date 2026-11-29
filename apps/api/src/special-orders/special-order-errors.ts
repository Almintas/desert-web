import type { SpecialOrderErrorCode } from '@desert-web/shared';

/** An error with a `code` (SPECIAL_ORDER_ERROR_CODES) and extra fields. */
export function specialOrderError(
  Exception: new (body: object) => Error,
  code: SpecialOrderErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
): Error {
  return new Exception({ code, message, ...extra });
}
