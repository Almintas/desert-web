import type { SpecialOrderConfigDto } from '@desert-web/shared';
import { describe, expect, it, vi } from 'vitest';
import { loadSpecialOrderConfig, specialOrdersOffered } from './special-orders';

const CONFIG: SpecialOrderConfigDto = {
  enabled: true,
  leadTimeDays: 7,
  maxDaysAhead: 90,
  earliestDate: '2026-12-05',
  latestDate: '2027-02-26',
  products: [
    {
      id: 'p1',
      name: 'Medaus tortas',
      slug: 'medaus-tortas',
      description: '',
      category: 'tortai',
      allergens: ['pienas'],
      images: [],
      minQuantity: 5,
      variants: [{ id: 'v1', name: '1 kg', priceCents: 2500 }],
    },
  ],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('loadSpecialOrderConfig', () => {
  it('talpinama 60 s (antraštė, pagrindinis puslapis)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(CONFIG));
    expect(await loadSpecialOrderConfig({}, fetchImpl, 'http://api.test')).toEqual(CONFIG);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/special-orders/config',
      expect.objectContaining({ next: { revalidate: 60, tags: ['special-order-config'] } }),
    );
  });

  it('fresh: be talpinimo (pati forma)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(CONFIG));
    await loadSpecialOrderConfig({ fresh: true }, fetchImpl, 'http://api.test');
    const init = fetchImpl.mock.calls[0]![1];
    expect(init).toMatchObject({ cache: 'no-store' });
    expect(init.next).toBeUndefined();
  });

  it.each([
    ['tinklo klaida', () => Promise.reject(new TypeError('fetch failed'))],
    ['500', () => Promise.resolve(json({ message: 'klaida' }, 500))],
    ['ne JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['netinkama forma', () => Promise.resolve(json({ enabled: 'taip' }))],
    ['netinkama data', () => Promise.resolve(json({ ...CONFIG, earliestDate: '2026-02-30' }))],
  ])('%s: null', async (_name, impl) => {
    expect(
      await loadSpecialOrderConfig({}, vi.fn().mockImplementation(impl), 'http://api.test'),
    ).toBeNull();
  });
});

describe('specialOrdersOffered', () => {
  it('tik įjungta ir su produktais', () => {
    expect(specialOrdersOffered(CONFIG)).toBe(true);
    expect(specialOrdersOffered({ ...CONFIG, enabled: false })).toBe(false);
    expect(specialOrdersOffered({ ...CONFIG, products: [] })).toBe(false);
    expect(specialOrdersOffered(null)).toBe(false);
  });
});
