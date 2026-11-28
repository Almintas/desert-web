import {
  defaultPickupDate,
  formatPickupDate,
  formatPickupDates,
  formatPickupDayShort,
  formatPickupLine,
  formatPickupSummary,
} from '@desert-web/shared';

const NBSP_D = ' d.';
const t = (s: string) => s.replace(/ d\./g, NBSP_D);

describe('atsiėmimo dienų tekstai', () => {
  it('viena diena su savaitės diena (galininkas)', () => {
    expect(formatPickupDate('2026-12-22')).toBe(t('gruodžio 22 d., antradienį'));
    expect(formatPickupDayShort('2026-12-22')).toBe(t('gruod. 22 d.'));
  });

  it('kelios dienos', () => {
    expect(formatPickupDates(['2026-12-23'])).toBe(t('gruodžio 23 d.'));
    expect(formatPickupDates(['2026-12-24', '2026-12-23'])).toBe(t('gruodžio 23 arba 24 d.'));
    expect(formatPickupDates(['2026-12-22', '2026-12-23', '2026-12-24'])).toBe(
      t('gruodžio 22–24 d.'),
    );
    expect(formatPickupDates(['2026-12-20', '2026-12-22', '2026-12-24'])).toBe(
      t('gruodžio 20, 22 arba 24 d.'),
    );
    expect(formatPickupDates(['2026-12-31', '2027-01-02'])).toBe(
      t('gruodžio 31 d. arba sausio 2 d.'),
    );
    expect(formatPickupDates(['2026-12-23', '2026-12-24'], true)).toBe(t('gruod. 23 arba 24 d.'));
    expect(formatPickupDates([])).toBe('');
  });

  it('atsiėmimo eilutė su diena ir be jos', () => {
    const pickup = { location: 'Kovo 11-osios g. 33, Kaunas', hours: '17:00–20:00' };
    expect(formatPickupLine('2026-12-23', pickup)).toBe(
      t('gruodžio 23 d. (trečiadienį), 17:00–20:00, Kovo 11-osios g. 33, Kaunas'),
    );
    expect(formatPickupLine(null, pickup)).toBe('Kovo 11-osios g. 33, Kaunas, 17:00–20:00');
    expect(formatPickupSummary(['2026-12-23', '2026-12-24'], pickup)).toBe(
      t('gruodžio 23 arba 24 d., 17:00–20:00, Kovo 11-osios g. 33, Kaunas'),
    );
    expect(formatPickupSummary(['2026-12-23'], pickup)).toBe(
      formatPickupLine('2026-12-23', pickup),
    );
    expect(formatPickupSummary([], pickup)).toBe('Kovo 11-osios g. 33, Kaunas, 17:00–20:00');
  });

  it('numatytoji atsiėmimo sąrašo diena: artimiausia nuo šiandien, kitaip paskutinė', () => {
    expect(defaultPickupDate(['2026-12-22', '2026-12-24'], '2026-12-23')).toBe('2026-12-24');
    expect(defaultPickupDate(['2026-12-22', '2026-12-24'], '2026-12-30')).toBe('2026-12-24');
    expect(defaultPickupDate([], '2026-12-30')).toBeNull();
  });
});
