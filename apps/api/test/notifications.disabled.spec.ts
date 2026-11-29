import './env/emails';
import request from 'supertest';
import type { InMemoryEmailSender } from '../src/notifications/in-memory-email-sender';
import {
  clearDatabase,
  createProduct,
  createSaleWindow,
  orderBody,
  type TestContext,
} from './helpers';

/**
 * Each case with its own configuration: ConfigModule reads process.env when
 * AppModule is imported, so the environment is changed before jest.isolateModules.
 */
async function contextWith(
  env: Record<string, string | undefined>,
): Promise<{ ctx: TestContext; logSpy: jest.SpyInstance }> {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const [key, value] of Object.entries(env)) if (value === undefined) delete process.env[key];
  let ctx!: Promise<TestContext>;
  let logSpy!: jest.SpyInstance;
  jest.isolateModules(() => {
    // The isolated registry has its own copy of @nestjs/common: we spy on exactly that Logger.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- isolateModules works only with a synchronous require
    const { Logger } = require('@nestjs/common') as typeof import('@nestjs/common');
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- same as above
    const helpers = require('./helpers') as typeof import('./helpers');
    ctx = helpers.createTestContext();
  });
  try {
    return { ctx: await ctx, logSpy };
  } finally {
    process.env = saved;
  }
}

const notSentLogs = (spy: jest.SpyInstance) =>
  spy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('RESEND_API_KEY not set'));

async function placeOrder(ctx: TestContext): Promise<void> {
  const cake = await createProduct(ctx);
  const w = await createSaleWindow(ctx, {
    items: [{ productId: cake.productId, variantId: cake.variantIds[0]! }],
  });
  const res = await request(ctx.app.getHttpServer())
    .post('/orders')
    .send(orderBody(w._id, [{ variantId: cake.variantIds[0]!, quantity: 1 }]));
  expect(res.status).toBe(201);
}

async function sentAfter(ctx: TestContext, action: () => Promise<unknown>) {
  await action();
  await ctx.notifications.whenIdle();
  return (ctx.emails as InMemoryEmailSender).sent;
}

describe('Order emails: disabled by configuration', () => {
  afterEach(() => jest.restoreAllMocks());

  it('CUSTOMER_EMAILS_ENABLED=false: only the seller email', async () => {
    const { ctx } = await contextWith({ CUSTOMER_EMAILS_ENABLED: 'false' });
    try {
      await clearDatabase(ctx.connection);
      const sent = await sentAfter(ctx, () => placeOrder(ctx));
      expect(sent.map((m) => m.to)).toEqual(['pardavejas@desertai.example']);
    } finally {
      await ctx.app.close();
    }
  });

  it('without ORDER_NOTIFY_EMAIL: only the customer email', async () => {
    const { ctx } = await contextWith({ ORDER_NOTIFY_EMAIL: undefined });
    try {
      await clearDatabase(ctx.connection);
      const sent = await sentAfter(ctx, () => placeOrder(ctx));
      expect(sent).toHaveLength(1);
      expect(sent[0]!.idempotencyKey).toMatch(/^order-created\//);
    } finally {
      await ctx.app.close();
    }
  });

  it('without RESEND_API_KEY: nothing is sent (and nothing is logged in the test environment)', async () => {
    const { ctx, logSpy } = await contextWith({ RESEND_API_KEY: undefined });
    try {
      await clearDatabase(ctx.connection);
      const sent = await sentAfter(ctx, () => placeOrder(ctx));
      expect(sent).toHaveLength(0);
      expect(notSentLogs(logSpy)).toHaveLength(0);
    } finally {
      await ctx.app.close();
    }
  });

  it('without RESEND_API_KEY in development: the email is only written to the log', async () => {
    const { ctx, logSpy } = await contextWith({
      RESEND_API_KEY: undefined,
      NODE_ENV: 'development',
    });
    try {
      await clearDatabase(ctx.connection);
      const sent = await sentAfter(ctx, () => placeOrder(ctx));
      expect(sent).toHaveLength(0);
      const logged = notSentLogs(logSpy);
      expect(logged).toHaveLength(2);
      expect(logged.join('\n')).toMatch(
        /To: pardavejas@desertai\.example\nSubject: Naujas užsakymas/,
      );
    } finally {
      await ctx.app.close();
    }
  });
});
