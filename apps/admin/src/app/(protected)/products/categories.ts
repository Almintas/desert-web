import type { AdminProductDto } from '@desert-web/shared';

/** Unique categories of existing products (suggestions in the form), in Lithuanian alphabetical order. */
export function categoriesOf(products: AdminProductDto[]): string[] {
  return [...new Set(products.map((p) => p.category))].sort((a, b) => a.localeCompare(b, 'lt'));
}
