import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { clientIpMiddleware } from './common/client-ip';
import type { Env } from './config/env';

/**
 * Shared application settings (main.ts and tests).
 * `trust proxy 1`: req.ip is the last X-Forwarded-For hop (for development and tests).
 * In Railway production the client IP is taken from X-Real-IP (TRUST_X_REAL_IP, see client-ip.ts).
 * Every request gets req.clientIp: logins and orders are rate-limited by it.
 */
export function configureApp(app: NestExpressApplication): void {
  app.set('trust proxy', 1);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.use(
    clientIpMiddleware({
      internalSecret: config.get('INTERNAL_API_SECRET', { infer: true }),
      trustRealIp: config.get('TRUST_X_REAL_IP', { infer: true }),
    }),
  );
}
