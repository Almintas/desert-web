import request from 'supertest';
import type { TestContext } from './helpers';

/**
 * GET /shop-info `customerEmails`: true only with RESEND_API_KEY and CUSTOMER_EMAILS_ENABLED=true
 * (the same conditions under which EmailOutbox sends customer emails). Each case
 * with its own environment: ConfigModule reads process.env when AppModule is imported (see
 * notifications.disabled.spec.ts).
 */
async function contextWith(env: Record<string, string | undefined>): Promise<TestContext> {
  const saved = { ...process.env };
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  let ctx!: Promise<TestContext>;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- isolateModules works only with a synchronous require
    const helpers = require('./helpers') as typeof import('./helpers');
    ctx = helpers.createTestContext();
  });
  try {
    return await ctx;
  } finally {
    process.env = saved;
  }
}

const KEY = 're_test_not_a_real_key';

describe('GET /shop-info: customerEmails by environment', () => {
  it.each([
    ['key and enabled', { RESEND_API_KEY: KEY, CUSTOMER_EMAILS_ENABLED: 'true' }, true],
    ['key, but disabled', { RESEND_API_KEY: KEY, CUSTOMER_EMAILS_ENABLED: 'false' }, false],
    ['key, flag not set', { RESEND_API_KEY: KEY, CUSTOMER_EMAILS_ENABLED: undefined }, false],
    ['enabled, but no key', { RESEND_API_KEY: undefined, CUSTOMER_EMAILS_ENABLED: 'true' }, false],
    [
      'neither key nor flag',
      { RESEND_API_KEY: undefined, CUSTOMER_EMAILS_ENABLED: undefined },
      false,
    ],
  ])('%s: %s', async (_name, env, expected) => {
    const ctx = await contextWith({
      RESEND_FROM_EMAIL: 'Parduotuvė <uzsakymai@desertai.example>',
      ...env,
    });
    try {
      const res = await request(ctx.app.getHttpServer()).get('/shop-info');
      expect(res.status).toBe(200);
      expect(res.body.customerEmails).toBe(expected);
    } finally {
      await ctx.app.close();
    }
  });
});
