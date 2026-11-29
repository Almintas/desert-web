import { describe, expect, it } from 'vitest';
import { absoluteUrl, siteUrl } from './site-url';

describe('siteUrl', () => {
  it('SITE_URL, otherwise the Vercel production domain, otherwise nothing', () => {
    expect(siteUrl({ SITE_URL: 'https://desertai.lt' })?.origin).toBe('https://desertai.lt');
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'desert.vercel.app' })?.origin).toBe(
      'https://desert.vercel.app',
    );
    expect(siteUrl({})).toBeUndefined();
  });

  it('absoluteUrl', () => {
    expect(absoluteUrl('/privatumas', { SITE_URL: 'https://desertai.lt/' })).toBe(
      'https://desertai.lt/privatumas',
    );
    expect(absoluteUrl('/', {})).toBe('http://localhost:3000/');
  });
});
