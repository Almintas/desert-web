import { bakeryJsonLd, jsonLdScript } from '@/lib/json-ld';
import { getShopInfo } from '@/lib/shop-info';
import { siteUrl } from '@/lib/site-url';

/** schema.org Bakery pagrindiniame puslapyje (paieškos sistemoms), iš parduotuvės informacijos. */
export async function BakeryJsonLd() {
  const shop = await getShopInfo();
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdScript(bakeryJsonLd(shop, siteUrl()?.toString())) }}
    />
  );
}
