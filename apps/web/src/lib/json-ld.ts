import { SHOP_NAME, type ShopInfo } from '@desert-web/shared';
import { visibleSocialLinks } from './social';

/**
 * schema.org Bakery (LocalBusiness) pagrindiniam puslapiui iš parduotuvės informacijos.
 * Tušti laukai praleidžiami; sameAs – tik matomi socialinių tinklų profiliai.
 */
export function bakeryJsonLd(
  shop: Pick<ShopInfo, 'seller' | 'social'>,
  url: string | undefined,
): Record<string, unknown> {
  const { seller } = shop;
  const phone = seller.phone.trim().replace(/[^\d+]/g, '');
  const sameAs = visibleSocialLinks(shop.social).map((l) => l.href);
  return {
    '@context': 'https://schema.org',
    '@type': 'Bakery',
    name: SHOP_NAME,
    ...(url ? { url } : {}),
    ...(seller.address.trim()
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: seller.address.trim(),
            addressCountry: 'LT',
          },
        }
      : {}),
    ...(seller.email.trim() ? { email: seller.email.trim() } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

/** JSON <script> turiniui: `<` užkoduojamas, kad tekstas negalėtų uždaryti žymės. */
export const jsonLdScript = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
