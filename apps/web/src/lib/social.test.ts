import { describe, expect, it } from 'vitest';
import { visibleSocialLinks } from './social';

describe('visibleSocialLinks', () => {
  it('skips empty and whitespace-only links, keeps the network order', () => {
    expect(
      visibleSocialLinks({
        tiktok: '',
        instagram: ' https://www.instagram.com/parduotuve ',
        facebook: '   ',
      }),
    ).toEqual([
      {
        network: 'instagram',
        label: 'Instagram',
        href: 'https://www.instagram.com/parduotuve',
      },
    ]);
  });

  it('shows all profiles', () => {
    expect(
      visibleSocialLinks({
        facebook: 'https://www.facebook.com/vincentomacarons',
        instagram: 'https://instagram.com/vincentomacarons/',
        tiktok: 'https://www.tiktok.com/@vincentomacarons',
      }).map((link) => link.label),
    ).toEqual(['Facebook', 'Instagram', 'TikTok']);
  });

  it('platform home pages (without a profile) are not shown', () => {
    expect(
      visibleSocialLinks({
        facebook: 'https://www.facebook.com/',
        instagram: 'https://www.instagram.com',
        tiktok: 'https://www.tiktok.com//',
      }),
    ).toEqual([]);
  });

  it('all empty → an empty list (nothing shown in the footer)', () => {
    expect(visibleSocialLinks({ facebook: '', instagram: '', tiktok: '' })).toEqual([]);
  });
});
