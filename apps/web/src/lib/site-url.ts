/**
 * Bazinis svetainės adresas absoliutiems URL (OG, sitemap, robots, JSON-LD): SITE_URL
 * (pvz., https://desertai.lt), o jo nenustačius Vercel produkcijos domenas
 * (VERCEL_PROJECT_PRODUCTION_URL, be https://). Be abiejų: undefined.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL | undefined {
  const explicit = env.SITE_URL?.trim();
  if (explicit) return new URL(explicit);
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? new URL(`https://${vercel}`) : undefined;
}

/** Absoliutus adresas (sitemap, robots): be SITE_URL vystant – http://localhost:3000. */
export function absoluteUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
): string {
  return new URL(path, siteUrl(env) ?? 'http://localhost:3000').toString();
}
