/**
 * Adds EXTRA_PRODUCTS (see extra-products.ts) to an existing DB. Deletes and changes
 * nothing: products whose slug already exists are skipped, so it is safe to run several times.
 * Development only: does not run with NODE_ENV=production unless --allow-production is given
 * (and never as a pre-deploy command).
 *
 * Run: pnpm turbo run build --filter=@desert-web/api && pnpm --filter @desert-web/api products:add
 */
import { productInputSchema } from '@desert-web/shared';
import mongoose from 'mongoose';
import { Product, ProductSchema } from '../products/product.schema';
import { EXTRA_PRODUCTS } from './extra-products';
import { assertNotProduction } from './production-guard';

async function main() {
  assertNotProduction('products:add');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is missing');

  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB_NAME?.trim() || undefined });
  const ProductModel = mongoose.model(Product.name, ProductSchema);

  const products = EXTRA_PRODUCTS.map((p) => productInputSchema.parse(p));
  const existing = new Set(
    (
      await ProductModel.find({ slug: { $in: products.map((p) => p.slug) } }, { slug: 1 }).lean()
    ).map((p) => p.slug),
  );

  const toCreate = products.filter((p) => !existing.has(p.slug!));
  for (const p of products) {
    console.log(`${existing.has(p.slug!) ? 'skip (exists)' : 'add'}: ${p.slug}`);
  }
  if (toCreate.length > 0) await ProductModel.create(toCreate);

  console.log(`Done: ${toCreate.length} added, ${products.length - toCreate.length} skipped.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
