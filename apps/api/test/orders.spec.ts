import { getShopYear } from '@desert-web/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import {
  clearDatabase,
  createProduct,
  createSaleWindow,
  createTestContext,
  getQuantityAvailable,
  orderBody,
  type TestContext,
} from './helpers';

describe('Orders (POST /orders, GET /orders/access/:token)', () => {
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

  describe('successful order', () => {
    it('creates the order, reserves the quantity, saves copies and numbers sequentially', async () => {
      const cake = await createProduct(ctx, {
        name: 'Medaus tortas',
        variants: [{ name: '1 kg', priceCents: 2500 }],
      });
      const cookies = await createProduct(ctx, {
        name: 'Sausainiai',
        variants: [{ name: '12 vnt.', priceCents: 900 }],
      });
      const window = await createSaleWindow(ctx, {
        items: [
          {
            productId: cake.productId,
            variantId: cake.variantIds[0]!,
            priceCents: 2200,
            quantity: 10,
          },
          {
            productId: cookies.productId,
            variantId: cookies.variantIds[0]!,
            priceCents: 750,
            quantity: 5,
          },
        ],
      });

      const res = await post(
        orderBody(window._id, [
          { variantId: cake.variantIds[0]!, quantity: 2 },
          { variantId: cookies.variantIds[0]!, quantity: 3 },
        ]),
      );

      expect(res.status).toBe(201);
      const year = getShopYear(new Date());
      const { order, accessToken } = res.body;
      expect(order.orderNumber).toBe(`DW-${year}-0001`);
      expect(order.status).toBe('pending');
      expect(order.saleWindowId).toBe(window._id.toString());
      expect(order.items).toEqual([
        {
          productId: cake.productId.toString(),
          variantId: cake.variantIds[0]!.toString(),
          productName: 'Medaus tortas',
          variantName: '1 kg',
          unitPriceCents: 2200, // window price, not the base price 2500
          quantity: 2,
          lineTotalCents: 4400,
          giftWrapQuantity: 0,
          giftWrapUnitPriceCents: 0,
          giftWrapTotalCents: 0,
        },
        {
          productId: cookies.productId.toString(),
          variantId: cookies.variantIds[0]!.toString(),
          productName: 'Sausainiai',
          variantName: '12 vnt.',
          unitPriceCents: 750,
          quantity: 3,
          lineTotalCents: 2250,
          giftWrapQuantity: 0,
          giftWrapUnitPriceCents: 0,
          giftWrapTotalCents: 0,
        },
      ]);
      expect(order.totalCents).toBe(6650);
      expect(order.itemsTotalCents).toBe(6650);
      expect(order.giftWrapTotalCents).toBe(0);
      expect(order.currency).toBe('EUR');
      expect(typeof accessToken).toBe('string');

      expect(await getQuantityAvailable(ctx, window._id, cake.variantIds[0]!)).toBe(8);
      expect(await getQuantityAvailable(ctx, window._id, cookies.variantIds[0]!)).toBe(2);

      // The copies are saved in the DB, even if the product is renamed later.
      await ctx.productModel.updateOne({ _id: cake.productId }, { name: 'Pervadintas' });
      const stored = await ctx.orderModel.findById(order.id).lean().exec();
      expect(stored?.items[0]?.productName).toBe('Medaus tortas');
      expect(stored?.items[0]?.variantName).toBe('1 kg');

      expect(order.payment).toEqual({ status: 'unpaid', method: 'on_pickup', paidAt: null });

      const view = await request(ctx.app.getHttpServer()).get(`/orders/access/${accessToken}`);
      expect(view.status).toBe(200);
      expect(view.body).toEqual({
        ...order,
        saleWindow: {
          id: window._id.toString(),
          title: 'Savaitgalio pardavimas',
        },
      });

      const second = await post(
        orderBody(window._id, [{ variantId: cake.variantIds[0]!, quantity: 1 }]),
      );
      expect(second.status).toBe(201);
      expect(second.body.order.orderNumber).toBe(`DW-${year}-0002`);
    });

    it('saves the address for delivery', async () => {
      const p = await createProduct(ctx);
      const window = await createSaleWindow(ctx, {
        items: [{ productId: p.productId, variantId: p.variantIds[0]! }],
      });
      const res = await post(
        orderBody(window._id, [{ variantId: p.variantIds[0]!, quantity: 1 }], {
          fulfillment: { method: 'delivery', address: 'Gedimino pr. 1, Vilnius' },
        }),
      );
      expect(res.status).toBe(201);
      expect(res.body.order.fulfillment).toEqual({
        method: 'delivery',
        address: 'Gedimino pr. 1, Vilnius',
        notes: null,
      });
    });
  });

  describe('validation', () => {
    it('an invalid body returns 400 with issues', async () => {
      const res = await post({
        saleWindowId: 'ne-id',
        customer: { name: 'A', email: 'blogas', phone: 'x' },
        items: [],
        fulfillment: { method: 'delivery' },
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Netinkami duomenys');
      expect(Array.isArray(res.body.issues)).toBe(true);
      expect(res.body.issues.length).toBeGreaterThan(0);
      const paths = res.body.issues.map((i: { path: string }) => i.path);
      expect(paths).toEqual(expect.arrayContaining(['saleWindowId', 'customer.email', 'items']));
    });
  });

  describe('sale window', () => {
    it('non-existent window: 404 SALE_WINDOW_NOT_FOUND', async () => {
      const p = await createProduct(ctx);
      const res = await post(
        orderBody(new Types.ObjectId(), [{ variantId: p.variantIds[0]!, quantity: 1 }]),
      );
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('SALE_WINDOW_NOT_FOUND');
      expect(typeof res.body.message).toBe('string');
    });

    it.each([
      ['draft', { status: 'draft' as const }],
      ['cancelled', { status: 'cancelled' as const }],
      ['not started yet', { opensInMinutes: 10, closesInMinutes: 60 }],
      ['already finished', { opensInMinutes: -60, closesInMinutes: -1 }],
    ])('window %s: 409 SALE_WINDOW_CLOSED', async (_label, options) => {
      const p = await createProduct(ctx);
      const window = await createSaleWindow(ctx, {
        items: [{ productId: p.productId, variantId: p.variantIds[0]!, quantity: 10 }],
        ...options,
      });
      const res = await post(orderBody(window._id, [{ variantId: p.variantIds[0]!, quantity: 1 }]));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SALE_WINDOW_CLOSED');
      expect(await getQuantityAvailable(ctx, window._id, p.variantIds[0]!)).toBe(10);
      expect(await ctx.orderModel.countDocuments()).toBe(0);
    });
  });

  describe('fulfillment method', () => {
    it('delivery not available: 400 FULFILLMENT_NOT_AVAILABLE', async () => {
      const p = await createProduct(ctx);
      const window = await createSaleWindow(ctx, {
        items: [{ productId: p.productId, variantId: p.variantIds[0]! }],
        deliveryAvailable: false,
      });
      const res = await post(
        orderBody(window._id, [{ variantId: p.variantIds[0]!, quantity: 1 }], {
          fulfillment: { method: 'delivery', address: 'Gedimino pr. 1, Vilnius' },
        }),
      );
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('FULFILLMENT_NOT_AVAILABLE');
    });

    it('pickup not available: 400 FULFILLMENT_NOT_AVAILABLE', async () => {
      const p = await createProduct(ctx);
      const window = await createSaleWindow(ctx, {
        items: [{ productId: p.productId, variantId: p.variantIds[0]! }],
        pickupAvailable: false,
      });
      const res = await post(
        orderBody(window._id, [{ variantId: p.variantIds[0]!, quantity: 1 }], {
          fulfillment: { method: 'pickup' },
        }),
      );
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('FULFILLMENT_NOT_AVAILABLE');
    });
  });

  describe('items and quantities', () => {
    it('item not in the window: 400 ITEM_NOT_IN_WINDOW', async () => {
      const inWindow = await createProduct(ctx);
      const other = await createProduct(ctx, { name: 'Kita' });
      const window = await createSaleWindow(ctx, {
        items: [{ productId: inWindow.productId, variantId: inWindow.variantIds[0]! }],
      });
      const res = await post(
        orderBody(window._id, [{ variantId: other.variantIds[0]!, quantity: 1 }]),
      );
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('ITEM_NOT_IN_WINDOW');
      expect(res.body.variantId).toBe(other.variantIds[0]!.toString());
    });

    describe('no per-customer limits (only the stock limits)', () => {
      async function setup(quantity = 10) {
        const p = await createProduct(ctx);
        const window = await createSaleWindow(ctx, {
          items: [{ productId: p.productId, variantId: p.variantIds[0]!, quantity }],
        });
        return { window, variantId: p.variantIds[0]! };
      }

      it('the whole stock can be bought in one order', async () => {
        const { window, variantId } = await setup(10);
        const res = await post(orderBody(window._id, [{ variantId, quantity: 10 }]));
        expect(res.status).toBe(201);
        expect(await getQuantityAvailable(ctx, window._id, variantId)).toBe(0);
      });

      it('the same customer can order several times', async () => {
        const { window, variantId } = await setup(10);
        const customer = { name: 'Ona', email: 'ona@example.com', phone: '+37061111111' };
        for (const quantity of [4, 4, 2]) {
          const res = await post(orderBody(window._id, [{ variantId, quantity }], { customer }));
          expect(res.status).toBe(201);
        }
        expect(await getQuantityAvailable(ctx, window._id, variantId)).toBe(0);
      });

      it('old window fields maxPerOrder / maxPerCustomer in the DB are ignored', async () => {
        const { window, variantId } = await setup(10);
        await ctx.saleWindowModel.collection.updateOne(
          { _id: window._id },
          { $set: { 'items.0.maxPerOrder': 1, 'items.0.maxPerCustomer': 1 } },
        );
        const customer = { name: 'Ona', email: 'ona@example.com', phone: '+37061111111' };
        const first = await post(orderBody(window._id, [{ variantId, quantity: 3 }], { customer }));
        expect(first.status).toBe(201);
        const second = await post(
          orderBody(window._id, [{ variantId, quantity: 3 }], { customer }),
        );
        expect(second.status).toBe(201);
      });

      it('an email with spaces is accepted, stored without spaces (and normalized)', async () => {
        const { window, variantId } = await setup();
        const first = await post(
          orderBody(window._id, [{ variantId, quantity: 2 }], {
            customer: { name: 'Ona', email: '  ona@example.com ', phone: '8 612 34567' },
          }),
        );
        expect(first.status).toBe(201);
        expect(first.body.order.customer.email).toBe('ona@example.com');
        const stored = await ctx.orderModel.findById(first.body.order.id).lean().exec();
        expect(stored?.customer.email).toBe('ona@example.com');
        expect(stored?.customer.emailNormalized).toBe('ona@example.com');
        expect(stored?.customer.phoneNormalized).toBe('+37061234567');
      });
    });
  });

  describe('stock', () => {
    it('not enough quantity: 409 INSUFFICIENT_STOCK with items', async () => {
      const p = await createProduct(ctx);
      const window = await createSaleWindow(ctx, {
        items: [{ productId: p.productId, variantId: p.variantIds[0]!, quantity: 2 }],
      });
      const res = await post(orderBody(window._id, [{ variantId: p.variantIds[0]!, quantity: 3 }]));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INSUFFICIENT_STOCK');
      expect(res.body.items).toEqual([
        { variantId: p.variantIds[0]!.toString(), requested: 3, available: 2 },
      ]);
    });

    it('atomicity: if one item is short, no quantity changes and no order is created', async () => {
      const a = await createProduct(ctx, { name: 'A' });
      const b = await createProduct(ctx, { name: 'B' });
      const window = await createSaleWindow(ctx, {
        items: [
          { productId: a.productId, variantId: a.variantIds[0]!, quantity: 10 },
          { productId: b.productId, variantId: b.variantIds[0]!, quantity: 1 },
        ],
      });
      const res = await post(
        orderBody(window._id, [
          { variantId: a.variantIds[0]!, quantity: 2 },
          { variantId: b.variantIds[0]!, quantity: 2 },
        ]),
      );
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INSUFFICIENT_STOCK');
      expect(res.body.items).toEqual([
        { variantId: b.variantIds[0]!.toString(), requested: 2, available: 1 },
      ]);
      expect(await getQuantityAvailable(ctx, window._id, a.variantIds[0]!)).toBe(10);
      expect(await getQuantityAvailable(ctx, window._id, b.variantIds[0]!)).toBe(1);
      expect(await ctx.orderModel.countDocuments()).toBe(0);
      expect(await ctx.counterModel.countDocuments()).toBe(0);
    });
  });

  describe('GET /orders/access/:accessToken', () => {
    it('malformed token: 404', async () => {
      const res = await request(ctx.app.getHttpServer()).get('/orders/access/ne-tokenas');
      expect(res.status).toBe(404);
    });

    it('unknown token: 404', async () => {
      const res = await request(ctx.app.getHttpServer()).get(`/orders/access/${'A'.repeat(32)}`);
      expect(res.status).toBe(404);
    });
  });
});
