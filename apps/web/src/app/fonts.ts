import { Bodoni_Moda, Fraunces, Manrope } from 'next/font/google';

// Fonts are hosted together with the site (next/font): no requests to Google and no layout shift.
// latin-ext: ą č ę ė į š ų ū ž.

/**
 * Logo only (the wordmark). A variable font: weight 400–900 and optical size
 * (opsz 6–96). The logo sets opsz itself (thin, high-contrast strokes). Not suitable for headings:
 * the hairlines are tiring to read at their sizes.
 */
export const displayFont = Bodoni_Moda({
  subsets: ['latin', 'latin-ext'],
  weight: 'variable',
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-bodoni',
});

/**
 * Headings (h1–h3), item names, the shop name in the footer. A variable font:
 * weight 100–900, optical size (opsz 9–144, the browser picks it by font size) and SOFT
 * (0–100, rounds the corners; globals.css uses 50). Lower stroke contrast than Bodoni.
 */
export const headingFont = Fraunces({
  subsets: ['latin', 'latin-ext'],
  weight: 'variable',
  axes: ['opsz', 'SOFT'],
  display: 'swap',
  variable: '--font-fraunces',
});

/** Text and UI. */
export const bodyFont = Manrope({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-manrope',
});
