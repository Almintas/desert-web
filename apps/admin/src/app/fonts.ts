import { Bodoni_Moda } from 'next/font/google';

/**
 * The same logo font as in the shop (apps/web/src/app/fonts.ts): variable, with optical
 * size (opsz). latin-ext: ą č ę…
 */
export const wordmarkFont = Bodoni_Moda({
  subsets: ['latin', 'latin-ext'],
  weight: 'variable',
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-wordmark',
});
