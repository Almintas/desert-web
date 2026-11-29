import { SHOP_NAME } from '@desert-web/shared';

/**
 * The wordmark: the name on two lines in Bodoni Moda, with the dot of the first "i"
 * replaced by a small macaron. Shared by the site header (components/wordmark.tsx) and
 * the share image (app/opengraph-image.tsx).
 */

/** Lines: "Vincento" above "Macarons". */
export const WORDMARK_LINES = SHOP_NAME.split(/\s+/).filter(Boolean);

/**
 * Bodoni Moda weight. Optical size: 96 for large sizes (the OG font was generated with opsz 96),
 * lower in the header (globals.css --wordmark-opsz).
 */
export const WORDMARK_WEIGHT = 400 as const;

/**
 * Dotless "i" (ı) metrics in em units, measured from Bodoni Moda (wght 400, opsz 96):
 * ı width 568/2000, the "i" dot center x 285/2000, y 1400/2000 above the baseline,
 * the dot diameter 240/2000 (top at 0.76em, almost at the cap height of 0.75em).
 */
const DOTLESS_I_ADVANCE = 0.284;
const DOT_CENTER_X = 0.1425;
const CAP_HEIGHT = 0.75;

/** Macaron size in em (slightly larger than the dot, so the shape is visible). */
export const MACARON_DOT = { width: 0.19, height: 0.15 } as const;

/** The macaron is larger than the dot, so its center is lowered: its top matches the top of the "V". */
const DOT_CENTER_Y = CAP_HEIGHT - MACARON_DOT.height / 2;

/**
 * The macaron's position when it comes in the text right after "ı": a negative left margin moves it back above
 * the letter, a right margin returns the cursor to its place (the total width is zero), and
 * vertical-align raises the bottom above the baseline. All in em, so it fits any size
 * and does not depend on the font's ascent / descent metrics.
 */
export const MACARON_DOT_OFFSET = {
  marginLeft: DOT_CENTER_X - MACARON_DOT.width / 2 - DOTLESS_I_ADVANCE,
  marginRight: DOTLESS_I_ADVANCE - DOT_CENTER_X - MACARON_DOT.width / 2,
  bottom: DOT_CENTER_Y - MACARON_DOT.height / 2,
} as const;

/** Parts of the first line: the text up to the "i" (with ı) and after it. Without an "i" no macaron is shown. */
export function splitAtFirstI(word: string): { before: string; after: string } | null {
  const index = word.indexOf('i');
  if (index < 0) return null;
  return { before: `${word.slice(0, index)}ı`, after: word.slice(index + 1) };
}

/** A macaron from the side (top shell, filling, bottom shell), viewBox 0 0 24 19. */
export const MACARON_VIEWBOX = '0 0 24 19';
export const MACARON_PATHS = {
  top: 'M1.5 8.6C1.5 3.9 6.2 1 12 1s10.5 2.9 10.5 7.6Z',
  filling: 'M2.6 8.6h18.8a1.4 1.4 0 0 1 0 2.8H2.6a1.4 1.4 0 0 1 0-2.8Z',
  bottom: 'M1.5 11.4h21c0 4.2-4.7 6.6-10.5 6.6S1.5 15.6 1.5 11.4Z',
} as const;

/** Colors: the accent red (like --accent) and a light filling. */
export const MACARON_COLORS = { shell: '#a3423a', filling: '#f6e3df' } as const;
