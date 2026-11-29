/**
 * The 14 major allergens per Annex II of Regulation (EU) No 1169/2011. Stored and passed
 * through the API as stable codes; customers see Lithuanian names (allergenLabel).
 */
export const ALLERGENS = [
  'gluten',
  'crustaceans',
  'eggs',
  'fish',
  'peanuts',
  'soy',
  'milk',
  'nuts',
  'celery',
  'mustard',
  'sesame',
  'sulphites',
  'lupin',
  'molluscs',
] as const;
export type AllergenCode = (typeof ALLERGENS)[number];

/** Short names customers understand (lowercase, shown in a comma-separated list). */
export const ALLERGEN_LABELS: Record<AllergenCode, string> = {
  gluten: 'glitimas (kviečiai)',
  crustaceans: 'vėžiagyviai',
  eggs: 'kiaušiniai',
  fish: 'žuvis',
  peanuts: 'žemės riešutai',
  soy: 'soja',
  milk: 'pienas',
  nuts: 'riešutai',
  celery: 'salierai',
  mustard: 'garstyčios',
  sesame: 'sezamas',
  sulphites: 'sulfitai',
  lupin: 'lubinai',
  molluscs: 'moliuskai',
};

/** Full official names (for the tooltip and the admin form). */
export const ALLERGEN_OFFICIAL_NAMES: Record<AllergenCode, string> = {
  gluten:
    'Javai, kuriuose yra glitimo (kviečiai, rugiai, miežiai, avižos, spelta, kamutas ar jų hibridinės veislės) ir jų produktai',
  crustaceans: 'Vėžiagyviai ir jų produktai',
  eggs: 'Kiaušiniai ir jų produktai',
  fish: 'Žuvys ir jų produktai',
  peanuts: 'Žemės riešutai ir jų produktai',
  soy: 'Sojos pupelės ir jų produktai',
  milk: 'Pienas ir jo produktai (įskaitant laktozę)',
  nuts: 'Riešutai (migdolai, lazdyno riešutai, graikiniai riešutai, anakardžiai, pekano riešutai, Brazilijos riešutai, pistacijos, makadamijos riešutai) ir jų produktai',
  celery: 'Salierai ir jų produktai',
  mustard: 'Garstyčios ir jų produktai',
  sesame: 'Sezamo sėklos ir jų produktai',
  sulphites: 'Sieros dioksidas ir sulfitai (daugiau kaip 10 mg/kg arba 10 mg/l)',
  lupin: 'Lubinai ir jų produktai',
  molluscs: 'Moliuskai ir jų produktai',
};

/** Admin form order: the most common in a bakery first. */
export const ALLERGEN_FORM_ORDER: readonly AllergenCode[] = [
  'gluten',
  'eggs',
  'milk',
  'nuts',
  'peanuts',
  'soy',
  'sesame',
  'sulphites',
  'celery',
  'mustard',
  'lupin',
  'fish',
  'crustaceans',
  'molluscs',
];

/** How many of the first ALLERGEN_FORM_ORDER entries are "most common" (shown separately in the admin form). */
export const COMMON_ALLERGEN_COUNT = 7;

export function isAllergenCode(value: string): value is AllergenCode {
  return (ALLERGENS as readonly string[]).includes(value);
}

/** Code -> name; old free text (not a code) is shown as is. */
export function allergenLabel(value: string): string {
  return isAllergenCode(value) ? ALLERGEN_LABELS[value] : value;
}

/** Official name for the tooltip; none for old text. */
export function allergenOfficialName(value: string): string | undefined {
  return isAllergenCode(value) ? ALLERGEN_OFFICIAL_NAMES[value] : undefined;
}

/** "kiaušiniai, pienas, riešutai": the list shown to customers. */
export function allergenListText(values: readonly string[]): string {
  return values.map(allergenLabel).join(', ');
}

/** Codes in canonical (ALLERGENS) order, without duplicates. */
export function sortAllergenCodes(codes: readonly AllergenCode[]): AllergenCode[] {
  return ALLERGENS.filter((code) => codes.includes(code));
}

/** Lowercase, no diacritics or punctuation at the edges, single spaces ("Pieno  produktai." -> "pieno produktai"). */
export function normalizeAllergenText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Synonyms (already normalized, see normalizeAllergenText): old Lithuanian and English
 * free-text entries -> code. The whole text must match ("žemės riešutai" ≠ "riešutai").
 */
const SYNONYMS: Record<AllergenCode, readonly string[]> = {
  gluten: [
    'glitimas',
    'glitimo',
    'gliutenas',
    'kvieciai',
    'kvietiniai miltai',
    'kvietiniai',
    'miltai',
    'javai',
    'rugiai',
    'miezia',
    'mieziai',
    'avizos',
    'spelta',
    'gluten',
    'wheat',
    'wheat flour',
  ],
  crustaceans: ['veziagyviai', 'krevetes', 'crustaceans', 'shrimp', 'shellfish'],
  eggs: ['kiausiniai', 'kiausinis', 'kiausiniu', 'kiausiniu produktai', 'eggs', 'egg'],
  fish: ['zuvis', 'zuvys', 'zuvu', 'fish'],
  peanuts: ['zemes riesutai', 'zemes riesutu', 'arachis', 'peanuts', 'peanut'],
  soy: ['soja', 'sojos', 'sojos pupeles', 'soy', 'soya', 'soybeans'],
  milk: [
    'pienas',
    'pieno',
    'pieno produktai',
    'pieno produktu',
    'laktoze',
    'grietinele',
    'grietine',
    'sviestas',
    'suris',
    'varske',
    'milk',
    'dairy',
    'lactose',
    'butter',
    'cream',
  ],
  nuts: [
    'riesutai',
    'riesutu',
    'migdolai',
    'migdolu',
    'lazdyno riesutai',
    'graikiniai riesutai',
    'pistacijos',
    'pistaciju',
    'anakardziai',
    'pekano riesutai',
    'nuts',
    'tree nuts',
    'almonds',
    'almond',
    'hazelnuts',
    'walnuts',
    'pistachios',
    'pistachio',
  ],
  celery: ['salierai', 'salieras', 'celery'],
  mustard: ['garstycios', 'garstyciu', 'mustard'],
  sesame: ['sezamas', 'sezamo', 'sezamo seklos', 'sesame'],
  sulphites: ['sulfitai', 'sieros dioksidas', 'sulphites', 'sulfites'],
  lupin: ['lubinai', 'lupin', 'lupine'],
  molluscs: ['moliuskai', 'molluscs', 'mollusks'],
};

const CODE_BY_SYNONYM = new Map<string, AllergenCode>(
  ALLERGENS.flatMap((code) => [code, ...SYNONYMS[code]].map((s) => [s, code] as const)),
);

/** Old free text ("Pieno produktai", "milk") -> code; unknown: null. */
export function allergenCodeFromText(value: string): AllergenCode | null {
  return CODE_BY_SYNONYM.get(normalizeAllergenText(value)) ?? null;
}

export interface AllergenMigration {
  /** New value: codes in canonical order, followed by unknown old entries (unchanged). */
  result: string[];
  /** What was converted to a code: [old text, code]. */
  mapped: [string, AllergenCode][];
  /** Unrecognized old entries (kept as is). */
  unknown: string[];
  changed: boolean;
}

/** One product's allergens -> codes (allergens:migrate and the admin form). */
export function migrateAllergens(values: readonly string[]): AllergenMigration {
  const codes: AllergenCode[] = [];
  const mapped: [string, AllergenCode][] = [];
  const unknown: string[] = [];
  for (const value of values) {
    if (isAllergenCode(value)) {
      codes.push(value);
      continue;
    }
    const code = allergenCodeFromText(value);
    if (code) {
      codes.push(code);
      mapped.push([value, code]);
    } else if (!unknown.includes(value)) {
      unknown.push(value);
    }
  }
  const result = [...sortAllergenCodes(codes), ...unknown];
  const changed = result.length !== values.length || result.some((v, i) => v !== values[i]);
  return { result, mapped, unknown, changed };
}
