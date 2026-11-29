import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

/** Rate limit names (ThrottlerModule named throttlers). */
export const RATE_LIMIT_NAMES = [
  'admin-login',
  'order-create-short',
  'order-create-daily',
  'order-access',
] as const;
export type RateLimitName = (typeof RATE_LIMIT_NAMES)[number];

export interface RateLimit {
  /** How many requests are allowed per window from one client IP. */
  limit: number;
  /** Window length in milliseconds. */
  ttlMs: number;
  /** 429 response message (in Lithuanian). */
  message: string;
}

const TOO_MANY = 'Per daug bandymų. Pabandykite po kelių minučių.';

/**
 * All API rate limits in one place. Values come from the environment (defaults in env.ts) so that tests and
 * e2e can change them. Every attempt counts (failed ones too), the key is
 * req.clientIp (see common/client-ip.ts) and the route.
 */
export function rateLimitsFromConfig(
  config: ConfigService<Env, true>,
): Record<RateLimitName, RateLimit> {
  const env = <K extends keyof Env>(key: K): Env[K] => config.get(key, { infer: true });
  return {
    'admin-login': {
      limit: env('ADMIN_LOGIN_RATE_LIMIT'),
      ttlMs: env('ADMIN_LOGIN_RATE_WINDOW_SECONDS') * 1000,
      message: 'Per daug bandymų prisijungti. Pabandyk vėliau.',
    },
    /** POST /orders and POST /special-orders (separate counters): 5 per 10 min. */
    'order-create-short': {
      limit: env('ORDER_RATE_LIMIT_SHORT'),
      ttlMs: env('ORDER_RATE_WINDOW_SHORT_SECONDS') * 1000,
      message: TOO_MANY,
    },
    /** POST /orders and POST /special-orders: 20 per day. */
    'order-create-daily': {
      limit: env('ORDER_RATE_LIMIT_DAILY'),
      ttlMs: env('ORDER_RATE_WINDOW_DAILY_SECONDS') * 1000,
      message: TOO_MANY,
    },
    /** GET /orders/access/:token and /special-orders/access/:token: 60 per minute (against guessing). */
    'order-access': {
      limit: env('ORDER_ACCESS_RATE_LIMIT'),
      ttlMs: env('ORDER_ACCESS_RATE_WINDOW_SECONDS') * 1000,
      message: TOO_MANY,
    },
  };
}
