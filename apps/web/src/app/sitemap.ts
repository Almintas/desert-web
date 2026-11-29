import type { MetadataRoute } from 'next';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/legal';
import { absoluteUrl } from '@/lib/site-url';
import {
  getCachedSpecialOrderConfig,
  SPECIAL_ORDER_PATH,
  specialOrdersOffered,
} from '@/lib/special-orders';

/** Public pages. The special order form only when requests are accepted. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const special = specialOrdersOffered(await getCachedSpecialOrderConfig());
  const paths: { path: string; priority: number }[] = [
    { path: '/', priority: 1 },
    ...(special ? [{ path: SPECIAL_ORDER_PATH, priority: 0.6 }] : []),
    { path: TERMS_PATH, priority: 0.2 },
    { path: PRIVACY_PATH, priority: 0.2 },
  ];
  return paths.map(({ path, priority }) => ({ url: absoluteUrl(path), priority }));
}
