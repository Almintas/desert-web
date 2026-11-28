/**
 * 14 pagrindinių alergenų pagal Reglamento (ES) Nr. 1169/2011 II priedą. Saugomi ir per API
 * perduodami kaip stabilūs kodai; pirkėjams rodomi lietuviški pavadinimai (allergenLabel).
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

/** Trumpi, pirkėjui suprantami pavadinimai (mažąja raide, rodomi sąraše per kablelį). */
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

/** Pilni oficialūs pavadinimai (patarimui ir admin formai). */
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

/** Admin formos tvarka: kepykloje dažniausi pirmi. */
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

/** Kiek pirmųjų ALLERGEN_FORM_ORDER yra „dažniausi“ (admin formoje rodomi atskirai). */
export const COMMON_ALLERGEN_COUNT = 7;

export function isAllergenCode(value: string): value is AllergenCode {
  return (ALLERGENS as readonly string[]).includes(value);
}

/** Kodas -> pavadinimas; senas laisvas tekstas (ne kodas) rodomas toks, koks yra. */
export function allergenLabel(value: string): string {
  return isAllergenCode(value) ? ALLERGEN_LABELS[value] : value;
}

/** Oficialus pavadinimas patarimui; senam tekstui nėra. */
export function allergenOfficialName(value: string): string | undefined {
  return isAllergenCode(value) ? ALLERGEN_OFFICIAL_NAMES[value] : undefined;
}

/** „kiaušiniai, pienas, riešutai“: pirkėjui rodomas sąrašas. */
export function allergenListText(values: readonly string[]): string {
  return values.map(allergenLabel).join(', ');
}

/** Kodai kanonine (ALLERGENS) tvarka, be pasikartojimų. */
export function sortAllergenCodes(codes: readonly AllergenCode[]): AllergenCode[] {
  return ALLERGENS.filter((code) => codes.includes(code));
}

/** Mažosios raidės, be diakritikų ir skyrybos kraštuose, vienas tarpas („Pieno  produktai.“ -> „pieno produktai“). */
export function normalizeAllergenText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Sinonimai (jau normalizuoti, žr. normalizeAllergenText): lietuviški ir angliški seni
 * laisvo teksto įrašai -> kodas. Visas tekstas turi sutapti („žemės riešutai“ ≠ „riešutai“).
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

/** Senas laisvas tekstas („Pieno produktai“, „milk“) -> kodas; nežinomas: null. */
export function allergenCodeFromText(value: string): AllergenCode | null {
  return CODE_BY_SYNONYM.get(normalizeAllergenText(value)) ?? null;
}

export interface AllergenMigration {
  /** Nauja reikšmė: kodai kanonine tvarka, po jų nežinomi seni įrašai (nepakeisti). */
  result: string[];
  /** Kas paversta kodu: [senas tekstas, kodas]. */
  mapped: [string, AllergenCode][];
  /** Neatpažinti seni įrašai (paliekami kaip yra). */
  unknown: string[];
  changed: boolean;
}

/** Vieno produkto alergenai -> kodai (allergens:migrate ir admin forma). */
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
