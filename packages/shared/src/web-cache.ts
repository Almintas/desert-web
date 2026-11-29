import { z } from 'zod';

/**
 * Cache tags of web (the customer site). After admin changes the API calls web
 * POST WEB_REVALIDATE_PATH with these tags so customers see the new data immediately.
 * - `sale-windows`: GET /sale-windows/current (windows, items, stock);
 * - `shop-info`: GET /shop-info (seller, social networks, tagline, pickup);
 * - `special-order-config`: GET /special-orders/config (enabled flag and products).
 */
export const WEB_CACHE_TAGS = ['sale-windows', 'shop-info', 'special-order-config'] as const;
export type WebCacheTag = (typeof WEB_CACHE_TAGS)[number];

/** Web revalidation endpoint (authenticated with X-Internal-Secret = INTERNAL_API_SECRET). */
export const WEB_REVALIDATE_PATH = '/api/revalidate';

export const webRevalidateInputSchema = z.object({
  tags: z
    .array(z.enum(WEB_CACHE_TAGS))
    .min(1)
    .max(WEB_CACHE_TAGS.length)
    .refine((tags) => new Set(tags).size === tags.length, 'Duplicate tags'),
});
export type WebRevalidateInput = z.infer<typeof webRevalidateInputSchema>;
