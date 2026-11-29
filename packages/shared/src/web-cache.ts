import { z } from 'zod';

/**
 * Web (pirkėjų svetainės) talpyklos žymės. API po admin pakeitimų kviečia web
 * POST WEB_REVALIDATE_PATH su šiomis žymėmis, kad pirkėjai iškart matytų naujus duomenis.
 * - `sale-windows`: GET /sale-windows/current (langai, prekės, likučiai);
 * - `shop-info`: GET /shop-info (pardavėjas, socialiniai tinklai, šūkis, atsiėmimas);
 * - `special-order-config`: GET /special-orders/config (įjungimas ir produktai).
 */
export const WEB_CACHE_TAGS = ['sale-windows', 'shop-info', 'special-order-config'] as const;
export type WebCacheTag = (typeof WEB_CACHE_TAGS)[number];

/** Web revalidacijos endpointas (autentifikuojamas X-Internal-Secret = INTERNAL_API_SECRET). */
export const WEB_REVALIDATE_PATH = '/api/revalidate';

export const webRevalidateInputSchema = z.object({
  tags: z
    .array(z.enum(WEB_CACHE_TAGS))
    .min(1)
    .max(WEB_CACHE_TAGS.length)
    .refine((tags) => new Set(tags).size === tags.length, 'Žymės kartojasi'),
});
export type WebRevalidateInput = z.infer<typeof webRevalidateInputSchema>;
