/**
 * Deletes Cloudinary images that no product (active or archived) uses:
 * interrupted uploads, closed forms. Only the products folder is touched (CLOUDINARY_FOLDER,
 * default desert-web/<NODE_ENV>/products). Files newer than --older-than-hours (default 24)
 * are left alone: they may be uploading right now.
 *
 * Default: dry run (list only). Deletes only with --apply.
 *
 *   pnpm turbo run build --filter=@desert-web/api
 *   pnpm --filter @desert-web/api images:cleanup
 *   pnpm --filter @desert-web/api images:cleanup --apply
 *   pnpm --filter @desert-web/api images:cleanup --older-than-hours=72 --apply
 */
import 'reflect-metadata';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AppModule } from '../app.module';
import { CloudinaryService } from '../product-images/cloudinary.service';
import {
  CleanupSafetyError,
  folderPrefix,
  mongoImageReferences,
  parseOlderThanHours,
  runImageCleanup,
} from '../product-images/image-cleanup';
import { Product } from '../products/product.schema';

async function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      'older-than-hours': { type: 'string' },
    },
  });
  const olderThanHours = parseOlderThanHours(values['older-than-hours']);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const cloudinary = app.get(CloudinaryService);
    // The same settings as the API (env.ts + CloudinaryService); without them the IMAGES_NOT_CONFIGURED error.
    const { folder } = cloudinary.require();
    folderPrefix(folder);
    const productModel = app.get<Model<Product>>(getModelToken(Product.name));

    const report = await runImageCleanup(cloudinary, mongoImageReferences(productModel), {
      folder,
      olderThanHours,
      apply: values.apply,
    });
    if (report.failed.length > 0) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  // Expected errors (safety checks, bad arguments) without a stack trace.
  const badArgs =
    error instanceof Error &&
    String((error as { code?: unknown }).code).startsWith('ERR_PARSE_ARGS');
  const expected = error instanceof CleanupSafetyError || badArgs;
  console.error(expected ? `Error: ${(error as Error).message}` : error);
  process.exit(1);
});
