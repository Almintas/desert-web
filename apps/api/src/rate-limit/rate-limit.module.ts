import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import type { Env } from '../config/env';
import { RateLimitGuard, rateLimitTracker } from './rate-limit.guard';
import { RATE_LIMIT_NAMES, rateLimitsFromConfig } from './rate-limits';

/**
 * All API rate limits (in memory: the API runs as a single instance on Railway). Applied only where
 * there is @RateLimit(...): login, POST /orders and /special-orders, GET /orders/access/:token and
 * /special-orders/access/:token. The counter key includes the route (ThrottlerGuard.generateKey:
 * controller + handler), so special orders use the same limits as orders, but
 * their own counters.
 */
@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const limits = rateLimitsFromConfig(config);
        return {
          throttlers: RATE_LIMIT_NAMES.map((name) => ({
            name,
            limit: limits[name].limit,
            ttl: limits[name].ttlMs,
          })),
          setHeaders: false,
          getTracker: (req) => rateLimitTracker(req as Request),
        };
      },
    }),
  ],
  providers: [RateLimitGuard],
  exports: [ThrottlerModule, RateLimitGuard],
})
export class RateLimitModule {}
