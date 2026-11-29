import { WEB_REVALIDATE_PATH } from '@desert-web/shared';
import request from 'supertest';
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
import { fetchWebRevalidate } from '../src/web-revalidation/web-revalidation.client';

describe('Web talpyklos revalidacija po admin pakeitimų', () => {
  let ctx: TestContext;
  let token: string;
  let cake: ProductFixture;

  const http = () => request(ctx.app.getHttpServer());
  const auth = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);
  const tagsCalled = () => ctx.webRevalidate.calls.map((c) => c.tags);

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await clearDatabase(ctx.connection);
    token = await loginAdmin(ctx);
    cake = await createProduct(ctx);
    ctx.webRevalidate.calls.length = 0;
    ctx.webRevalidate.impl = async () => {};
  });

  it('lango sukūrimas, redagavimas ir atidarymas: sale-windows su WEB_URL ir paslaptimi', async () => {
    const created = await auth(
      http()
        .post('/admin/sale-windows')
        .send(windowBody([item(cake)])),
    );
    expect(created.status).toBe(201);
    const updated = await auth(
      http()
        .put(`/admin/sale-windows/${created.body.id}`)
        .send(bodyFrom(created.body, { title: 'Naujas pavadinimas' })),
    );
    expect(updated.status).toBe(200);
    expect(
      (await auth(http().post(`/admin/sale-windows/${created.body.id}/open-now`))).status,
    ).toBe(200);

    expect(tagsCalled()).toEqual([['sale-windows'], ['sale-windows'], ['sale-windows']]);
    expect(ctx.webRevalidate.calls[0]).toMatchObject({
      webUrl: 'http://localhost:3000',
      secret: process.env.INTERNAL_API_SECRET,
    });
  });

  it('skaitymas (GET) ir nepavykęs pakeitimas talpyklos nevalo', async () => {
    expect((await auth(http().get('/admin/sale-windows'))).status).toBe(200);
    expect((await auth(http().get('/admin/products'))).status).toBe(200);
    const invalid = await auth(http().post('/admin/sale-windows').send({ title: '' }));
    expect(invalid.status).toBe(400);
    expect(ctx.webRevalidate.calls).toHaveLength(0);
  });

  it('produktai: sale-windows ir special-order-config', async () => {
    const res = await auth(
      http()
        .post('/admin/products')
        .send({
          name: 'Aguonų pyragas',
          category: 'pyragai',
          variants: [{ name: '1 kg', priceCents: 1800 }],
        }),
    );
    expect(res.status).toBe(201);
    expect(tagsCalled()).toEqual([['sale-windows', 'special-order-config']]);
  });

  it('nustatymai: shop-info ir special-order-config', async () => {
    const res = await auth(
      http()
        .put('/admin/settings')
        .send({ pickup: { location: 'Kovo 11-osios g. 33, Kaunas', hours: '17:00–20:00' } }),
    );
    expect(res.status).toBe(200);
    expect(tagsCalled()).toEqual([['shop-info', 'special-order-config']]);
  });

  it('užsakymo atšaukimas grąžina kiekius: sale-windows; būsenos keitimas talpyklos nevalo', async () => {
    const created = await auth(
      http()
        .post('/admin/sale-windows')
        .send(windowBody([item(cake)])),
    );
    await auth(http().post(`/admin/sale-windows/${created.body.id}/open-now`));
    const order = await http()
      .post('/orders')
      .send(orderBody(created.body.id, [{ variantId: cake.variantIds[0]!, quantity: 1 }]));
    expect(order.status).toBe(201);
    ctx.webRevalidate.calls.length = 0;

    const orderId = (await ctx.orderModel.findOne().lean())!._id.toString();
    const confirmed = await auth(
      http().post(`/admin/orders/${orderId}/status`).send({ status: 'confirmed' }),
    );
    expect(confirmed.status).toBe(200);
    expect(ctx.webRevalidate.calls).toHaveLength(0);

    const cancelled = await auth(
      http().post(`/admin/orders/${orderId}/cancel`).send({ reason: 'Pirkėjas persigalvojo' }),
    );
    expect(cancelled.status).toBe(200);
    expect(tagsCalled()).toEqual([['sale-windows']]);
  });

  it('web nepasiekiamas: admin pakeitimas vis tiek pavyksta', async () => {
    ctx.webRevalidate.impl = async () => {
      throw new Error('connect ECONNREFUSED');
    };
    const res = await auth(
      http()
        .post('/admin/sale-windows')
        .send(windowBody([item(cake)])),
    );
    expect(res.status).toBe(201);
    expect(ctx.webRevalidate.calls).toHaveLength(1);
  });
});

describe('fetchWebRevalidate', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('POST su žymėmis ir X-Internal-Secret; ne 2xx: klaida', async () => {
    const calls: [string, RequestInit][] = [];
    global.fetch = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(null, { status: calls.length === 1 ? 200 : 401 });
    }) as typeof fetch;

    const req = {
      webUrl: 'https://desertai.example',
      secret: 's'.repeat(32),
      tags: ['shop-info' as const],
    };
    await expect(fetchWebRevalidate(req)).resolves.toBeUndefined();
    expect(calls[0]![0]).toBe(`https://desertai.example${WEB_REVALIDATE_PATH}`);
    expect(calls[0]![1]).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': 's'.repeat(32) },
      body: JSON.stringify({ tags: ['shop-info'] }),
    });
    await expect(fetchWebRevalidate(req)).rejects.toThrow('HTTP 401');
  });
});
