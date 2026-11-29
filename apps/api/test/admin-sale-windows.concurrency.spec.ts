import {
  type AdminProductInput,
  type AdminSaleWindowDto,
  adminSaleWindowInputSchema,
} from '@desert-web/shared';
import type { mongo } from 'mongoose';
import request from 'supertest';
import { AdminProductsService } from '../src/admin-products/admin-products.service';
import { AdminSaleWindowsService } from '../src/admin-sale-windows/admin-sale-windows.service';
import {
  bodyFrom,
  clearDatabase,
  createProduct,
  createTestContext,
  item,
  loginAdmin,
  orderBody,
  type ProductFixture,
  type TestContext,
  windowBody,
} from './helpers';

describe('Admin sale windows: concurrency', () => {
  let ctx: TestContext;
  let token: string;
  let product: ProductFixture;

  const http = () => request(ctx.app.getHttpServer());
  const auth = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);

  async function createWindow(body: object): Promise<AdminSaleWindowDto> {
    const res = await auth(http().post('/admin/sale-windows').send(body));
    expect(res.status).toBe(201);
    return res.body as AdminSaleWindowDto;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await clearDatabase(ctx.connection);
    token = await loginAdmin(ctx);
    product = await createProduct(ctx, {
      variants: [
        { name: '1 kg', priceCents: 2500 },
        { name: '2 kg', priceCents: 4800 },
      ],
    });
  });

  /**
   * Stock 10, 10 concurrent orders of 1 each and at the same time an admin PUT with a new quantityTotal.
   * After everything: quantityAvailable === quantityTotal - ordered quantity, never < 0, no 500s.
   */
  async function raceOrdersWithQuantityChange(newTotal: number) {
    const created = await createWindow(windowBody([item(product, 0, { quantityTotal: 10 })]));
    const opened = await auth(http().post(`/admin/sale-windows/${created.id}/open-now`));
    expect(opened.status).toBe(200);
    const w = opened.body as AdminSaleWindowDto;
    const variantId = product.variantIds[0]!;

    const body = bodyFrom(w);
    body.items[0]!.quantityTotal = newTotal;
    const orders = Array.from({ length: 10 }, () =>
      http()
        .post('/orders')
        .send(orderBody(w.id, [{ variantId, quantity: 1 }])),
    );
    const put = auth(http().put(`/admin/sale-windows/${w.id}`).send(body));
    // The PUT starts between the orders so that it really collides with their transactions.
    const all = await Promise.all([...orders.slice(0, 5), put, ...orders.slice(5)]);
    const putRes = all[5]!;
    const orderRes = [...all.slice(0, 5), ...all.slice(6)];

    expect([putRes, ...orderRes].filter((r) => r.status >= 500)).toEqual([]);
    for (const r of orderRes) {
      if (r.status !== 201) expect([r.status, r.body.code]).toEqual([409, 'INSUFFICIENT_STOCK']);
    }

    const stored = await ctx.saleWindowModel.findById(w.id).lean().exec();
    const storedItem = stored!.items[0]!;
    const orderedQty = (
      await ctx.orderModel
        .find({ status: { $ne: 'cancelled' } })
        .lean()
        .exec()
    )
      .flatMap((o) => o.items)
      .reduce((sum, i) => sum + i.quantity, 0);
    expect(orderedQty).toBe(orderRes.filter((r) => r.status === 201).length);
    expect(storedItem.quantityAvailable).toBe(storedItem.quantityTotal - orderedQty);
    expect(storedItem.quantityAvailable).toBeGreaterThanOrEqual(0);
    return { putRes, orderRes, storedItem, orderedQty };
  }

  it('PUT quantityTotal 10 -> 15 racing with 10 orders: all succeed, 5 remain', async () => {
    for (let round = 0; round < 3; round++) {
      if (round > 0) {
        await clearDatabase(ctx.connection);
        token = await loginAdmin(ctx);
        product = await createProduct(ctx);
      }
      const { putRes, orderRes, storedItem } = await raceOrdersWithQuantityChange(15);
      expect(putRes.status).toBe(200);
      expect(orderRes.every((r) => r.status === 201)).toBe(true);
      expect(storedItem).toMatchObject({ quantityTotal: 15, quantityAvailable: 5 });
    }
  });

  it('PUT quantityTotal 10 -> 5 (close to the sold amount) racing: either applied or 409', async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < 5; round++) {
      if (round > 0) {
        await clearDatabase(ctx.connection);
        token = await loginAdmin(ctx);
        product = await createProduct(ctx);
      }
      const { putRes, storedItem, orderedQty } = await raceOrdersWithQuantityChange(5);
      if (putRes.status === 200) {
        // The change was applied when <= 5 were sold: the remaining orders got INSUFFICIENT_STOCK.
        expect(storedItem.quantityTotal).toBe(5);
        expect(orderedQty).toBeLessThanOrEqual(5);
        outcomes.add('applied');
      } else {
        expect([putRes.status, putRes.body.code]).toEqual([409, 'QUANTITY_BELOW_SOLD']);
        expect(putRes.body.sold).toBeGreaterThan(5);
        expect(storedItem.quantityTotal).toBe(10);
        outcomes.add('rejected');
      }
    }
    expect(outcomes.size).toBeGreaterThan(0);
  });

  it('window cancellation racing with orders: never a cancelled window with orders', async () => {
    for (let round = 0; round < 5; round++) {
      await ctx.saleWindowModel.deleteMany({});
      await ctx.orderModel.deleteMany({});
      const created = await createWindow(windowBody([item(product, 0, { quantityTotal: 50 })]));
      await auth(http().post(`/admin/sale-windows/${created.id}/open-now`)).expect(200);
      const variantId = product.variantIds[0]!;

      const orders = Array.from({ length: 4 }, () =>
        http()
          .post('/orders')
          .send(orderBody(created.id, [{ variantId, quantity: 1 }])),
      );
      const cancel = auth(http().post(`/admin/sale-windows/${created.id}/cancel`));
      const all = await Promise.all([...orders.slice(0, 2), cancel, ...orders.slice(2)]);
      const cancelRes = all[2]!;
      expect(all.filter((r) => r.status >= 500)).toEqual([]);

      const window = await ctx.saleWindowModel.findById(created.id).lean().exec();
      const activeOrders = await ctx.orderModel.countDocuments({ status: { $ne: 'cancelled' } });
      if (cancelRes.status === 200) {
        expect(window!.status).toBe('cancelled');
        expect(activeOrders).toBe(0);
      } else {
        expect([cancelRes.status, cancelRes.body.code]).toEqual([409, 'WINDOW_HAS_ORDERS']);
        expect(window!.status).toBe('published');
        expect(activeOrders).toBeGreaterThan(0);
      }
    }
  });

  describe('race with product editing (write skew)', () => {
    const removeSecondVariant = async (): Promise<AdminProductInput> => {
      const p = await ctx.productModel.findById(product.productId).lean().exec();
      return {
        name: p!.name,
        slug: p!.slug,
        description: p!.description,
        category: p!.category,
        allergens: p!.allergens as AdminProductInput['allergens'],
        specialOrder: p!.specialOrder,
        isActive: p!.isActive,
        variants: [p!.variants[0]!].map((v) => ({
          id: v._id.toString(),
          name: v.name,
          priceCents: v.priceCents,
        })),
      };
    };
    const windowWithSecondVariant = () =>
      adminSaleWindowInputSchema.parse(windowBody([item(product, 1)]));

    async function expectWriteConflict(promise: Promise<unknown>): Promise<void> {
      const error = (await promise.then(
        () => null,
        (e: unknown) => e,
      )) as mongo.MongoServerError | null;
      expect(error).not.toBeNull();
      expect(error!.hasErrorLabel('TransientTransactionError')).toBe(true);
    }

    it('window started earlier, product PUT commits in the middle: the window gets a WriteConflict, on retry VARIANT_NOT_FOUND', async () => {
      const windows = ctx.app.get(AdminSaleWindowsService);
      const products = ctx.app.get(AdminProductsService);
      const input = await removeSecondVariant();

      const sessionA = await ctx.connection.startSession();
      try {
        sessionA.startTransaction();
        await ctx.saleWindowModel.findOne().session(sessionA).exec(); // A's snapshot

        // Meanwhile another admin removes the 2 kg variant: it does not see the windows yet, so it is allowed.
        await products.update(product.productId.toString(), input);

        // In A's snapshot the variant still exists, so validation passes. Without linkProducts ($inc
        // on the product) A would successfully commit a window with an already removed variant.
        await expectWriteConflict(windows.createInSession(windowWithSecondVariant(), sessionA));
      } finally {
        await sessionA.abortTransaction().catch(() => undefined);
        await sessionA.endSession();
      }

      // On retry (like withTransaction) the variant has already been removed.
      const retry = await auth(
        http()
          .post('/admin/sale-windows')
          .send(windowBody([item(product, 1)])),
      );
      expect(retry.status).toBe(400);
      expect(retry.body.code).toBe('VARIANT_NOT_FOUND');
      expect(await ctx.saleWindowModel.countDocuments()).toBe(0);
    });

    it('product PUT started earlier, the window commits in the middle: the PUT gets a WriteConflict, on retry VARIANT_IN_USE', async () => {
      const windows = ctx.app.get(AdminSaleWindowsService);
      const products = ctx.app.get(AdminProductsService);
      const input = await removeSecondVariant();

      const sessionB = await ctx.connection.startSession();
      try {
        sessionB.startTransaction();
        await ctx.productModel.findOne().session(sessionB).exec(); // B's snapshot

        // Meanwhile another admin creates a window with the 2 kg variant and commits.
        const created = await windows.create(windowWithSecondVariant());
        expect(created.status).toBe('draft');

        // In B's snapshot the window does not exist yet, so the VARIANT_IN_USE check passes. The conflict
        // is caused only by the window transaction having changed this product (saleWindowLinkVersion).
        await expectWriteConflict(
          products.updateInSession(product.productId.toString(), input, sessionB),
        );
      } finally {
        await sessionB.abortTransaction().catch(() => undefined);
        await sessionB.endSession();
      }

      const retry = await auth(
        http().put(`/admin/products/${product.productId.toString()}`).send(input),
      );
      expect(retry.status).toBe(409);
      expect(retry.body.code).toBe('VARIANT_IN_USE');
      const stored = await ctx.productModel.findById(product.productId).lean().exec();
      expect(stored!.variants).toHaveLength(2);
      expect(stored!.saleWindowLinkVersion).toBe(1);
    });
  });
});
