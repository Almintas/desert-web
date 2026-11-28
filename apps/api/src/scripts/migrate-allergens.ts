/**
 * Seni laisvo teksto alergenai („Pieno produktai“, „milk“, „Riešutai“) -> ES 14 alergenų kodai
 * (ALLERGENS). Neatpažinti įrašai paliekami kaip yra (adminas juos pamatys produkto formoje).
 * Ne pre-deploy dalis: paleidžiama rankiniu būdu.
 *
 *   pnpm --filter @desert-web/api allergens:migrate            # dry run: tik ataskaita
 *   pnpm --filter @desert-web/api allergens:migrate --apply    # įrašo pakeitimus
 */
import { ALLERGEN_LABELS, migrateAllergens } from '@desert-web/shared';
import mongoose from 'mongoose';
import { Product, ProductSchema } from '../products/product.schema';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is missing');
  const apply = process.argv.includes('--apply');

  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB_NAME?.trim() || undefined });
  const ProductModel = mongoose.model(Product.name, ProductSchema);
  const products = await ProductModel.find({}, { slug: 1, name: 1, allergens: 1 })
    .sort({ name: 1 })
    .lean<Pick<Product, '_id' | 'slug' | 'name' | 'allergens'>[]>()
    .exec();

  let changed = 0;
  let unknownTotal = 0;
  for (const p of products) {
    const current = p.allergens ?? [];
    const m = migrateAllergens(current);
    unknownTotal += m.unknown.length;
    if (!m.changed && m.unknown.length === 0) {
      console.log(`ok       ${p.slug}: ${current.join(', ') || '(nėra)'}`);
      continue;
    }
    const parts = [
      ...m.mapped.map(([from, code]) => `„${from}“ → ${code} (${ALLERGEN_LABELS[code]})`),
      ...m.unknown.map((u) => `„${u}“ → NEATPAŽINTA, paliekama`),
    ];
    console.log(
      `${m.changed ? 'change' : 'unknown'}  ${p.slug}: ${parts.join('; ') || 'tvarka / dublikatai'}`,
    );
    console.log(`         [${current.join(', ')}] → [${m.result.join(', ')}]`);
    if (m.changed) {
      changed += 1;
      if (apply) await ProductModel.updateOne({ _id: p._id }, { $set: { allergens: m.result } });
    }
  }

  console.log(
    `\n${products.length} products, ${changed} ${apply ? 'updated' : 'would change'}, ` +
      `${unknownTotal} unknown values left as-is.` +
      (apply || changed === 0 ? '' : ' Run again with --apply to write.'),
  );
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
