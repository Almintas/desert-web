import { DEFAULT_SHOP_INFO } from '@desert-web/shared';
import { describe, expect, it } from 'vitest';
import { bakeryJsonLd, jsonLdScript } from './json-ld';

describe('bakeryJsonLd', () => {
  it('visi laukai: adresas, el. paštas, telefonas be tarpų, tik profilių nuorodos', () => {
    expect(
      bakeryJsonLd(
        {
          seller: {
            name: 'Ona Onaitė',
            businessId: '123',
            address: 'Kovo 11-osios g. 33, Kaunas',
            email: 'labas@desertai.lt',
            phone: '+370 612 34567',
          },
          social: {
            facebook: 'https://www.facebook.com/',
            instagram: 'https://www.instagram.com/vincentomacarons',
            tiktok: '',
          },
        },
        'https://desertai.lt/',
      ),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Bakery',
      name: expect.any(String),
      url: 'https://desertai.lt/',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Kovo 11-osios g. 33, Kaunas',
        addressCountry: 'LT',
      },
      email: 'labas@desertai.lt',
      telephone: '+37061234567',
      sameAs: ['https://www.instagram.com/vincentomacarons'],
    });
  });

  it('tušti laukai praleidžiami', () => {
    const data = bakeryJsonLd(
      {
        seller: { ...DEFAULT_SHOP_INFO.seller, address: '', email: '', phone: '' },
        social: { facebook: '', instagram: '', tiktok: '' },
      },
      undefined,
    );
    expect(Object.keys(data).sort()).toEqual(['@context', '@type', 'name']);
  });

  it('jsonLdScript užkoduoja <', () => {
    expect(jsonLdScript({ name: '</script><b>' })).toBe('{"name":"\\u003c/script>\\u003cb>"}');
  });
});
