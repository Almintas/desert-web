import request from 'supertest';
import type { TestContext } from './helpers';

/**
 * GET /shop-info `customerEmails`: true tik su RESEND_API_KEY ir CUSTOMER_EMAILS_ENABLED=true
 * (tos pačios sąlygos, pagal kurias EmailOutbox siunčia laiškus pirkėjams). Kiekvienas atvejis
 * su savo aplinka: ConfigModule process.env skaito importuojant AppModule (žr.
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
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- isolateModules veikia tik su sinchronišku require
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

describe('GET /shop-info: customerEmails pagal aplinką', () => {
  it.each([
    ['raktas ir įjungta', { RESEND_API_KEY: KEY, CUSTOMER_EMAILS_ENABLED: 'true' }, true],
    ['raktas, bet išjungta', { RESEND_API_KEY: KEY, CUSTOMER_EMAILS_ENABLED: 'false' }, false],
    [
      'raktas, flag nenustatytas',
      { RESEND_API_KEY: KEY, CUSTOMER_EMAILS_ENABLED: undefined },
      false,
    ],
    [
      'įjungta, bet be rakto',
      { RESEND_API_KEY: undefined, CUSTOMER_EMAILS_ENABLED: 'true' },
      false,
    ],
    [
      'nei rakto, nei flag',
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
