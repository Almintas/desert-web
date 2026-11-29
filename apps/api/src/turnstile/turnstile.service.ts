import { isIP } from 'node:net';
import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OrderErrorCode } from '@desert-web/shared';
import type { Env } from '../config/env';
import { SITEVERIFY_CLIENT, type SiteverifyClient } from './siteverify';

/** Token errors: the customer must get a new token (reload the widget). */
const TOKEN_ERRORS = new Set([
  'missing-input-response',
  'invalid-input-response',
  'timeout-or-duplicate',
]);

const error = (code: OrderErrorCode, message: string) => ({ code, message });

export const TURNSTILE_FAILED_MESSAGE =
  'Nepavyko patvirtinti, kad esate ne robotas. Bandykite dar kartą.';
export const TURNSTILE_UNAVAILABLE_MESSAGE =
  'Šiuo metu nepavyksta patikrinti užklausos. Bandykite dar kartą po minutės.';

export interface TurnstileVerifyOptions {
  /** Customer IP (req.clientIp). */
  remoteIp?: string;
  /** clientRequestId: a retry of the same order is not treated as reusing the token. */
  idempotencyKey?: string;
}

/**
 * Cloudflare Turnstile token verification (siteverify). Fail closed: if Cloudflare
 * is unreachable, the order is not accepted (503 TURNSTILE_UNAVAILABLE), and the error is logged.
 */
@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);
  private readonly secret: string;

  constructor(
    config: ConfigService<Env, true>,
    @Inject(SITEVERIFY_CLIENT) private readonly siteverify: SiteverifyClient,
  ) {
    // In production the key is required (env.ts), so the test key appears here only in development and tests.
    this.secret = config.get('TURNSTILE_SECRET_KEY', { infer: true });
  }

  /** Throws 403 TURNSTILE_FAILED or 503 TURNSTILE_UNAVAILABLE; otherwise the token is valid. */
  async verify(token: string | undefined, options: TurnstileVerifyOptions = {}): Promise<void> {
    if (!token) {
      throw new ForbiddenException(error('TURNSTILE_FAILED', TURNSTILE_FAILED_MESSAGE));
    }

    let result;
    try {
      result = await this.siteverify({
        secret: this.secret,
        response: token,
        remoteip: options.remoteIp && isIP(options.remoteIp) ? options.remoteIp : undefined,
        idempotencyKey: options.idempotencyKey,
      });
    } catch (cause) {
      this.logger.error(`Cloudflare siteverify unreachable: ${describe(cause)}`);
      throw new ServiceUnavailableException(
        error('TURNSTILE_UNAVAILABLE', TURNSTILE_UNAVAILABLE_MESSAGE),
      );
    }

    if (result.success) return;
    const codes = result['error-codes'] ?? [];
    if (codes.length > 0 && codes.every((c) => TOKEN_ERRORS.has(c))) {
      throw new ForbiddenException(error('TURNSTILE_FAILED', TURNSTILE_FAILED_MESSAGE));
    }
    // Wrong secret, bad-request, internal-error: not the customer's fault, and a new token
    // will not fix it. Fail closed, as when Cloudflare is unreachable.
    this.logger.error(`Cloudflare siteverify error: ${codes.join(', ') || 'no code'}`);
    throw new ServiceUnavailableException(
      error('TURNSTILE_UNAVAILABLE', TURNSTILE_UNAVAILABLE_MESSAGE),
    );
  }
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`;
  return String(cause);
}
