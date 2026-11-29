import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/site-url';

/**
 * Asmeniniai užsakymų ir užklausų puslapiai (/uzsakymas/<token>, /specialus-uzsakymas/<token>)
 * ir vidinis API neindeksuojami. Pati užklausos forma (/specialus-uzsakymas) lieka.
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
