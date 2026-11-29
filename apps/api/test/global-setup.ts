import { MongoMemoryReplSet } from 'mongodb-memory-server';

/** The version is pinned so that tests run the same mongod everywhere (another one can be set via MONGOMS_VERSION). */
export const MONGOD_VERSION = '8.2.6';

declare global {
  var __MONGO_REPLSET__: MongoMemoryReplSet | undefined;
}

export default async function globalSetup(): Promise<void> {
  const replSet = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION ?? MONGOD_VERSION },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  globalThis.__MONGO_REPLSET__ = replSet;
  // Test workers inherit process.env, so AppModule's ConfigModule sees this value.
  process.env.MONGODB_URI = replSet.getUri('desert-web-test');
  process.env.NODE_ENV = 'test';
  process.env.INTERNAL_API_SECRET = 'testams-skirta-vidine-paslaptis-0123456789';
  // Tests send many orders from one IP: rate limits are disabled (high limits), and their
  // tests (rate-limit.spec.ts) set their own values.
  process.env.ORDER_RATE_LIMIT_SHORT = '100000';
  process.env.ORDER_RATE_LIMIT_DAILY = '100000';
  process.env.ORDER_ACCESS_RATE_LIMIT = '100000';
  // Cloudflare test "always passes" secret (siteverify is replaced in tests, see helpers.ts).
  process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA';
}
