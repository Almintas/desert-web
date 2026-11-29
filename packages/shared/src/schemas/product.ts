import { z } from 'zod';
import { ALLERGENS, sortAllergenCodes } from '../allergens';
import { SLUG_PATTERN } from '../slug';
import { objectIdSchema } from './common';
import type { AdminProductImageDto, PublicProductImageDto } from './product-image';

const priceCentsSchema = z
  .number({ error: 'Įvesk kainą' })
  .int('Kaina turi būti nurodyta centais')
  .nonnegative('Kaina negali būti neigiama');

export const productVariantInputSchema = z.object({
  name: z.string().trim().min(1, 'Įvesk kiekį arba svorį').max(100, 'Per ilgas tekstas'),
  priceCents: priceCentsSchema,
});

export const productInputSchema = z.object({
  name: z.string().trim().min(1, 'Įvesk pavadinimą').max(120, 'Per ilgas pavadinimas'),
  /**
   * Public product address (/products/<slug>). Optional: when creating without it the API builds
   * a unique one from the name, and when updating without it the existing one is kept.
   */
  slug: z
    .string()
    .trim()
    .min(1, 'Įvesk adresą')
    .max(120, 'Per ilgas adresas')
    .regex(SLUG_PATTERN, 'Tik mažosios raidės, skaičiai ir brūkšneliai')
    .optional(),
  description: z.string().trim().max(5000, 'Per ilgas aprašymas').default(''),
  category: z.string().trim().min(1, 'Įvesk kategoriją').max(60, 'Per ilga kategorija'),
  /**
   * EU 14 allergen codes (ALLERGENS), stored in canonical order. Old free-text entries stay in
   * the DB until allergens:migrate or the admin replaces them (the form shows them).
   */
  allergens: z
    .array(z.enum(ALLERGENS, { error: 'Pasirink alergeną iš sąrašo' }))
    .max(ALLERGENS.length, 'Per daug alergenų')
    .default([])
    .refine((a) => new Set(a).size === a.length, 'Alergenas kartojasi')
    .transform(sortAllergenCodes),
  variants: z.array(productVariantInputSchema).min(1, 'Reikia bent vieno varianto'),
  specialOrder: z
    .object({
      enabled: z.boolean(),
      minQuantity: z
        .number({ error: 'Įvesk skaičių' })
        .int('Turi būti sveikasis skaičius')
        .positive('Turi būti bent 1'),
    })
    .default({ enabled: false, minQuantity: 1 }),
  isActive: z.boolean().default(true),
});
export type ProductInput = z.infer<typeof productInputSchema>;

/**
 * Admin variant: `id` is the ID of an existing variant (updated in place, the ID is kept);
 * without `id` a new variant is created.
 */
export const adminProductVariantInputSchema = productVariantInputSchema.extend({
  id: objectIdSchema.optional(),
});
export type AdminProductVariantInput = z.infer<typeof adminProductVariantInputSchema>;

/**
 * POST / PUT /admin/products. No `images`: images are managed by separate routes
 * (Cloudinary, see product-image.ts), so PUT does not touch existing images.
 */
export const adminProductInputSchema = productInputSchema
  .extend({
    variants: z
      .array(adminProductVariantInputSchema)
      .min(1, 'Reikia bent vieno varianto')
      .max(50, 'Per daug variantų'),
  })
  .superRefine((p, ctx) => {
    const seen = new Set<string>();
    p.variants.forEach((v, i) => {
      if (!v.id) return;
      if (seen.has(v.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['variants', i, 'id'],
          message: 'Tas pats variantas kartojasi',
        });
      }
      seen.add(v.id);
    });
  });
export type AdminProductInput = z.infer<typeof adminProductInputSchema>;

/** API response: IDs as strings, dates as ISO strings. */
export interface ProductVariantDto {
  id: string;
  name: string;
  priceCents: number;
}

export interface ProductDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  /** Main image first. */
  images: PublicProductImageDto[];
  /** Allergen codes (ALLERGENS); old products may also have free-text entries. */
  allergens: string[];
  variants: ProductVariantDto[];
  specialOrder: { enabled: boolean; minQuantity: number };
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** /admin/products response: images with IDs (main one first). */
export interface AdminProductDto extends Omit<ProductDto, 'images'> {
  images: AdminProductImageDto[];
}

/** Error codes returned by /admin/products (the `code` field in the error response). */
export const PRODUCT_ERROR_CODES = [
  'PRODUCT_NOT_FOUND',
  /** 409: the slug is already used by another product. */
  'SLUG_TAKEN',
  /** 400: the variant `id` does not belong to this product. */
  'VARIANT_NOT_FOUND',
  /** 409: the variant being removed is used in a draft or not yet finished window. */
  'VARIANT_IN_USE',
] as const;
export type ProductErrorCode = (typeof PRODUCT_ERROR_CODES)[number];

/** Extra fields of the 409 VARIANT_IN_USE response. */
export interface VariantInUseErrorBody {
  code: 'VARIANT_IN_USE';
  message: string;
  variantIds: string[];
  saleWindows: { id: string; title: string }[];
}
