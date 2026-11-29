import { DEFAULT_SHOP_INFO, type ShopInfo, type ShopInfoDto } from '@desert-web/shared';
import { describe, expect, it, vi } from 'vitest';
import { loadShopInfo } from './shop-info';

const SAVED: ShopInfo = {
  seller: { name: 'Ona', businessId: '1', address: 'Kaunas', email: 'ona@example.com', phone: '' },
  social: { facebook: 'https://facebook.com/ona', instagram: '', tiktok: '' },
  texts: { tagline: 'Labas', subtagline: '' },
};

const SAVED_DTO: ShopInfoDto = {
  ...SAVED,
  pickup: { location: 'Vilnius, Gedimino pr. 1', hours: 'Pirm.–penkt. 17:00–20:00' },
  customerEmails: true,
};

const FALLBACK: ShopInfoDto = {
  ...DEFAULT_SHOP_INFO,
  pickup: { location: 'Kovo 11-osios g. 33, Kaunas', hours: '17:00–20:00' },
  customerEmails: false,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('loadShopInfo', () => {
  it('returns the API values and caches them for 60 s', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(SAVED_DTO));
    expect(await loadShopInfo(fetchImpl, 'http://api.test')).toEqual(SAVED_DTO);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/shop-info',
      expect.objectContaining({ next: { revalidate: 60, tags: ['shop-info'] } }),
    );
  });

  it.each([
    ['network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['500', () => Promise.resolve(json({ message: 'klaida' }, 500))],
    ['not JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['invalid shape', () => Promise.resolve(json({ seller: { name: 1 } }))],
  ])('%s: default values (and the default pickup)', async (_name, impl) => {
    expect(await loadShopInfo(vi.fn().mockImplementation(impl), 'http://api.test')).toEqual(
      FALLBACK,
    );
  });

  it.each([
    ['no pickup (old API)', SAVED],
    ['invalid pickup', { ...SAVED, pickup: { location: '', hours: '17:00–20:00' } }],
  ])('%s: pickup by the seller address', async (_name, body) => {
    const fetchImpl = vi.fn().mockResolvedValue(json(body));
    expect(await loadShopInfo(fetchImpl, 'http://api.test')).toEqual({
      ...SAVED,
      pickup: { location: 'Kaunas', hours: '17:00–20:00' },
      customerEmails: false,
    });
  });

  it.each([
    ['no customerEmails (old API)', { ...SAVED, pickup: SAVED_DTO.pickup }],
    ['customerEmails not a boolean', { ...SAVED_DTO, customerEmails: 'true' }],
    ['customerEmails false', { ...SAVED_DTO, customerEmails: false }],
  ])('%s: customer emails are treated as disabled', async (_name, body) => {
    const fetchImpl = vi.fn().mockResolvedValue(json(body));
    expect((await loadShopInfo(fetchImpl, 'http://api.test')).customerEmails).toBe(false);
  });

  it('API unreachable: customerEmails false', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    expect((await loadShopInfo(fetchImpl, 'http://api.test')).customerEmails).toBe(false);
  });
});
