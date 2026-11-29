import { TURNSTILE_TEST_KEYS } from '@desert-web/shared';

/**
 * Web server environment variables. Without `server-only`, because instrumentation.ts uses it too.
 *
 * In production (NODE_ENV=production, also Vercel Preview) API_URL is required: without it
 * nothing works, so the server does not start (see instrumentation.ts).
 *
 * INTERNAL_API_SECRET and NEXT_TURNSTILE_SITE_KEY are required in production too, but without them
 * the site works and only orders are rejected (`missingForOrders`, see uzsakymas/actions.ts),
 * like the admin login without the secret. In a serverless environment the "server start" is
 * every cold start, so an error thrown there would take down the whole shop.
 * - without the secret the API would count all orders as one Vercel IP (a shared rate limit for all
 *   customers), and the production API would reject them anyway (403 FORBIDDEN_CLIENT);
 * - without the site key the Cloudflare test widget would be shown, whose tokens the production API
 *   (with a real TURNSTILE_SECRET_KEY) does not accept.
 * In development both are optional: without the site key the test "always passes" key is used.
 */
export interface WebEnv {
  apiUrl: string;
  internalApiSecret: string | undefined;
  turnstileSiteKey: string;
  /** Variables missing in production without which orders are not accepted. Always empty in development. */
  missingForOrders: OrderEnvKey[];
}

export type OrderEnvKey = 'INTERNAL_API_SECRET' | 'NEXT_TURNSTILE_SITE_KEY';

const trimmed = (v: string | undefined) => (v && v.trim().length > 0 ? v.trim() : undefined);

export function validateWebEnv(raw: NodeJS.ProcessEnv = process.env): WebEnv {
  const production = raw.NODE_ENV === 'production';
  const apiUrl = trimmed(raw.API_URL);
  const secret = trimmed(raw.INTERNAL_API_SECRET);
  const siteKey = trimmed(raw.NEXT_TURNSTILE_SITE_KEY);

  const issues: string[] = [];
  if (apiUrl !== undefined && !/^https?:\/\/[^\s]+$/.test(apiUrl)) {
    issues.push('API_URL: must be an http(s) URL, e.g. https://api.desertai.lt');
  }
  if (secret !== undefined && secret.length < 32) {
    issues.push('INTERNAL_API_SECRET: must be at least 32 characters');
  }
  if (production && apiUrl === undefined) {
    issues.push(
      'API_URL: required in production (NODE_ENV=production). Set the API URL ' +
        '(Railway domain) in the web project environment (Vercel).',
    );
  }
  if (issues.length > 0) {
    throw new Error(
      `Invalid environment variables (web):\n${issues.map((i) => `  - ${i}`).join('\n')}`,
    );
  }

  const missingForOrders: OrderEnvKey[] = [];
  if (production && secret === undefined) missingForOrders.push('INTERNAL_API_SECRET');
  if (production && siteKey === undefined) missingForOrders.push('NEXT_TURNSTILE_SITE_KEY');

  return {
    apiUrl: apiUrl ?? 'http://localhost:4000',
    internalApiSecret: secret,
    turnstileSiteKey: siteKey ?? TURNSTILE_TEST_KEYS.siteKeyPass,
    missingForOrders,
  };
}

const ORDER_ENV_HINTS: Record<OrderEnvKey, string> = {
  INTERNAL_API_SECRET:
    'INTERNAL_API_SECRET (same value as the API on Railway, at least 32 characters)',
  NEXT_TURNSTILE_SITE_KEY:
    'NEXT_TURNSTILE_SITE_KEY (Cloudflare Turnstile site key matching TURNSTILE_SECRET_KEY on the API)',
};

/** A clear server log line when orders are disabled because of missing variables; otherwise null. */
export function ordersDisabledReason(env: WebEnv): string | null {
  if (env.missingForOrders.length === 0) return null;
  return (
    'Orders are rejected: missing required production environment variables in the web project ' +
    `(Vercel): ${env.missingForOrders.map((k) => ORDER_ENV_HINTS[k]).join('; ')}.`
  );
}

let cached: WebEnv | undefined;

/** The checked variables (checked the first time and remembered). */
export function webEnv(): WebEnv {
  cached ??= validateWebEnv();
  return cached;
}
