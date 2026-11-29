/**
 * Creates the DB indexes from the Mongoose schemas. In production autoIndex is disabled, so
 * run it before the first start and after every schema change (e.g. the Railway
 * Pre-deploy Command). Does not drop existing indexes.
 *
 * Run: pnpm turbo run build --filter=@desert-web/api && pnpm --filter @desert-web/api db:indexes
 */
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppModule } from '../app.module';
import { createAllIndexes } from '../database/create-indexes';

async function main() {
  const logger = new Logger('db:indexes');
  // No Nest startup logs needed; after startup we enable the `log` level for our own messages.
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  app.useLogger(['log', 'error', 'warn']);
  try {
    const connection = app.get<Connection>(getConnectionToken());
    const report = await createAllIndexes(connection);
    for (const r of report) {
      logger.log(
        r.created.length > 0
          ? `${r.collection}: created ${r.created.join(', ')}`
          : `${r.collection}: all indexes already exist`,
      );
    }
    logger.log('Indexes synced');
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
