import {
  addCalendarDays,
  formatCalendarDate,
  formatPackages,
  formatPhone,
  formatRelativeShopTime,
  isShopToday,
  getShopYear,
  isCalendarDate,
  parsePickupHours,
  shopToday,
  utcToVilniusLocal,
  vilniusLocalToUtc,
} from '@desert-web/shared';

describe('getShopYear (Europe/Vilnius)', () => {
  it('December 31, 23:30 in Vilnius is still the old year', () => {
    expect(getShopYear('2026-12-31T21:30:00Z')).toBe(2026);
  });

  it('January 1, 00:30 in Vilnius is already the new year', () => {
    expect(getShopYear('2026-12-31T22:30:00Z')).toBe(2027);
  });

  it('also accepts a Date object', () => {
    expect(getShopYear(new Date('2026-12-31T22:30:00Z'))).toBe(2027);
  });
});

describe('vilniusLocalToUtc / utcToVilniusLocal', () => {
  const toUtc = (local: string) => vilniusLocalToUtc(local)?.toISOString() ?? null;

  it.each([
    ['2026-12-20T10:00', '2026-12-20T08:00:00.000Z'], // winter, EET +2
    ['2026-07-01T10:00', '2026-07-01T07:00:00.000Z'], // summer, EEST +3
    ['2026-01-01T00:00', '2025-12-31T22:00:00.000Z'], // year boundary
    ['2028-02-29T23:59', '2028-02-29T21:59:00.000Z'], // leap year
    ['2026-12-20T10:00:30', '2026-12-20T08:00:30.000Z'], // with seconds
  ])('%s -> %s and back', (local, utc) => {
    expect(toUtc(local)).toBe(utc);
    expect(utcToVilniusLocal(utc)).toBe(local.slice(0, 16));
  });

  describe('March clock change (2026-03-29, 03:00 EET -> 04:00 EEST)', () => {
    it('before and after the gap: as usual', () => {
      expect(toUtc('2026-03-29T02:59')).toBe('2026-03-29T00:59:00.000Z');
      expect(toUtc('2026-03-29T04:00')).toBe('2026-03-29T01:00:00.000Z');
    });

    it('a non-existent hour is pushed forward across the gap', () => {
      expect(toUtc('2026-03-29T03:00')).toBe('2026-03-29T01:00:00.000Z');
      expect(toUtc('2026-03-29T03:30')).toBe('2026-03-29T01:30:00.000Z');
      expect(utcToVilniusLocal(vilniusLocalToUtc('2026-03-29T03:30')!)).toBe('2026-03-29T04:30');
    });

    it('window length across the change: 00:00–12:00 is 11 hours', () => {
      const ms =
        vilniusLocalToUtc('2026-03-29T12:00')!.getTime() -
        vilniusLocalToUtc('2026-03-29T00:00')!.getTime();
      expect(ms).toBe(11 * 3_600_000);
    });
  });

  describe('October clock change (2026-10-25, 04:00 EEST -> 03:00 EET)', () => {
    it('a repeated hour: the earlier (summer time) instant is taken', () => {
      expect(toUtc('2026-10-25T03:00')).toBe('2026-10-25T00:00:00.000Z');
      expect(toUtc('2026-10-25T03:30')).toBe('2026-10-25T00:30:00.000Z');
    });

    it('both instants of the repeated hour map back to the same local time', () => {
      expect(utcToVilniusLocal('2026-10-25T00:30:00Z')).toBe('2026-10-25T03:30');
      expect(utcToVilniusLocal('2026-10-25T01:30:00Z')).toBe('2026-10-25T03:30');
    });

    it('before and after the repeated hour: as usual', () => {
      expect(toUtc('2026-10-25T02:59')).toBe('2026-10-24T23:59:00.000Z');
      expect(toUtc('2026-10-25T04:00')).toBe('2026-10-25T02:00:00.000Z');
    });

    it('window length across the change: 00:00–12:00 is 13 hours', () => {
      const ms =
        vilniusLocalToUtc('2026-10-25T12:00')!.getTime() -
        vilniusLocalToUtc('2026-10-25T00:00')!.getTime();
      expect(ms).toBe(13 * 3_600_000);
    });
  });

  it.each([
    '',
    'rytoj',
    '2026-02-30T10:00',
    '2026-13-01T10:00',
    '2026-12-20T24:00',
    '2026-12-20 10:00',
    '2026-12-20',
  ])('invalid input %j -> null', (local) => {
    expect(vilniusLocalToUtc(local)).toBeNull();
  });
});

describe('calendar dates ("YYYY-MM-DD")', () => {
  it('isCalendarDate: only existing dates without time', () => {
    expect(isCalendarDate('2026-12-20')).toBe(true);
    expect(isCalendarDate('2028-02-29')).toBe(true);
    for (const v of [
      '2026-02-29',
      '2026-13-01',
      '2026-12-32',
      '2026-1-5',
      '2026-12-20T00:00',
      '',
    ]) {
      expect(isCalendarDate(v)).toBe(false);
    }
  });

  it.each([
    ['2026-12-31T21:59:00Z', '2026-12-31'], // 23:59 in Vilnius
    ['2026-12-31T22:00:00Z', '2027-01-01'], // 00:00 in Vilnius, UTC is still the old year
    ['2026-07-15T20:59:00Z', '2026-07-15'], // summer: 23:59 EEST
    ['2026-07-15T21:00:00Z', '2026-07-16'], // 00:00 EEST
    ['2026-03-29T00:59:00Z', '2026-03-29'], // 02:59 EET, before the change
    ['2026-10-25T00:30:00Z', '2026-10-25'], // repeated hour (EEST)
    ['2026-10-25T01:30:00Z', '2026-10-25'], // repeated hour (EET)
  ])('shopToday(%s) = %s', (now, expected) => {
    expect(shopToday(new Date(now))).toBe(expected);
  });

  it('addCalendarDays: month, year and DST boundaries do not matter', () => {
    expect(addCalendarDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addCalendarDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addCalendarDays('2026-10-24', 7)).toBe('2026-10-31');
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addCalendarDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addCalendarDays('2026-01-01', 365)).toBe('2027-01-01');
    expect(() => addCalendarDays('20.12.2026', 1)).toThrow();
  });

  it('formatCalendarDate: in Lithuanian, no shift by a day', () => {
    expect(formatCalendarDate('2026-12-20')).toBe('gruodžio 20\u00a0d., sekmadienis');
    expect(formatCalendarDate('2026-03-29')).toBe('kovo 29\u00a0d., sekmadienis');
    expect(formatCalendarDate('2027-01-01')).toBe('sausio 1\u00a0d., penktadienis');
  });
});

describe('formatRelativeShopTime (Europe/Vilnius)', () => {
  // 2026-12-18 (Friday) 10:00 in Vilnius = 08:00 UTC.
  const now = '2026-12-18T08:00:00Z';

  it.each([
    ['2026-12-18T10:15:00Z', 'po 2 val. 15 min.'],
    ['2026-12-18T08:45:00Z', 'po 45 min.'],
    ['2026-12-18T11:00:00Z', 'po 3 val.'],
    ['2026-12-18T08:00:20Z', 'po 1 min.'],
    ['2026-12-18T07:20:00Z', 'prieš 40 min.'],
    ['2026-12-18T07:59:40Z', 'ką tik'],
    ['2026-12-18T20:30:00Z', 'šiandien 22:30'],
    ['2026-12-19T08:00:00Z', 'rytoj 10:00'],
    ['2026-12-17T16:00:00Z', 'vakar 18:00'],
    ['2026-12-22T08:00:00Z', 'antradienį 10:00'],
    ['2026-12-28T08:00:00Z', 'gruodžio 28\u00a0d. 10:00'],
  ])('%s -> %s', (target, expected) => {
    expect(formatRelativeShopTime(target, now)).toBe(expected);
  });

  it('"rytoj" is counted in Vilnius days, not UTC days', () => {
    // 23:30 in Vilnius (21:30 UTC); 13 h later it is already the next Vilnius day.
    expect(formatRelativeShopTime('2026-12-19T10:30:00Z', '2026-12-18T21:30:00Z')).toBe(
      'rytoj 12:30',
    );
  });

  it('isShopToday by the Vilnius day', () => {
    expect(isShopToday('2026-12-18T21:59:00Z', now)).toBe(true);
    expect(isShopToday('2026-12-18T22:01:00Z', now)).toBe(false);
  });
});

describe('parsePickupHours', () => {
  it.each([
    ['17:00–20:00', { from: '17:00', to: '20:00' }],
    ['9:30 - 12:00', { from: '09:30', to: '12:00' }],
    [' 10:00—14:15 ', { from: '10:00', to: '14:15' }],
  ])('"%s"', (hours, expected) => {
    expect(parsePickupHours(hours)).toEqual(expected);
  });

  it.each(['Pirm.–penkt. 17:00–20:00', '17:00', '20:00–17:00', '24:00–25:00', '10:60–11:00', ''])(
    '"%s": null',
    (hours) => {
      expect(parsePickupHours(hours)).toBeNull();
    },
  );
});

describe('formatPackages (Lithuanian plural)', () => {
  it.each([
    [1, '1 pakuotė'],
    [2, '2 pakuotės'],
    [9, '9 pakuotės'],
    [10, '10 pakuočių'],
    [11, '11 pakuočių'],
    [20, '20 pakuočių'],
    [21, '21 pakuotė'],
    [22, '22 pakuotės'],
    [101, '101 pakuotė'],
    [111, '111 pakuočių'],
  ])('%d -> %s', (n, text) => {
    expect(formatPackages(n)).toBe(text);
  });
});

describe('formatPhone (for display)', () => {
  it.each([
    ['+37061234567', '+370 612 34567'],
    ['+370 612 34567', '+370 612 34567'],
    ['861234567', '+370 612 34567'],
    ['8 612 34567', '+370 612 34567'],
    ['(8-612) 34567', '+370 612 34567'],
    ['61234567', '+370 612 34567'],
    ['+44 20 7946 0958', '+44 20 7946 0958'],
    ['', ''],
  ])('"%s" -> "%s"', (input, expected) => {
    expect(formatPhone(input)).toBe(expected);
  });
});
