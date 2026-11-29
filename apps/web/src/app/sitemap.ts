import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/site-url';
import {
  getCachedSpecialOrderConfig,
  SPECIAL_ORDER_PATH,
  specialOrdersOffered,
} from '@/lib/special-orders';

/** Vieši puslapiai. Specialaus užsakymo forma – tik kai užklausos priimamos. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const special = specialOrdersOffered(await getCachedSpecialOrderConfig());
  const paths: { path: string; priority: number }[] = [
    { path: '/', priority: 1 },
    ...(special ? [{ path: SPECIAL_ORDER_PATH, priority: 0.6 }] : []),
    { path: '/privatumas', priority: 0.2 },
  ];
  return paths.map(({ path, priority }) => ({ url: absoluteUrl(path), priority }));
}
