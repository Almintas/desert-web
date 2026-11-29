import { describe, expect, it } from 'vitest';
import { cartBarHref } from './links';

describe('cartBarHref', () => {
  const base = {
    windowId: 'w1',
    openCount: 1,
    itemVariantIds: ['a', 'b', 'c'],
  };
  const line = (variantId: string, quantity = 1) => ({ variantId, quantity });

  it('returns to the last opened item if it is in the window', () => {
    expect(cartBarHref({ ...base, lastProductId: 'b', cartLines: [line('a'), line('c')] })).toBe(
      '/uzsakymas?preke=b',
    );
  });

  it('the item is no longer in the window: the window item most recently put in the cart', () => {
    expect(
      cartBarHref({
        ...base,
        lastProductId: 'gone',
        cartLines: [line('a'), line('c'), line('also-gone')],
      }),
    ).toBe('/uzsakymas?preke=c');
  });

  it('nothing remembered: the most recently added item, skipping zero quantities', () => {
    expect(
      cartBarHref({ ...base, lastProductId: null, cartLines: [line('b'), line('a', 0)] }),
    ).toBe('/uzsakymas?preke=b');
  });

  it('neither a remembered nor a valid cart item: the regular order', () => {
    expect(cartBarHref({ ...base, lastProductId: null, cartLines: [] })).toBe('/uzsakymas');
    expect(cartBarHref({ ...base, lastProductId: 'gone', cartLines: [line('gone')] })).toBe(
      '/uzsakymas',
    );
  });

  it('several open windows: keeps ?langas=', () => {
    expect(cartBarHref({ ...base, openCount: 2, lastProductId: 'a', cartLines: [] })).toBe(
      '/uzsakymas?langas=w1&preke=a',
    );
    expect(cartBarHref({ ...base, openCount: 2, lastProductId: null, cartLines: [] })).toBe(
      '/uzsakymas?langas=w1',
    );
  });
});
