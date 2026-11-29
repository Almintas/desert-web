import { SHOP_NAME, TURNSTILE_SITEVERIFY_URL, TURNSTILE_TEST_KEYS } from '@desert-web/shared';
import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const booleanString = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v === 'true' || v === '1'));

/** Default sender: the shop name and the Resend test address. */
export const DEFAULT_FROM_EMAIL = `${SHOP_NAME} <onboarding@resend.dev>`;

const SIMPLE_EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** "Vincento Macarons <info@desertai.lt>" or "info@desertai.lt" -> "info@desertai.lt"; otherwise null. */
export function emailAddressOf(from: string): string | null {
  const match = /^[^<>]*<([^<>]+)>$/.exec(from.trim());
  const address = (match ? match[1]! : from).trim();
  return SIMPLE_EMAIL.test(address) ? address : null;
}

/** Resend test sender: delivers emails only to the Resend account owner's address. */
export const isResendTestSender = (from: string): boolean =>
  (emailAddressOf(from) ?? '').toLowerCase().endsWith('@resend.dev');

/**
 * http://localhost or 127.0.0.1: only a local run in production mode (e2e); a real
 * deployment never has such an address, so the https requirement does not apply to it.
 */
function isLoopbackUrl(value: string): boolean {
  const { protocol, hostname } = new URL(value);
  return protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

const absoluteUrl = (name: string) =>
  optionalString
    .refine((v) => {
      if (v === undefined) return true;
      try {
        const url = new URL(v);
        return url.protocol === 'https:' || url.protocol === 'http:';
      } catch {
        return false;
      }
    }, `${name} must be an absolute http(s) URL, e.g. https://desertai.lt`)
    .transform((v) => v?.replace(/\/+$/, ''));

const CLOUDINARY_FOLDER_PATTERN = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;
const CLOUDINARY_REQUIRED = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
] as const;

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /** Required everywhere; checked in superRefine so that missing variables are listed together. */
    MONGODB_URI: optionalString,
    /**
     * Optional: the DB name, if it must differ from the one in MONGODB_URI (e.g. when
     * another project's cluster URI is used). Mongoose `dbName` takes precedence over the URI path.
     */
    MONGODB_DB_NAME: optionalString.refine(
      (v) => v === undefined || /^[A-Za-z0-9_-]{1,63}$/.test(v),
      'MONGODB_DB_NAME: only letters, digits, _ and - (up to 63 characters)',
    ),
    CORS_ORIGIN: z
      .string()
      .default('http://localhost:3000,http://localhost:3001')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),
    /** Admin session length in days. */
    ADMIN_SESSION_TTL_DAYS: z.coerce.number().positive().default(7),
    /** How many failed / any login attempts are allowed from one IP per window. */
    ADMIN_LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(5),
    ADMIN_LOGIN_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
    /**
     * Order rate limits per IP (see common/rate-limits.ts). The defaults are meant for
     * production; changed only in tests and e2e.
     */
    ORDER_RATE_LIMIT_SHORT: positiveInt(5),
    ORDER_RATE_WINDOW_SHORT_SECONDS: positiveInt(10 * 60),
    ORDER_RATE_LIMIT_DAILY: positiveInt(20),
    ORDER_RATE_WINDOW_DAILY_SECONDS: positiveInt(24 * 60 * 60),
    ORDER_ACCESS_RATE_LIMIT: positiveInt(60),
    ORDER_ACCESS_RATE_WINDOW_SECONDS: positiveInt(60),
    /**
     * Whether to take the client IP from X-Real-IP (without a trusted X-Client-IP). Railway's public edge
     * sets this header itself (https://docs.railway.com/networking/public-networking/specs-and-limits),
     * while the X-Forwarded-For chain may contain several Railway hops. Default: true in production.
     */
    TRUST_X_REAL_IP: booleanString,
    /**
     * Cloudflare Turnstile secret. Required in production (see superRefine below): without it
     * orders would have no bot protection at all. In development and tests without it the
     * Cloudflare test "always passes" key is used.
     */
    TURNSTILE_SECRET_KEY: optionalString,
    /** Only for tests / e2e (a local Cloudflare stand-in). Default: Cloudflare siteverify. */
    TURNSTILE_VERIFY_URL: z.url().default(TURNSTILE_SITEVERIFY_URL),
    /**
     * Secret shared with the admin Next.js server: with it the admin app passes the real browser IP
     * for login rate limiting (X-Client-IP). Required in production (see superRefine below);
     * in development and tests logins are rate-limited by req.ip without it.
     */
    INTERNAL_API_SECRET: optionalString.refine(
      (v) => v === undefined || v.length >= 32,
      'INTERNAL_API_SECRET must be at least 32 characters',
    ),
    /**
     * Order emails (Resend). Without a key no emails are sent: in development they are written to the log,
     * in production a single warning at startup.
     */
    RESEND_API_KEY: optionalString,
    /** "Name <address>" or "address". resend.dev delivers only to the Resend account owner. */
    RESEND_FROM_EMAIL: optionalString
      .refine(
        (v) => v === undefined || emailAddressOf(v) !== null,
        'RESEND_FROM_EMAIL must be an email address or "Name <address>"',
      )
      .transform((v) => v ?? DEFAULT_FROM_EMAIL),
    /** Seller's address for new order notifications. Without it these emails are not sent. */
    ORDER_NOTIFY_EMAIL: optionalString.refine(
      (v) => v === undefined || z.email().safeParse(v).success,
      'ORDER_NOTIFY_EMAIL must be an email address',
    ),
    /**
     * Customer emails. Default false: until there is a verified domain, the resend.dev sender
     * returns 403 for other recipients. In production true with the resend.dev sender is not allowed.
     */
    CUSTOMER_EMAILS_ENABLED: booleanString.transform((v) => v ?? false),
    /** Absolute addresses for links in emails (without a trailing "/"). In production https only. */
    WEB_URL: absoluteUrl('WEB_URL'),
    ADMIN_URL: absoluteUrl('ADMIN_URL'),
    /**
     * Product images (Cloudinary). In production all three are required (see superRefine);
     * in development and tests without them the image routes return 503 IMAGES_NOT_CONFIGURED.
     */
    CLOUDINARY_CLOUD_NAME: optionalString.refine(
      (v) => v === undefined || /^[A-Za-z0-9_-]+$/.test(v),
      'CLOUDINARY_CLOUD_NAME may contain only letters, digits, _ and -',
    ),
    CLOUDINARY_API_KEY: optionalString,
    CLOUDINARY_API_SECRET: optionalString,
    /**
     * Cloudinary folder for product images. Default desert-web/<NODE_ENV>/products,
     * so that development and test uploads do not mix with production.
     */
    CLOUDINARY_FOLDER: optionalString.refine(
      (v) => v === undefined || CLOUDINARY_FOLDER_PATTERN.test(v),
      'CLOUDINARY_FOLDER: segments of letters, digits, _ and -, separated by /',
    ),
  })
  .superRefine((env, ctx) => {
    if (env.MONGODB_URI === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI is required (MongoDB Atlas connection string).',
      });
    }
    // Without the secret all logins via the admin app count as one IP (the admin server's),
    // so anyone could block logins for all admins with a few attempts.
    if (env.NODE_ENV === 'production' && env.INTERNAL_API_SECRET === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['INTERNAL_API_SECRET'],
        message:
          'INTERNAL_API_SECRET is required in production (NODE_ENV=production). ' +
          'Set the same value (at least 32 characters) on both the API (Railway) and the admin app (Vercel).',
      });
    }
    // Without the key the Cloudflare test "always passes" key would be used: bots could create orders.
    if (env.NODE_ENV === 'production' && env.TURNSTILE_SECRET_KEY === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET_KEY'],
        message:
          'TURNSTILE_SECRET_KEY is required in production (NODE_ENV=production): without it orders ' +
          'have no bot protection. Set the Cloudflare Turnstile secret key on the API (Railway) and ' +
          'the matching site key (NEXT_TURNSTILE_SITE_KEY) on the web app (Vercel).',
      });
    }
    if (env.NODE_ENV === 'production') {
      for (const key of CLOUDINARY_REQUIRED) {
        if (env[key] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required in production (NODE_ENV=production): product images do not work without it.`,
          });
        }
      }
    }
    if (env.NODE_ENV === 'production') {
      if (env.CUSTOMER_EMAILS_ENABLED && isResendTestSender(env.RESEND_FROM_EMAIL)) {
        ctx.addIssue({
          code: 'custom',
          path: ['CUSTOMER_EMAILS_ENABLED'],
          message:
            `CUSTOMER_EMAILS_ENABLED=true needs a verified sender domain, but RESEND_FROM_EMAIL is ` +
            `"${env.RESEND_FROM_EMAIL}". Resend delivers @resend.dev mail only to the Resend account ` +
            `owner (other recipients get 403). Verify a domain in Resend, set RESEND_FROM_EMAIL to an ` +
            `address on it, or set CUSTOMER_EMAILS_ENABLED=false.`,
        });
      }
      // Links in emails: required only when the emails that contain them are enabled.
      const emailsOn = env.RESEND_API_KEY !== undefined;
      const urls = [
        ['WEB_URL', env.WEB_URL, emailsOn && env.CUSTOMER_EMAILS_ENABLED, 'customer emails'],
        [
          'ADMIN_URL',
          env.ADMIN_URL,
          emailsOn && env.ORDER_NOTIFY_EMAIL !== undefined,
          'seller emails',
        ],
      ] as const;
      for (const [key, value, required, usedBy] of urls) {
        if (value === undefined && required) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required in production when ${usedBy} are enabled (link in the email).`,
          });
        }
        if (value !== undefined && !value.startsWith('https://') && !isLoopbackUrl(value)) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} must be an https:// URL in production.`,
          });
        }
      }
    }
  })
  .transform((env) => ({
    ...env,
    MONGODB_URI: env.MONGODB_URI as string,
    CLOUDINARY_FOLDER: env.CLOUDINARY_FOLDER ?? `desert-web/${env.NODE_ENV}/products`,
    TRUST_X_REAL_IP: env.TRUST_X_REAL_IP ?? env.NODE_ENV === 'production',
    TURNSTILE_SECRET_KEY: env.TURNSTILE_SECRET_KEY ?? TURNSTILE_TEST_KEYS.secretPass,
    // In development and tests the links point to the local apps (see README).
    WEB_URL: env.WEB_URL ?? (env.NODE_ENV === 'production' ? undefined : 'http://localhost:3000'),
    ADMIN_URL:
      env.ADMIN_URL ?? (env.NODE_ENV === 'production' ? undefined : 'http://localhost:3001'),
  }));

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `  - ${i.path.map(String).join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return result.data;
}
