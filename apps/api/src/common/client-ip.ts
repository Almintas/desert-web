import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';
export const CLIENT_IP_HEADER = 'x-client-ip';
/** Set by the Railway edge itself (overwrites the client's value) for public requests. */
export const REAL_IP_HEADER = 'x-real-ip';

export interface ClientIpOptions {
  internalSecret: string | undefined;
  /** Whether to trust X-Real-IP when there is no trusted X-Client-IP (in Railway production). */
  trustRealIp: boolean;
}

/** A request with the client IP set (see clientIpMiddleware). */
export interface ClientIpRequest extends Request {
  /**
   * The real browser IP: X-Client-IP if the request has the correct INTERNAL_API_SECRET
   * (sent by the admin and web Next.js servers), otherwise req.ip.
   */
  clientIp?: string;
  /** 'forwarded': the IP was passed by our Next.js server; 'direct': X-Real-IP or req.ip. */
  clientIpSource?: 'forwarded' | 'direct';
  /** The request has the correct X-Internal-Secret (it was sent by our Next.js server). */
  internalClient?: boolean;
}

export function secretMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Whether the request has the correct X-Internal-Secret (the shared INTERNAL_API_SECRET). */
export function hasInternalSecret(req: Request, internalSecret: string | undefined): boolean {
  const given = req.headers[INTERNAL_SECRET_HEADER];
  return !!internalSecret && typeof given === 'string' && secretMatches(given, internalSecret);
}

/**
 * Client IP. The Next.js servers call the API from their own IP, so they pass the browser IP
 * in the X-Client-IP header. We trust it ONLY together with a correct X-Internal-Secret (the shared
 * INTERNAL_API_SECRET): otherwise anyone could pretend to be any IP.
 *
 * Without the secret (a direct request to the API):
 * - in Railway production (`trustRealIp`): X-Real-IP, which the Railway edge sets itself,
 *   overwriting the client's value. X-Forwarded-For does not work: there can be several proxy
 *   hops on the Railway path, so `trust proxy 1` would sometimes give an internal Railway address.
 * - elsewhere: req.ip (`trust proxy 1`, see configureApp).
 */
export function resolveClientIp(
  req: Request,
  options: ClientIpOptions,
): { ip: string; source: 'forwarded' | 'direct' } {
  const clientIp = req.headers[CLIENT_IP_HEADER];
  if (
    hasInternalSecret(req, options.internalSecret) &&
    typeof clientIp === 'string' &&
    isIP(clientIp) !== 0
  ) {
    return { ip: clientIp, source: 'forwarded' };
  }
  if (options.trustRealIp) {
    const realIp = req.headers[REAL_IP_HEADER];
    const value = typeof realIp === 'string' ? realIp.trim() : '';
    if (isIP(value) !== 0) return { ip: value, source: 'direct' };
  }
  return { ip: req.ip ?? 'unknown', source: 'direct' };
}

/** Express middleware: sets req.clientIp for every request (for rate limiting). */
export function clientIpMiddleware(options: ClientIpOptions) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { ip, source } = resolveClientIp(req, options);
    const r = req as ClientIpRequest;
    r.clientIp = ip;
    r.clientIpSource = source;
    r.internalClient = hasInternalSecret(req, options.internalSecret);
    next();
  };
}
