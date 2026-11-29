import { applyDecorators, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { RateLimitGuard } from './rate-limit.guard';
import { RATE_LIMIT_NAMES, type RateLimitName } from './rate-limits';

/**
 * Applies the given limits to the route (all others are skipped). The guard runs before body
 * validation and the handler, so every attempt counts, failed ones too.
 */
export function RateLimit(...names: RateLimitName[]) {
  const skipped = RATE_LIMIT_NAMES.filter((n) => !names.includes(n));
  return applyDecorators(
    SkipThrottle(Object.fromEntries(skipped.map((n) => [n, true]))),
    UseGuards(RateLimitGuard),
  );
}
