// The name and the payment text (PAYMENT_TEXT) are shared with the API emails: see
// packages/shared/src/shop.ts. Seller details, social networks and home page
// texts are changed in admin settings (see shop-info.ts).
export { SHOP_NAME } from '@desert-web/shared';

/**
 * The small line under the logo (in the header and the share image). An empty string hides it.
 * Written in lowercase.
 */
export const SHOP_LOGO_SUBLINE = 'rankų darbo';

export const SHOP_DESCRIPTION =
  'Rankų darbo macarons ir kiti desertai. Užsakymai priimami tik pardavimo metu, atsiimama patiems.';

/** "Liko N" is shown only when the stock is not higher than this number. */
export const LOW_STOCK_THRESHOLD = 10;
