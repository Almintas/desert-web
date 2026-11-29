import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../config/env';
import { hasInternalSecret } from './client-ip';

/**
 * In production the route is accepted only from our Next.js servers (a correct X-Internal-Secret):
 * the API on Railway is publicly reachable, so without this bots could create orders bypassing web
 * (and the Turnstile widget). In development and tests nothing is checked, as before.
 */
@Injectable()
export class InternalClientGuard implements CanActivate {
  private readonly production: boolean;
  private readonly secret: string | undefined;

  constructor(config: ConfigService<Env, true>) {
    this.production = config.get('NODE_ENV', { infer: true }) === 'production';
    this.secret = config.get('INTERNAL_API_SECRET', { infer: true });
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.production) return true;
    const req = context.switchToHttp().getRequest<Request>();
    if (hasInternalSecret(req, this.secret)) return true;
    throw new ForbiddenException({
      code: 'FORBIDDEN_CLIENT',
      message: 'Užsakymai priimami tik per parduotuvės svetainę.',
    });
  }
}
