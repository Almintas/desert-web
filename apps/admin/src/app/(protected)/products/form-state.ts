import type { AdminProductDto } from '@desert-web/shared';

/** Server Action response for the form (on success a redirect happens, so it is not here). */
export interface ProductFormState {
  /** A general error at the top of the form. */
  error?: string;
  /**
   * Field errors by path, like the API `issues` (e.g. "name", "variants.0.priceCents").
   * The first message for each path.
   */
  fieldErrors?: Record<string, string>;
  /** The created product ID, when the browser still has to upload the selected images. */
  createdId?: string;
  /** VARIANT_IN_USE: the windows that use the variants being removed. */
  saleWindows?: { id: string; title: string }[];
}

/** Form field names (FormData keys). Variants: variants.<i>.id|name|price. */
export const FIELD = {
  name: 'name',
  category: 'category',
  description: 'description',
  allergens: 'allergens',
  specialOrderEnabled: 'specialOrder.enabled',
  specialOrderMinQuantity: 'specialOrder.minQuantity',
  isActive: 'isActive',
  /** "1" if images were selected on create (see saveProductAction). */
  withImages: 'withImages',
} as const;

export type ProductFormInitial = Pick<
  AdminProductDto,
  'name' | 'category' | 'description' | 'allergens' | 'variants' | 'specialOrder' | 'isActive'
>;
