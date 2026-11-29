import {
  type WebCacheTag,
  DEFAULT_PICKUP_INFO,
  DEFAULT_SHOP_INFO,
  defaultPickupInfo,
  pickupInfoInputSchema,
  type ShopInfoDto,
  shopInfoInputSchema,
} from '@desert-web/shared';
import { cache } from 'react';
import { webEnv } from './env';

/** How many seconds the shop info is cached (admin changes are visible within ~a minute). */
export const SHOP_INFO_REVALIDATE_SECONDS = 60;
/** Cache tag: cleared after admin settings changes (see app/api/revalidate). */
export const SHOP_INFO_TAG = 'shop-info' satisfies WebCacheTag;
const SHOP_INFO_TIMEOUT_MS = 3_000;

/**
 * When the API is unreachable or the response is invalid. customerEmails: false, so we never
 * promise an email we might not send.
 */
export const FALLBACK_SHOP_INFO: ShopInfoDto = {
  ...DEFAULT_SHOP_INFO,
  pickup: DEFAULT_PICKUP_INFO,
  customerEmails: false,
};

type Fetch = (
  input: string,
  init?: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
) => Promise<Response>;

/**
 * Shop info and pickup from the API (GET /shop-info), cached for 60 s. Any
 * error (API unreachable, non-2xx, invalid response) returns the defaults, so
 * the footer and the home page never break (also at build time, when the API or API_URL
 * is missing). Without `pickup` (old API): the default pickup by the seller address. Without
 * `customerEmails` (old API) or when not true: customer emails are treated as disabled.
 */
export async function loadShopInfo(
  fetchImpl: Fetch = fetch,
  apiUrl?: string,
): Promise<ShopInfoDto> {
  try {
    // The variables are checked here (not in the parameter default): during a production build API_URL
    // may be missing, and then the defaults apply too.
    const res = await fetchImpl(`${apiUrl ?? webEnv().apiUrl}/shop-info`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: SHOP_INFO_REVALIDATE_SECONDS, tags: [SHOP_INFO_TAG] },
      signal: AbortSignal.timeout(SHOP_INFO_TIMEOUT_MS),
    });
    if (!res.ok) return FALLBACK_SHOP_INFO;
    const body: unknown = await res.json();
    const shop = shopInfoInputSchema.safeParse(body);
    if (!shop.success) return FALLBACK_SHOP_INFO;
    const pickup = pickupInfoInputSchema.safeParse((body as { pickup?: unknown }).pickup);
    return {
      ...shop.data,
      pickup: pickup.success ? pickup.data : defaultPickupInfo(shop.data.seller),
      customerEmails: (body as { customerEmails?: unknown }).customerEmails === true,
    };
  } catch {
    return FALLBACK_SHOP_INFO;
  }
}

/** One call per request (the layout, the page and components share the result). */
export const getShopInfo = cache(() => loadShopInfo());
