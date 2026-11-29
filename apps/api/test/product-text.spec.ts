import { productTextWarnings } from '@desert-web/shared';

describe('productTextWarnings (admin form warnings)', () => {
  it('clean text: no warnings', () => {
    expect(productTextWarnings('Apelsininiai macarons')).toEqual([]);
    expect(productTextWarnings('12 vnt. dėžutė')).toEqual([]);
    expect(productTextWarnings('Visas (8 gabalėliai)')).toEqual([]);
    expect(productTextWarnings('1 kg')).toEqual([]);
  });

  it('a letter before a parenthesis', () => {
    expect(productTextWarnings('Macarons(Apelsininis)')).toEqual([
      'Prieš skliaustą trūksta tarpo: „Macarons (Apelsininis)“.',
    ]);
  });

  it('a number stuck to the unit', () => {
    expect(productTextWarnings('12vnt')).toEqual([
      'Tarp skaičiaus ir vieneto reikia tarpo: „12 vnt.“, ne „12vnt“.',
    ]);
    expect(productTextWarnings('dėžutė 500g')).toEqual([
      'Tarp skaičiaus ir vieneto reikia tarpo: „500 g“, ne „500g“.',
    ]);
  });

  it('double spaces', () => {
    expect(productTextWarnings('Medaus  tortas')).toEqual(['Yra dvigubų tarpų.']);
  });
});
