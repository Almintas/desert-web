/**
 * Legal texts that the shop owner must approve (shown on /privatumas and
 * /taisykles). Changing them here changes them everywhere.
 */

/**
 * How long order and request data is kept (/privatumas).
 * TODO(owner): adjust to your accounting and tax requirements.
 */
export const DATA_RETENTION_TEXT =
  'Užsakymų duomenis saugome 3 metus nuo užsakymo, nebent įstatymai reikalauja ilgiau.';

/**
 * What happens to an unclaimed order (/taisykles).
 * TODO(owner): state how long you keep an unclaimed order and whether it must be paid for.
 */
export const UNCLAIMED_ORDER_TEXT = 'Neatsiimtas užsakymas laikomas iki atsiėmimo dienos pabaigos.';

/** The terms of purchase page (footer, order and request forms). */
export const TERMS_PATH = '/taisykles';
export const PRIVACY_PATH = '/privatumas';
