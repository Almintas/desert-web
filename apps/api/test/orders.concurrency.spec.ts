import { getShopYear } from '@desert-web/shared';
import type { mongo } from 'mongoose';
import request from 'supertest';
import { CountersService } from '../src/counters/counters.service';
import {
  clearDatabase,
  createProduct,
  createSaleWindow,
  createTestContext,
  getQuantityAvailable,
  orderBody,
  type TestContext,
} from './helpers';

describe('Orders: concurrency', () => {
  let ctx: TestContext;

  const post = (body: object) => request(ctx.app.getHttpServer()).post('/orders').send(body);

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await clearDatabase(ctx.connection);
  });

  it('20 concurrent orders with stock 5: exactly 5 succeed, 15 INSUFFICIENT_STOCK', async () => {
    const p = await createProduct(ctx);
    const variantId = p.variantIds[0]!;
    const window = await createSaleWindow(ctx, {
      items: [{ productId: p.productId, variantId, quantity: 5 }],
    });

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => post(orderBody(window._id, [{ variantId, quantity: 1 }]))),
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s >= 500)).toEqual([]);
    const ok = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);
    expect(ok).toHaveLength(5);
    expect(rejected).toHaveLength(15);
    for (const r of rejected) expect(r.body.code).toBe('INSUFFICIENT_STOCK');

    expect(await getQuantityAvailable(ctx, window._id, variantId)).toBe(0);
    expect(await ctx.orderModel.countDocuments()).toBe(5);

    const year = getShopYear(new Date());
    const numbers = ok.map((r) => r.body.order.orderNumber as string).sort();
    expect(numbers).toEqual([1, 2, 3, 4, 5].map((n) => `DW-${year}-000${n}`));
  });

  it('the same customer, 5 concurrent orders: all accepted (no per-customer limit)', async () => {
    const p = await createProduct(ctx);
    const variantId = p.variantIds[0]!;
    const window = await createSaleWindow(ctx, {
      items: [{ productId: p.productId, variantId, quantity: 50 }],
    });
    const customer = { name: 'Petras', email: 'petras@example.com', phone: '+37065555555' };

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(orderBody(window._id, [{ variantId, quantity: 2 }], { customer })),
      ),
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const orders = await ctx.orderModel.find().lean().exec();
    const total = orders.flatMap((o) => o.items).reduce((sum, i) => sum + i.quantity, 0);
    expect(total).toBe(10);
    expect(await getQuantityAvailable(ctx, window._id, variantId)).toBe(40);
  });

  it("the year's first orders in different windows at the same time: the counter upsert does not return 500", async () => {
    // The race is non-deterministic, so we repeat several rounds, each starting from an empty
    // counters collection and with several windows, so the upserts really collide.
    const rounds = 10;
    const windowsPerRound = 5;
    const year = getShopYear(new Date());

    for (let round = 0; round < rounds; round++) {
      await clearDatabase(ctx.connection);
      const p = await createProduct(ctx);
      const variantId = p.variantIds[0]!;
      const windows = await Promise.all(
        Array.from({ length: windowsPerRound }, () =>
          createSaleWindow(ctx, { items: [{ productId: p.productId, variantId, quantity: 5 }] }),
        ),
      );
      expect(await ctx.counterModel.countDocuments()).toBe(0);

      const responses = await Promise.all(
        windows.map((w) => post(orderBody(w._id, [{ variantId, quantity: 1 }]))),
      );

      expect(responses.map((r) => r.status)).toEqual(Array(windowsPerRound).fill(201));
      const numbers = responses.map((r) => r.body.order.orderNumber as string).sort();
      expect(numbers).toEqual(
        Array.from({ length: windowsPerRound }, (_, i) => `DW-${year}-000${i + 1}`),
      );
    }
  });

  it('a counter upsert conflict in a transaction is a WriteConflict (retried), not E11000', async () => {
    // A deterministic worst-case sequence: A already has a snapshot, B creates the counter and
    // commits, then A does the upsert. If the server returned E11000 here (without the
    // TransientTransactionError label), withTransaction would not retry and the client would get 500.
    const counters = ctx.app.get(CountersService);
    const sessionA = await ctx.connection.startSession();
    try {
      sessionA.startTransaction();
      await ctx.orderModel.findOne().session(sessionA).exec(); // A's snapshot
      await ctx.connection.transaction((s) => counters.next('order-test', s));

      const error = (await counters.next('order-test', sessionA).then(
        () => null,
        (e: unknown) => e,
      )) as mongo.MongoServerError | null;
      expect(error).not.toBeNull();
      expect(error!.code).not.toBe(11000);
      expect(error!.hasErrorLabel('TransientTransactionError')).toBe(true);
    } finally {
      await sessionA.abortTransaction().catch(() => undefined);
      await sessionA.endSession();
    }

    // On retry (as withTransaction does) the next number is returned.
    await expect(ctx.connection.transaction((s) => counters.next('order-test', s))).resolves.toBe(
      2,
    );
  });
});
