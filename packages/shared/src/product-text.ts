/**
 * Neblokuojantys įspėjimai admin formoje (pavadinimas, varianto užrašas, aprašymas): tipinės
 * rašybos klaidos, dėl kurių parduotuvė atrodo neprofesionaliai. Reikšmė nekeičiama.
 */

/** „vnt“ -> „vnt.“, „kg“ lieka „kg“. */
const UNIT_FORMS: Record<string, string> = {
  vnt: 'vnt.',
  gab: 'gab.',
  kg: 'kg',
  g: 'g',
  ml: 'ml',
  l: 'l',
  cm: 'cm',
};

const LETTER_BEFORE_PAREN = /(\p{L})\(/u;
const NUMBER_GLUED_TO_UNIT = /(\d+)(vnt|gab|kg|ml|cm|g|l)(\.?)(?!\p{L})/iu;
const DOUBLE_SPACE = / {2,}/;

export function productTextWarnings(value: string): string[] {
  const warnings: string[] = [];
  const paren = LETTER_BEFORE_PAREN.exec(value);
  if (paren) {
    const fixed = value.replace(/(\p{L})\(/gu, '$1 (');
    warnings.push(`Prieš skliaustą trūksta tarpo: „${fixed.trim()}“.`);
  }
  const unit = NUMBER_GLUED_TO_UNIT.exec(value);
  if (unit) {
    const form = UNIT_FORMS[unit[2]!.toLowerCase()] ?? unit[2]!;
    warnings.push(`Tarp skaičiaus ir vieneto reikia tarpo: „${unit[1]} ${form}“, ne „${unit[0]}“.`);
  }
  if (DOUBLE_SPACE.test(value)) warnings.push('Yra dvigubų tarpų.');
  return warnings;
}
