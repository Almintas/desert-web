import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/site-url';

/**
 * Personal order and request pages (/uzsakymas/<token>, /specialus-uzsakymas/<token>)
 * and the internal API are not indexed. The request form itself (/specialus-uzsakymas) stays.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/uzsakymas/', '/specialus-uzsakymas/', '/api/'],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
