/**
 * The base site address for absolute URLs (OG, sitemap, robots, JSON-LD): SITE_URL
 * (e.g. https://desertai.lt), or if it is not set, the Vercel production domain
 * (VERCEL_PROJECT_PRODUCTION_URL, without https://). Without both: undefined.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL | undefined {
  const explicit = env.SITE_URL?.trim();
  if (explicit) return new URL(explicit);
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? new URL(`https://${vercel}`) : undefined;
}

/** An absolute address (sitemap, robots): without SITE_URL in development – http://localhost:3000. */
export function absoluteUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
): string {
  return new URL(path, siteUrl(env) ?? 'http://localhost:3000').toString();
}
