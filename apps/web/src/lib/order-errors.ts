/**
 * Error texts shown to the customer, shared by the order and special order forms. Without
 * `server-only`, so the pure (tested) form logic can use them too.
 */

/** Too many attempts (API 429): shown in place, not as an error page. */
export const TOO_MANY_REQUESTS_MESSAGE = 'Per daug bandymų. Pabandykite po kelių minučių.';

export const TURNSTILE_FAILED_MESSAGE =
  'Nepavyko patvirtinti, kad esate ne robotas. Bandykite dar kartą.';

export const TURNSTILE_UNAVAILABLE_MESSAGE =
  'Šiuo metu nepavyksta patikrinti užklausos. Bandykite dar kartą po minutės.';

/** The web and API INTERNAL_API_SECRET do not match, or an API 5xx: not the customer's error. */
export const SHOP_ERROR_MESSAGE = 'Parduotuvėje įvyko klaida. Bandykite dar kartą po minutės.';

/**
 * The API did not respond in time. The order may have been accepted, but on a retry with the same
 * clientRequestId the API returns the same order, so retrying is safe.
 */
export const TIMEOUT_MESSAGE =
  'Parduotuvė neatsakė laiku. Bandykite dar kartą – tas pats užsakymas dukart nebus pateiktas.';

/** Like TIMEOUT_MESSAGE, for a special order request. */
export const SPECIAL_TIMEOUT_MESSAGE =
  'Parduotuvė neatsakė laiku. Bandykite dar kartą – ta pati užklausa dukart nebus pateikta.';

/** A network error when calling the API. */
export const NETWORK_ERROR_MESSAGE =
  'Nepavyko susisiekti su parduotuve. Patikrinkite ryšį ir bandykite dar kartą.';
