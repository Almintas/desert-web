import mongoose, { type Connection } from 'mongoose';
import { createAllIndexes } from '../src/database/create-indexes';
import { createTestContext, type TestContext } from './helpers';

/** Unique indexes that are definitely needed in production: [collection, field]. */
const REQUIRED_UNIQUE: [string, string][] = [
  ['orders', 'orderNumber'],
  ['orders', 'accessToken'],
  ['orders', 'clientRequestId'],
  ['specialOrders', 'requestNumber'],
  ['specialOrders', 'accessToken'],
  ['specialOrders', 'clientRequestId'],
  ['products', 'slug'],
  ['products', 'images.publicId'],
  ['admins', 'email'],
  ['adminSessions', 'tokenHash'],
];

describe('createAllIndexes (db:indexes)', () => {
  let ctx: TestContext;
  let fresh: Connection;

  beforeAll(async () => {
    ctx = await createTestContext();
    // A separate DB without autoIndex, as in production: the collections exist, the indexes do not.
    const uri = process.env.MONGODB_URI!.replace('/desert-web-test', '/desert-web-indexes');
    fresh = await mongoose.createConnection(uri, { autoIndex: false }).asPromise();
    await fresh.dropDatabase();
    for (const model of Object.values(ctx.connection.models)) {
      fresh.model(model.modelName, model.schema);
    }
    await Promise.all(Object.values(fresh.models).map((m) => m.init()));
  });

  afterAll(async () => {
    await fresh.dropDatabase();
    await fresh.close();
    await ctx?.app.close();
  });

  async function uniqueFields(collection: string): Promise<string[]> {
    const indexes = await fresh.db!.collection(collection).indexes();
    return indexes.filter((i) => i.unique).flatMap((i) => Object.keys(i.key));
  }

  it('creates the missing unique indexes and deletes nothing', async () => {
    for (const [collection, field] of REQUIRED_UNIQUE) {
      expect(await uniqueFields(collection)).not.toContain(field);
    }
    // A manual index that is not in the schemas: createIndexes must not delete it.
    await fresh.db!.collection('orders').createIndex({ totalCents: 1 }, { name: 'manual_idx' });

    const report = await createAllIndexes(fresh);

    for (const [collection, field] of REQUIRED_UNIQUE) {
      expect(await uniqueFields(collection)).toContain(field);
    }
    const ordersReport = report.find((r) => r.collection === 'orders');
    expect(ordersReport?.created).toEqual(
      expect.arrayContaining(['orderNumber_1', 'accessToken_1']),
    );
    const orderIndexNames = (await fresh.db!.collection('orders').indexes()).map((i) => i.name);
    expect(orderIndexNames).toContain('manual_idx');

    const ttl = (await fresh.db!.collection('adminSessions').indexes()).find(
      (i) => i.key.expiresAt === 1,
    );
    expect(ttl?.expireAfterSeconds).toBe(0);

    // All indexes defined in the schemas exist.
    for (const model of Object.values(fresh.models)) {
      const existing = await fresh.db!.collection(model.collection.collectionName).indexes();
      const existingKeys = existing.map((i) => JSON.stringify(i.key));
      for (const [fields] of model.schema.indexes()) {
        expect(existingKeys).toContain(JSON.stringify(fields));
      }
    }

    // A second run creates nothing new.
    const second = await createAllIndexes(fresh);
    expect(second.flatMap((r) => r.created)).toEqual([]);
  });
});
