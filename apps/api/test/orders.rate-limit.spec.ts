import './env/rate-limits';
import { setTimeout as sleep } from 'node:timers/promises';
import request from 'supertest';
import {
  clearDatabase,
  createProduct,
  createSaleWindow,
  createTestContext,
  orderBody,
  type TestContext,
} from './helpers';

/**
 * Limits from env/rate-limits.ts: POST /orders 3 per 2 s and 5 per day, GET /orders/access 4 per
 * minute (in production 5 / 10 min, 20 / day and 60 / min, see env.spec.ts).
 */
describe('Order rate limiting by IP', () => {
  let ctx: TestContext;
  let ipSeq = 0;
  let ip: string;
  const SECRET = process.env.INTERNAL_API_SECRET!;

  const http = () => request(ctx.app.getHttpServer());
  const postOrder = (body: object, from = ip) =>
    http().post('/orders').set('X-Forwarded-For', from).send(body);
  const access = (token: string, from = ip) =>
    http().get(`/orders/access/${token}`).set('X-Forwarded-For', from);

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await clearDatabase(ctx.connection);
    ipSeq += 1;
    ip = `10.20.0.${ipSeq}`;
  });

  async function validBody() {
    const p = await createProduct(ctx);
    const variantId = p.variantIds[0]!;
    const window = await createSaleWindow(ctx, {
      items: [{ productId: p.productId, variantId, quantity: 100 }],
    });
    return () => orderBody(window._id, [{ variantId, quantity: 1 }]);
  }

  function expectTooMany(res: request.Response, maxSeconds: number) {
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'Per daug bandymų. Pabandykite po kelių minučių.',
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(maxSeconds);
    return retryAfter;
  }

  describe('POST /orders', () => {
    it('every attempt counts (failed ones too): the fourth in the window gets 429 with Retry-After', async () => {
      const body = await validBody();
      expect((await postOrder(body())).status).toBe(201);
      expect((await postOrder({ netinkamas: true })).status).toBe(400);
      expect((await postOrder({ ...body(), turnstileToken: undefined })).status).toBe(403);

      const blocked = await postOrder(body());
      expectTooMany(blocked, 2);
      expect(await ctx.orderModel.countDocuments()).toBe(1);

      // Another IP is not blocked.
      expect((await postOrder(body(), '10.21.0.1')).status).toBe(201);
    });

    it('short window passed: allowed again until the daily limit (5) is reached, then 429 for long', async () => {
      const body = await validBody();
      for (let i = 0; i < 3; i++) expect((await postOrder(body())).status).toBe(201);
      expectTooMany(await postOrder(body()), 2);

      await sleep(2_100);
      // The short window has reset. Daily counter at 3: a request rejected by the short limiter (429)
      // never reaches the daily limiter, so 2 more are allowed, and the third exceeds the daily limit.
      const statuses = [];
      for (let i = 0; i < 3; i++) statuses.push((await postOrder(body())).status);
      expect(statuses).toEqual([201, 201, 429]);

      await sleep(2_100);
      const daily = await postOrder(body());
      const retryAfter = expectTooMany(daily, 86_400);
      expect(retryAfter).toBeGreaterThan(60);
    });

    it('via the web server (secret + X-Client-IP) rate-limited by the customer IP, not the server', async () => {
      const body = await validBody();
      const viaWeb = (clientIp: string) =>
        postOrder(body(), '10.30.0.1')
          .set('X-Internal-Secret', SECRET)
          .set('X-Client-IP', clientIp);
      for (let i = 0; i < 3; i++) expect((await viaWeb('203.0.113.10')).status).toBe(201);
      expectTooMany(await viaWeb('203.0.113.10'), 2);
      expect((await viaWeb('203.0.113.11')).status).toBe(201);
    });
  });

  describe('GET /orders/access/:token', () => {
    it('fifth attempt within a minute: 429 with Retry-After (404s count too)', async () => {
      const token = 'A'.repeat(32);
      for (let i = 0; i < 4; i++) expect((await access(token)).status).toBe(404);
      expectTooMany(await access(token), 60);
      expect((await access(token, '10.22.0.1')).status).toBe(404);
    });

    it('order creation and viewing limits are separate', async () => {
      const body = await validBody();
      const created = await postOrder(body());
      expect(created.status).toBe(201);
      for (let i = 0; i < 4; i++) {
        expect((await access(created.body.accessToken)).status).toBe(200);
      }
      expectTooMany(await access(created.body.accessToken), 60);
      expect((await postOrder(body())).status).toBe(201);
    });
  });
});
