/**
 * Pirkėjui rodomi klaidų tekstai, bendri užsakymo ir specialaus užsakymo formoms. Be
 * `server-only`, kad juos galėtų naudoti ir gryna (testuojama) formų logika.
 */

/** Per daug bandymų (API 429): rodoma vietoje, ne klaidos puslapis. */
export const TOO_MANY_REQUESTS_MESSAGE = 'Per daug bandymų. Pabandykite po kelių minučių.';

export const TURNSTILE_FAILED_MESSAGE =
  'Nepavyko patvirtinti, kad esate ne robotas. Bandykite dar kartą.';

export const TURNSTILE_UNAVAILABLE_MESSAGE =
  'Šiuo metu nepavyksta patikrinti užklausos. Bandykite dar kartą po minutės.';

/** Web ir API INTERNAL_API_SECRET nesutampa arba API 5xx: ne pirkėjo klaida. */
export const SHOP_ERROR_MESSAGE = 'Parduotuvėje įvyko klaida. Bandykite dar kartą po minutės.';

/**
 * API neatsakė laiku. Užsakymas galėjo būti priimtas, bet pakartojus su tuo pačiu
 * clientRequestId API grąžina tą patį užsakymą, todėl kartoti saugu.
 */
export const TIMEOUT_MESSAGE =
  'Parduotuvė neatsakė laiku. Bandykite dar kartą – tas pats užsakymas dukart nebus pateiktas.';

/** Kaip TIMEOUT_MESSAGE, specialaus užsakymo užklausai. */
export const SPECIAL_TIMEOUT_MESSAGE =
  'Parduotuvė neatsakė laiku. Bandykite dar kartą – ta pati užklausa dukart nebus pateikta.';

/** Tinklo klaida kreipiantis į API. */
export const NETWORK_ERROR_MESSAGE =
  'Nepavyko susisiekti su parduotuve. Patikrinkite ryšį ir bandykite dar kartą.';
