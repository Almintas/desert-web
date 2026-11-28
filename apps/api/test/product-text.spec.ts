import { productTextWarnings } from '@desert-web/shared';

describe('productTextWarnings (admin formos įspėjimai)', () => {
  it('tvarkingas tekstas: be įspėjimų', () => {
    expect(productTextWarnings('Apelsininiai macarons')).toEqual([]);
    expect(productTextWarnings('12 vnt. dėžutė')).toEqual([]);
    expect(productTextWarnings('Visas (8 gabalėliai)')).toEqual([]);
    expect(productTextWarnings('1 kg')).toEqual([]);
  });

  it('raidė prieš skliaustą', () => {
    expect(productTextWarnings('Macarons(Apelsininis)')).toEqual([
      'Prieš skliaustą trūksta tarpo: „Macarons (Apelsininis)“.',
    ]);
  });

  it('skaičius prilipęs prie vieneto', () => {
    expect(productTextWarnings('12vnt')).toEqual([
      'Tarp skaičiaus ir vieneto reikia tarpo: „12 vnt.“, ne „12vnt“.',
    ]);
    expect(productTextWarnings('dėžutė 500g')).toEqual([
      'Tarp skaičiaus ir vieneto reikia tarpo: „500 g“, ne „500g“.',
    ]);
  });

  it('dvigubi tarpai', () => {
    expect(productTextWarnings('Medaus  tortas')).toEqual(['Yra dvigubų tarpų.']);
  });
});
