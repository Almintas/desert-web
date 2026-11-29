import { isCalendarDate, type SpecialOrderConfigDto, type WebCacheTag } from '@desert-web/shared';
import { cache } from 'react';
import { webEnv } from './env';

/** How many seconds the config is cached for the header and the home page (like shop-info). */
export const SPECIAL_ORDER_CONFIG_REVALIDATE_SECONDS = 60;
/** Cache tag: cleared after admin settings and product changes (see app/api/revalidate). */
export const SPECIAL_ORDER_CONFIG_TAG = 'special-order-config' satisfies WebCacheTag;
const SPECIAL_ORDER_CONFIG_TIMEOUT_MS = 3_000;

/** The request page address (header, home page, emails). */
export const SPECIAL_ORDER_PATH = '/specialus-uzsakymas';

type Fetch = (
  input: string,
  init?: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
) => Promise<Response>;

/** A minimal response check: without it a broken response would break the page. */
function isConfig(body: unknown): body is SpecialOrderConfigDto {
  const c = body as Partial<SpecialOrderConfigDto> | null;
  return (
    !!c &&
    typeof c.enabled === 'boolean' &&
    typeof c.earliestDate === 'string' &&
    isCalendarDate(c.earliestDate) &&
    typeof c.latestDate === 'string' &&
    isCalendarDate(c.latestDate) &&
    Array.isArray(c.products) &&
    c.products.every(
      (p) =>
        !!p &&
        typeof p.id === 'string' &&
        typeof p.minQuantity === 'number' &&
        Array.isArray(p.variants) &&
        Array.isArray(p.images) &&
        Array.isArray(p.allergens),
    )
  );
}

/**
 * GET /special-orders/config. null: API unreachable, non-2xx or an invalid response
 * (also at build time, when the API or API_URL is missing).
 *
 * - `fresh: false` (header, home page): cached for 60 s, like shop-info.
 * - `fresh: true` (the request form itself): always fresh, so that the enabled flag, the date limits
 *   and the product list match what the API will check on submission.
 */
export async function loadSpecialOrderConfig(
  options: { fresh?: boolean } = {},
  fetchImpl: Fetch = fetch,
  apiUrl?: string,
): Promise<SpecialOrderConfigDto | null> {
  try {
    const res = await fetchImpl(`${apiUrl ?? webEnv().apiUrl}/special-orders/config`, {
      headers: { Accept: 'application/json' },
      ...(options.fresh
        ? { cache: 'no-store' }
        : {
            next: {
              revalidate: SPECIAL_ORDER_CONFIG_REVALIDATE_SECONDS,
              tags: [SPECIAL_ORDER_CONFIG_TAG],
            },
          }),
      signal: AbortSignal.timeout(SPECIAL_ORDER_CONFIG_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isConfig(body) ? body : null;
  } catch {
    return null;
  }
}

/** Whether to show links to a special order (enabled and there is something to order). Error: no. */
export const specialOrdersOffered = (config: SpecialOrderConfigDto | null): boolean =>
  !!config && config.enabled && config.products.length > 0;

/** The cached config, one call per request (the header and the page share it). */
export const getCachedSpecialOrderConfig = cache(() => loadSpecialOrderConfig());
