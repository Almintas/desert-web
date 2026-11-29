import {
  addCalendarDays,
  SPECIAL_ORDER_MAX_QUANTITY,
  type SpecialOrderProductDto,
} from '@desert-web/shared';
import { describe, expect, it } from 'vitest';
import {
  TOO_MANY_REQUESTS_MESSAGE,
  TURNSTILE_FAILED_MESSAGE,
  TURNSTILE_UNAVAILABLE_MESSAGE,
} from './order-errors';
import {
  CHECK_FIELDS_MESSAGE,
  DISABLED_MESSAGE,
  estimatedTotalCents,
  NO_DATE_MESSAGE,
  NO_ITEMS_MESSAGE,
  parseQuantity,
  QUANTITY_FIX_MESSAGE,
  quantityError,
  quantityErrors,
  sanitizeQuantityInput,
  selectedLines,
  stateFromApiError,
  stepDown,
  stepUp,
  UNAVAILABLE_MESSAGE,
  validateSpecialOrder,
} from './special-order-form';

const V = {
  small: 'a00000000000000000000001',
  big: 'a00000000000000000000002',
  box: 'b00000000000000000000001',
};

const product = (
  id: string,
  minQuantity: number,
  variants: { id: string; name: string; priceCents: number }[],
): SpecialOrderProductDto => ({
  id,
  name: id === 'cake' ? 'Medaus tortas' : 'Makaronai',
  slug: id,
  description: '',
  category: 'tortai',
  allergens: [],
  images: [],
  minQuantity,
  variants,
});

const PRODUCTS = [
  product('cake', 5, [
    { id: V.small, name: '1 kg', priceCents: 2500 },
    { id: V.big, name: '2 kg', priceCents: 4800 },
  ]),
  product('macarons', 10, [{ id: V.box, name: '24 vnt.', priceCents: 3000 }]),
];

const LIMITS = { earliestDate: '2026-12-05', latestDate: '2027-02-26' };

const VALUES = {
  name: 'Ona Onaitė',
  email: 'ona@example.com',
  phone: '+37061234567',
  desiredDate: '2026-12-20',
  customerNotes: '',
};

describe('quantities', () => {
  it('parseQuantity: empty is 0, digits are a number, anything else NaN', () => {
    expect(parseQuantity('')).toBe(0);
    expect(parseQuantity(undefined)).toBe(0);
    expect(parseQuantity(' 12 ')).toBe(12);
    expect(parseQuantity('1.5')).toBeNaN();
    expect(parseQuantity('-3')).toBeNaN();
  });

  it('sanitizeQuantityInput: digits only, no leading zeros, not longer than the maximum', () => {
    expect(sanitizeQuantityInput('12a')).toBe('12');
    expect(sanitizeQuantityInput('007')).toBe('7');
    expect(sanitizeQuantityInput('0')).toBe('0');
    expect(sanitizeQuantityInput('1234567')).toBe('12345');
  });

  it('"+" from 0 to the minimum, "−" from the minimum to 0', () => {
    expect(stepUp(0, 5)).toBe(5);
    expect(stepUp(3, 5)).toBe(5);
    expect(stepUp(5, 5)).toBe(6);
    expect(stepUp(SPECIAL_ORDER_MAX_QUANTITY, 5)).toBe(SPECIAL_ORDER_MAX_QUANTITY);
    expect(stepDown(6, 5)).toBe(5);
    expect(stepDown(5, 5)).toBe(0);
    expect(stepDown(3, 5)).toBe(0);
    expect(stepDown(Number.NaN, 5)).toBe(0);
  });

  it('quantityError: 0 is not an error, 1..min-1 is an error with the minimum', () => {
    expect(quantityError(0, 5)).toBeNull();
    expect(quantityError(1, 5)).toBe('Mažiausias kiekis: 5 pakuotės');
    expect(quantityError(4, 5)).toBe('Mažiausias kiekis: 5 pakuotės');
    expect(quantityError(5, 5)).toBeNull();
    expect(quantityError(SPECIAL_ORDER_MAX_QUANTITY + 1, 5)).toMatch(/^Daugiausia/);
    expect(quantityError(Number.NaN, 5)).toBe('Įveskite sveikąjį skaičių');
  });

  it('quantityErrors: by each product minimum', () => {
    expect(quantityErrors(PRODUCTS, { [V.small]: '3', [V.big]: '5', [V.box]: '9' })).toEqual({
      [V.small]: 'Mažiausias kiekis: 5 pakuotės',
      [V.box]: 'Mažiausias kiekis: 10 pakuočių',
    });
  });
});

describe('lines and the estimated total', () => {
  it('a line is counted only when the quantity > 0 (product order)', () => {
    const lines = selectedLines(PRODUCTS, { [V.box]: '10', [V.small]: '', [V.big]: '0' });
    expect(lines).toEqual([
      {
        productId: 'macarons',
        variantId: V.box,
        productName: 'Makaronai',
        variantName: '24 vnt.',
        quantity: 10,
        priceCents: 3000,
        minQuantity: 10,
      },
    ]);
  });

  it('an invalid quantity does not create a line', () => {
    expect(selectedLines(PRODUCTS, { [V.small]: 'x' })).toEqual([]);
  });

  it('estimated total: base price × quantity, in cents', () => {
    const lines = selectedLines(PRODUCTS, { [V.small]: '5', [V.big]: '6', [V.box]: '10' });
    expect(estimatedTotalCents(lines)).toBe(5 * 2500 + 6 * 4800 + 10 * 3000);
    expect(estimatedTotalCents([])).toBe(0);
  });
});

describe('validateSpecialOrder', () => {
  it('a valid request', () => {
    expect(validateSpecialOrder(VALUES, PRODUCTS, { [V.small]: '5' }, LIMITS)).toEqual({
      ok: true,
      fieldErrors: {},
      quantityErrors: {},
    });
  });

  it('nothing selected: an error on the dessert list', () => {
    const result = validateSpecialOrder(VALUES, PRODUCTS, {}, LIMITS);
    expect(result.ok).toBe(false);
    expect(result.fieldErrors.items).toBe(NO_ITEMS_MESSAGE);
  });

  it('too small quantity: an error on the line, not on the list', () => {
    const result = validateSpecialOrder(VALUES, PRODUCTS, { [V.small]: '2' }, LIMITS);
    expect(result.ok).toBe(false);
    expect(result.quantityErrors).toEqual({ [V.small]: 'Mažiausias kiekis: 5 pakuotės' });
    expect(result.fieldErrors.items).toBeUndefined();
  });

  it('contacts and notes are checked with the same schema as the API', () => {
    const result = validateSpecialOrder(
      { ...VALUES, name: 'O', email: 'ne-pastas', phone: '12', customerNotes: 'x'.repeat(2001) },
      PRODUCTS,
      { [V.small]: '5' },
      LIMITS,
    );
    expect(result.fieldErrors).toEqual({
      name: 'Įveskite vardą (bent 2 raidės)',
      email: 'Netinkamas el. pašto adresas',
      phone: 'Per trumpas telefono numeris',
      customerNotes: 'Per ilgos pastabos (iki 2000 simbolių)',
    });
  });

  it('date: empty, too early, too late, limits inclusive', () => {
    const check = (desiredDate: string) =>
      validateSpecialOrder({ ...VALUES, desiredDate }, PRODUCTS, { [V.small]: '5' }, LIMITS)
        .fieldErrors.desiredDate;
    expect(check('')).toBe(NO_DATE_MESSAGE);
    expect(check(addCalendarDays(LIMITS.earliestDate, -1))).toBe(
      'Anksčiausia galima data: gruodžio 5 d.',
    );
    expect(check(addCalendarDays(LIMITS.latestDate, 1))).toBe(
      'Vėliausia galima data: vasario 26 d.',
    );
    expect(check(LIMITS.earliestDate)).toBeUndefined();
    expect(check(LIMITS.latestDate)).toBeUndefined();
  });
});

describe('stateFromApiError', () => {
  const failure = (status: number, body: unknown, message = 'API pranešimas') => ({
    status,
    body,
    message,
  });

  it('QUANTITY_BELOW_MINIMUM: errors and new minimums by variant', () => {
    const { state } = stateFromApiError(
      failure(400, {
        code: 'QUANTITY_BELOW_MINIMUM',
        details: { items: [{ variantId: V.small, requested: 5, minimum: 8 }] },
      }),
    );
    expect(state).toEqual({
      status: 'error',
      message: QUANTITY_FIX_MESSAGE,
      quantityErrors: { [V.small]: 'Mažiausias kiekis: 8 pakuotės' },
      minimums: { [V.small]: 8 },
    });
  });

  it('PRODUCT_NOT_AVAILABLE: variants no longer available', () => {
    const { state } = stateFromApiError(
      failure(400, {
        code: 'PRODUCT_NOT_AVAILABLE',
        details: { items: [{ variantId: V.box, requested: 10 }, { bad: true }] },
      }),
    );
    expect(state).toEqual({
      status: 'error',
      message: UNAVAILABLE_MESSAGE,
      unavailableVariantIds: [V.box],
    });
  });

  it('DESIRED_DATE_TOO_EARLY / TOO_LATE: an error on the date and new limits', () => {
    expect(
      stateFromApiError(
        failure(400, { code: 'DESIRED_DATE_TOO_EARLY', details: { earliestDate: '2026-12-06' } }),
      ).state,
    ).toEqual({
      status: 'error',
      message: CHECK_FIELDS_MESSAGE,
      fieldErrors: { desiredDate: 'Anksčiausia galima data: gruodžio 6 d.' },
      dateLimits: { earliestDate: '2026-12-06' },
    });
    expect(
      stateFromApiError(
        failure(400, { code: 'DESIRED_DATE_TOO_LATE', details: { latestDate: '2027-02-25' } }),
      ).state,
    ).toMatchObject({
      fieldErrors: { desiredDate: 'Vėliausia galima data: vasario 25 d.' },
      dateLimits: { latestDate: '2027-02-25' },
    });
  });

  it('SPECIAL_ORDERS_DISABLED: the form is locked', () => {
    expect(stateFromApiError(failure(409, { code: 'SPECIAL_ORDERS_DISABLED' })).state).toEqual({
      status: 'disabled',
      message: DISABLED_MESSAGE,
    });
  });

  it('IDEMPOTENCY_CONFLICT: the API message and a new request ID', () => {
    expect(
      stateFromApiError(failure(409, { code: 'IDEMPOTENCY_CONFLICT' }, 'Jau panaudota')).state,
    ).toEqual({ status: 'error', message: 'Jau panaudota', resetRequestId: true });
  });

  it('Turnstile and 429: the same texts as in the order form', () => {
    expect(stateFromApiError(failure(403, { code: 'TURNSTILE_FAILED' })).state).toEqual({
      status: 'error',
      message: TURNSTILE_FAILED_MESSAGE,
    });
    expect(stateFromApiError(failure(503, { code: 'TURNSTILE_UNAVAILABLE' })).state).toEqual({
      status: 'error',
      message: TURNSTILE_UNAVAILABLE_MESSAGE,
    });
    expect(stateFromApiError(failure(429, { code: 'TOO_MANY_REQUESTS' })).state).toEqual({
      status: 'error',
      message: TOO_MANY_REQUESTS_MESSAGE,
    });
    expect(stateFromApiError(failure(429, null)).state).toEqual({
      status: 'error',
      message: TOO_MANY_REQUESTS_MESSAGE,
    });
  });

  it('400 with issues: errors on the fields', () => {
    const { state } = stateFromApiError(
      failure(400, {
        issues: [
          { path: 'customer.email', message: 'Netinkamas el. pašto adresas' },
          { path: 'desiredDate', message: 'Netinkama data' },
          { path: 'items.0.quantity', message: 'Per didelis kiekis' },
        ],
      }),
    );
    expect(state).toEqual({
      status: 'error',
      message: CHECK_FIELDS_MESSAGE,
      fieldErrors: {
        email: 'Netinkamas el. pašto adresas',
        desiredDate: 'Netinkama data',
        items: 'Per didelis kiekis',
      },
    });
  });

  it('FORBIDDEN_CLIENT and 5xx: a generic text for the customer, details to the log', () => {
    const forbidden = stateFromApiError(failure(403, { code: 'FORBIDDEN_CLIENT' }));
    expect(forbidden.state).toMatchObject({
      status: 'error',
      message: expect.stringMatching(/klaida/),
    });
    expect(forbidden.log).toMatch(/INTERNAL_API_SECRET/);
    const server = stateFromApiError(failure(500, { message: 'boom' }));
    expect(server.state).toMatchObject({
      status: 'error',
      message: expect.stringMatching(/klaida/),
    });
    expect(server.log).toMatch(/500/);
  });

  it('another error: the API message', () => {
    expect(stateFromApiError(failure(404, { code: 'X' }, 'Nerasta')).state).toEqual({
      status: 'error',
      message: 'Nerasta',
    });
  });
});
