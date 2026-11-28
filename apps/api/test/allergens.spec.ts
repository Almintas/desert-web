import {
  ALLERGEN_FORM_ORDER,
  ALLERGEN_LABELS,
  ALLERGEN_OFFICIAL_NAMES,
  ALLERGENS,
  allergenCodeFromText,
  allergenLabel,
  allergenListText,
  migrateAllergens,
  productInputSchema,
} from '@desert-web/shared';
import { EXTRA_PRODUCTS } from '../src/scripts/extra-products';

describe('ES 14 alergenų sąrašas', () => {
  it('14 kodų, kiekvienas su pavadinimu, oficialiu pavadinimu ir vieta formoje', () => {
    expect(ALLERGENS).toHaveLength(14);
    expect(Object.keys(ALLERGEN_LABELS).sort()).toEqual([...ALLERGENS].sort());
    expect(Object.keys(ALLERGEN_OFFICIAL_NAMES).sort()).toEqual([...ALLERGENS].sort());
    expect([...ALLERGEN_FORM_ORDER].sort()).toEqual([...ALLERGENS].sort());
    expect(ALLERGEN_FORM_ORDER.slice(0, 7)).toEqual([
      'gluten',
      'eggs',
      'milk',
      'nuts',
      'peanuts',
      'soy',
      'sesame',
    ]);
  });

  it('rodomas pavadinimas: kodas -> lietuviškai, senas tekstas kaip yra', () => {
    expect(allergenLabel('milk')).toBe('pienas');
    expect(allergenLabel('gluten')).toBe('glitimas (kviečiai)');
    expect(allergenLabel('Pieno produktai')).toBe('Pieno produktai');
    expect(allergenListText(['eggs', 'milk', 'nuts'])).toBe('kiaušiniai, pienas, riešutai');
  });

  it.each([
    ['Pieno produktai', 'milk'],
    ['pienas', 'milk'],
    ['Milk', 'milk'],
    ['laktozė', 'milk'],
    ['Riešutai', 'nuts'],
    ['migdolai', 'nuts'],
    ['nuts', 'nuts'],
    ['Žemės riešutai', 'peanuts'],
    ['Glitimas', 'gluten'],
    ['kviečiai', 'gluten'],
    ['gluten', 'gluten'],
    ['  Kiaušiniai. ', 'eggs'],
    ['eggs', 'eggs'],
    ['SEZAMAS', 'sesame'],
  ])('„%s“ -> %s', (text, code) => {
    expect(allergenCodeFromText(text)).toBe(code);
  });

  it('nežinomas tekstas: null', () => {
    expect(allergenCodeFromText('cinamonas')).toBeNull();
  });

  it('migrateAllergens: kodai kanonine tvarka, dublikatai pašalinti, nežinomi palikti', () => {
    expect(
      migrateAllergens(['Riešutai', 'pieno produktai', 'milk', 'cinamonas', 'Glitimas']),
    ).toEqual({
      result: ['gluten', 'milk', 'nuts', 'cinamonas'],
      mapped: [
        ['Riešutai', 'nuts'],
        ['pieno produktai', 'milk'],
        ['Glitimas', 'gluten'],
      ],
      unknown: ['cinamonas'],
      changed: true,
    });
    expect(migrateAllergens(['eggs', 'milk']).changed).toBe(false);
    expect(migrateAllergens([]).changed).toBe(false);
  });

  it('pavyzdiniai desertai tinka produkto schemai (alergenai kodais)', () => {
    for (const p of EXTRA_PRODUCTS) expect(() => productInputSchema.parse(p)).not.toThrow();
  });
});
