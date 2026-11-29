import type { ProductInput } from '@desert-web/shared';

/**
 * Extra sample desserts (development only). Used by seed.ts and add-products.ts (adds them
 * to an existing DB without deleting anything; does not run in production without --allow-production).
 * Names and variants are written as in a real shop: "Medaus tortas", "1 kg",
 * "12 vnt. dėžutė"; allergens: EU 14 allergen codes (ALLERGENS).
 */
export const EXTRA_PRODUCTS: (Omit<ProductInput, 'slug' | 'isActive'> & { slug: string })[] = [
  {
    name: 'Medaus tortas',
    slug: 'medaus-tortas',
    description: 'Ploni medaus biskvito sluoksniai su grietinės kremu. Geriausias kitą dieną.',
    category: 'Tortai',
    allergens: ['gluten', 'eggs', 'milk'],
    variants: [
      { name: '1 kg', priceCents: 2800 },
      { name: '2 kg', priceCents: 5200 },
    ],
    specialOrder: { enabled: true, minQuantity: 3 },
  },
  {
    name: 'Šokoladinis pyragas su riešutais',
    slug: 'sokoladinis-pyragas-su-riesutais',
    description: 'Drėgnas juodojo šokolado pyragas su skrudintais graikiniais riešutais.',
    category: 'Pyragai',
    allergens: ['gluten', 'eggs', 'milk', 'nuts'],
    variants: [
      { name: '1 gabalėlis', priceCents: 350 },
      { name: '4 gabalėlių dėžutė', priceCents: 1300 },
    ],
    specialOrder: { enabled: true, minQuantity: 24 },
  },
  {
    name: 'Braškių sūrio pyragas',
    slug: 'braskiu-surio-pyragas',
    description: 'Kreminis sūrio pyragas ant trapaus sausainių pagrindo su braškių padažu.',
    category: 'Pyragai',
    allergens: ['gluten', 'eggs', 'milk'],
    variants: [
      { name: '1 gabalėlis', priceCents: 550 },
      { name: 'Visas (8 gabalėliai)', priceCents: 3600 },
    ],
    specialOrder: { enabled: false, minQuantity: 1 },
  },
  {
    name: 'Tiramisu indelyje',
    slug: 'tiramisu-indelyje',
    description: 'Savoiardi sausainiai, espresso kava ir maskarponės kremas su kakava.',
    category: 'Desertai indeliuose',
    allergens: ['gluten', 'eggs', 'milk'],
    variants: [{ name: '200 ml indelis', priceCents: 600 }],
    specialOrder: { enabled: true, minQuantity: 15 },
  },
  {
    name: 'Cinamoninės bandelės',
    slug: 'cinamonines-bandeles',
    description: 'Minkštos mielinės bandelės su cinamonu ir sūrio kremo glajumi.',
    category: 'Kepiniai',
    allergens: ['gluten', 'eggs', 'milk'],
    variants: [
      { name: '4 vnt. dėžutė', priceCents: 1000 },
      { name: '9 vnt. dėžutė', priceCents: 2000 },
    ],
    specialOrder: { enabled: true, minQuantity: 5 },
  },
];
