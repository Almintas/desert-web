import { SHOP_NAME, TURNSTILE_SITEVERIFY_URL, TURNSTILE_TEST_KEYS } from '@desert-web/shared';
import { validateEnv } from '../src/config/env';

const SECRET = 'a'.repeat(32);
const TURNSTILE = { TURNSTILE_SECRET_KEY: 'cloudflare-turnstile-paslaptis' };
const base = { MONGODB_URI: 'mongodb://localhost:27017/desert-web' };
const CLOUDINARY = {
  CLOUDINARY_CLOUD_NAME: 'desert-cloud',
  CLOUDINARY_API_KEY: '123456789012345',
  CLOUDINARY_API_SECRET: 'cloudinary-paslaptis',
};

describe('validateEnv: INTERNAL_API_SECRET', () => {
  it.each(['development', 'test', undefined])('NODE_ENV=%s: optional', (nodeEnv) => {
    const env = validateEnv({ ...base, NODE_ENV: nodeEnv });
    expect(env.INTERNAL_API_SECRET).toBeUndefined();
  });

  it('in production without the secret: a clear error', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /INTERNAL_API_SECRET: INTERNAL_API_SECRET is required in production/,
    );
  });

  it('in production an empty or whitespace-only value counts as not set', () => {
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', INTERNAL_API_SECRET: '   ' }),
    ).toThrow(/is required in production/);
  });

  it('in production with the secret: starts', () => {
    const env = validateEnv({
      ...base,
      ...CLOUDINARY,
      ...TURNSTILE,
      NODE_ENV: 'production',
      INTERNAL_API_SECRET: SECRET,
    });
    expect(env.INTERNAL_API_SECRET).toBe(SECRET);
    expect(env.NODE_ENV).toBe('production');
  });

  it('a too short secret is rejected in all environments', () => {
    for (const NODE_ENV of ['development', 'production']) {
      expect(() => validateEnv({ ...base, NODE_ENV, INTERNAL_API_SECRET: 'trumpa' })).toThrow(
        /at least 32 characters/,
      );
    }
  });
});

describe('validateEnv: Cloudinary', () => {
  const production = {
    ...base,
    ...TURNSTILE,
    NODE_ENV: 'production',
    INTERNAL_API_SECRET: SECRET,
  };

  it.each(['development', 'test'])('NODE_ENV=%s: optional, folder by environment', (nodeEnv) => {
    const env = validateEnv({ ...base, NODE_ENV: nodeEnv });
    expect(env.CLOUDINARY_CLOUD_NAME).toBeUndefined();
    expect(env.CLOUDINARY_FOLDER).toBe(`desert-web/${nodeEnv}/products`);
  });

  it.each(Object.keys(CLOUDINARY))('in production without %s: does not start', (key) => {
    const raw: Record<string, unknown> = { ...production, ...CLOUDINARY, [key]: '' };
    expect(() => validateEnv(raw)).toThrow(new RegExp(`${key}: ${key} is required in production`));
  });

  it('in production without any Cloudinary variables: all three in the error', () => {
    expect(() => validateEnv(production)).toThrow(
      /CLOUDINARY_CLOUD_NAME[\s\S]*CLOUDINARY_API_KEY[\s\S]*CLOUDINARY_API_SECRET/,
    );
  });

  it('in production the default folder is desert-web/production/products; another one can be given', () => {
    expect(validateEnv({ ...production, ...CLOUDINARY }).CLOUDINARY_FOLDER).toBe(
      'desert-web/production/products',
    );
    expect(
      validateEnv({ ...production, ...CLOUDINARY, CLOUDINARY_FOLDER: 'parduotuve/nuotraukos' })
        .CLOUDINARY_FOLDER,
    ).toBe('parduotuve/nuotraukos');
  });

  it.each(['/pradzia', 'galas/', 'a//b', 'su tarpu', '../kitas'])(
    'invalid CLOUDINARY_FOLDER "%s": error',
    (folder) => {
      expect(() => validateEnv({ ...base, CLOUDINARY_FOLDER: folder })).toThrow(
        /CLOUDINARY_FOLDER/,
      );
    },
  );
});

describe('validateEnv: Turnstile', () => {
  const production = {
    ...base,
    ...CLOUDINARY,
    NODE_ENV: 'production',
    INTERNAL_API_SECRET: SECRET,
  };

  it.each(['development', 'test'])(
    'NODE_ENV=%s: without a key the Cloudflare test "always passes" key is used',
    (nodeEnv) => {
      const env = validateEnv({ ...base, NODE_ENV: nodeEnv });
      expect(env.TURNSTILE_SECRET_KEY).toBe(TURNSTILE_TEST_KEYS.secretPass);
      expect(env.TURNSTILE_VERIFY_URL).toBe(TURNSTILE_SITEVERIFY_URL);
    },
  );

  it.each([undefined, '', '   '])(
    'in production TURNSTILE_SECRET_KEY=%j: a clear error (the test key is not used)',
    (value) => {
      expect(() => validateEnv({ ...production, TURNSTILE_SECRET_KEY: value })).toThrow(
        /TURNSTILE_SECRET_KEY: TURNSTILE_SECRET_KEY is required in production/,
      );
    },
  );

  it('in production with a key: that key is used (the test default is not used)', () => {
    const env = validateEnv({ ...production, ...TURNSTILE });
    expect(env.TURNSTILE_SECRET_KEY).toBe(TURNSTILE.TURNSTILE_SECRET_KEY);
  });
});

describe('validateEnv: rate limits and client IP', () => {
  it('default order limits: 5 / 10 min, 20 / day, viewing 60 / min', () => {
    const env = validateEnv(base);
    expect([
      env.ORDER_RATE_LIMIT_SHORT,
      env.ORDER_RATE_WINDOW_SHORT_SECONDS,
      env.ORDER_RATE_LIMIT_DAILY,
      env.ORDER_RATE_WINDOW_DAILY_SECONDS,
      env.ORDER_ACCESS_RATE_LIMIT,
      env.ORDER_ACCESS_RATE_WINDOW_SECONDS,
    ]).toEqual([5, 600, 20, 86_400, 60, 60]);
  });

  it('limits can be changed via the environment; an invalid value is rejected', () => {
    expect(validateEnv({ ...base, ORDER_RATE_LIMIT_SHORT: '2' }).ORDER_RATE_LIMIT_SHORT).toBe(2);
    expect(() => validateEnv({ ...base, ORDER_RATE_LIMIT_SHORT: '0' })).toThrow(
      /ORDER_RATE_LIMIT_SHORT/,
    );
  });

  it('TRUST_X_REAL_IP: default only in production, can be set explicitly', () => {
    expect(validateEnv(base).TRUST_X_REAL_IP).toBe(false);
    expect(
      validateEnv({
        ...base,
        ...CLOUDINARY,
        ...TURNSTILE,
        NODE_ENV: 'production',
        INTERNAL_API_SECRET: SECRET,
      }).TRUST_X_REAL_IP,
    ).toBe(true);
    expect(validateEnv({ ...base, TRUST_X_REAL_IP: 'true' }).TRUST_X_REAL_IP).toBe(true);
    expect(() => validateEnv({ ...base, TRUST_X_REAL_IP: 'taip' })).toThrow(/TRUST_X_REAL_IP/);
  });
});

describe('validateEnv: all missing variables in one error', () => {
  it('without MONGODB_URI: a clear error', () => {
    expect(() => validateEnv({})).toThrow(/MONGODB_URI: MONGODB_URI is required/);
  });

  it('in production without anything: all required variables are listed at once', () => {
    let message = '';
    try {
      validateEnv({ NODE_ENV: 'production' });
    } catch (error) {
      message = (error as Error).message;
    }
    for (const key of [
      'MONGODB_URI',
      'INTERNAL_API_SECRET',
      'TURNSTILE_SECRET_KEY',
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ]) {
      expect(message).toContain(`${key}: ${key} is required`);
    }
  });
});

describe('validateEnv: MONGODB_DB_NAME', () => {
  it('optional; a given one is passed through, an invalid one is rejected', () => {
    expect(validateEnv(base).MONGODB_DB_NAME).toBeUndefined();
    expect(validateEnv({ ...base, MONGODB_DB_NAME: 'desert-web' }).MONGODB_DB_NAME).toBe(
      'desert-web',
    );
    expect(() => validateEnv({ ...base, MONGODB_DB_NAME: 'su tarpu' })).toThrow(/MONGODB_DB_NAME/);
  });
});

describe('validateEnv: emails (Resend)', () => {
  const production = {
    ...base,
    ...CLOUDINARY,
    ...TURNSTILE,
    NODE_ENV: 'production',
    INTERNAL_API_SECRET: SECRET,
  };
  const emails = {
    RESEND_API_KEY: 're_123',
    ORDER_NOTIFY_EMAIL: 'pardavejas@example.com',
    WEB_URL: 'https://desertai.lt',
    ADMIN_URL: 'https://admin.desertai.lt',
  };

  it('defaults: no key, resend.dev sender, customer emails disabled, local URLs', () => {
    const env = validateEnv(base);
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.RESEND_FROM_EMAIL).toBe(`${SHOP_NAME} <onboarding@resend.dev>`);
    expect(env.ORDER_NOTIFY_EMAIL).toBeUndefined();
    expect(env.CUSTOMER_EMAILS_ENABLED).toBe(false);
    expect(env.WEB_URL).toBe('http://localhost:3000');
    expect(env.ADMIN_URL).toBe('http://localhost:3001');
  });

  it('in production without any email variables: starts (emails are simply not sent)', () => {
    const env = validateEnv(production);
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.WEB_URL).toBeUndefined();
    expect(env.ADMIN_URL).toBeUndefined();
  });

  it('in production CUSTOMER_EMAILS_ENABLED=true with the resend.dev sender: does not start', () => {
    for (const from of [undefined, 'onboarding@resend.dev', 'Shop <Onboarding@Resend.dev>']) {
      expect(() =>
        validateEnv({
          ...production,
          ...emails,
          CUSTOMER_EMAILS_ENABLED: 'true',
          RESEND_FROM_EMAIL: from,
        }),
      ).toThrow(
        /CUSTOMER_EMAILS_ENABLED: CUSTOMER_EMAILS_ENABLED=true needs a verified sender domain/,
      );
    }
  });

  it('in production CUSTOMER_EMAILS_ENABLED=true with a verified domain: starts', () => {
    const env = validateEnv({
      ...production,
      ...emails,
      CUSTOMER_EMAILS_ENABLED: 'true',
      RESEND_FROM_EMAIL: `${SHOP_NAME} <uzsakymai@desertai.lt>`,
    });
    expect(env.CUSTOMER_EMAILS_ENABLED).toBe(true);
  });

  it('in development resend.dev with CUSTOMER_EMAILS_ENABLED=true is allowed', () => {
    expect(validateEnv({ ...base, CUSTOMER_EMAILS_ENABLED: 'true' }).CUSTOMER_EMAILS_ENABLED).toBe(
      true,
    );
  });

  it('in production ADMIN_URL is required when seller emails are enabled', () => {
    expect(() => validateEnv({ ...production, ...emails, ADMIN_URL: '' })).toThrow(
      /ADMIN_URL: ADMIN_URL is required in production when seller emails are enabled/,
    );
    // Without ORDER_NOTIFY_EMAIL there are no seller emails, so ADMIN_URL is not needed either.
    expect(() =>
      validateEnv({ ...production, ...emails, ADMIN_URL: '', ORDER_NOTIFY_EMAIL: '' }),
    ).not.toThrow();
  });

  it('in production WEB_URL is required when customer emails are enabled', () => {
    const raw = {
      ...production,
      ...emails,
      RESEND_FROM_EMAIL: 'uzsakymai@desertai.lt',
      WEB_URL: '',
    };
    expect(() => validateEnv({ ...raw, CUSTOMER_EMAILS_ENABLED: 'true' })).toThrow(
      /WEB_URL: WEB_URL is required in production when customer emails are enabled/,
    );
    expect(() => validateEnv(raw)).not.toThrow();
  });

  it('URLs: absolute, https only in production, a trailing "/" is trimmed', () => {
    expect(validateEnv({ ...base, WEB_URL: 'https://desertai.lt/' }).WEB_URL).toBe(
      'https://desertai.lt',
    );
    expect(() => validateEnv({ ...base, WEB_URL: 'desertai.lt' })).toThrow(/WEB_URL/);
    expect(() =>
      validateEnv({ ...production, ...emails, ADMIN_URL: 'http://admin.desertai.lt' }),
    ).toThrow(/ADMIN_URL: ADMIN_URL must be an https:\/\/ URL in production/);
  });

  it('in production http is allowed only for a local address (e2e in production mode)', () => {
    expect(
      validateEnv({ ...production, ...emails, WEB_URL: 'http://localhost:50957' }).WEB_URL,
    ).toBe('http://localhost:50957');
    expect(
      validateEnv({ ...production, ...emails, ADMIN_URL: 'http://127.0.0.1:3001' }).ADMIN_URL,
    ).toBe('http://127.0.0.1:3001');
    expect(() =>
      validateEnv({ ...production, ...emails, WEB_URL: 'http://localhost.desertai.lt' }),
    ).toThrow(/WEB_URL: WEB_URL must be an https:\/\/ URL in production/);
  });

  it('invalid addresses are rejected', () => {
    expect(() => validateEnv({ ...base, ORDER_NOTIFY_EMAIL: 'ne-adresas' })).toThrow(
      /ORDER_NOTIFY_EMAIL/,
    );
    expect(() => validateEnv({ ...base, RESEND_FROM_EMAIL: 'Shop <ne-adresas>' })).toThrow(
      /RESEND_FROM_EMAIL/,
    );
    expect(() => validateEnv({ ...base, CUSTOMER_EMAILS_ENABLED: 'taip' })).toThrow(
      /CUSTOMER_EMAILS_ENABLED/,
    );
  });
});
