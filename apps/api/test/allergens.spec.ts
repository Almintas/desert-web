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

describe('EU 14 allergen list', () => {
  it('14 codes, each with a name, an official name and a place in the form', () => {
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

  it('display name: code -> Lithuanian, old text as is', () => {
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
  ])('"%s" -> %s', (text, code) => {
    expect(allergenCodeFromText(text)).toBe(code);
  });

  it('unknown text: null', () => {
    expect(allergenCodeFromText('cinamonas')).toBeNull();
  });

  it('migrateAllergens: codes in canonical order, duplicates removed, unknown ones kept', () => {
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

  it('sample desserts match the product schema (allergens as codes)', () => {
    for (const p of EXTRA_PRODUCTS) expect(() => productInputSchema.parse(p)).not.toThrow();
  });
});
