/** Cloudflare siteverify request parameters (form-urlencoded). */
export interface SiteverifyRequest {
  secret: string;
  response: string;
  remoteip?: string;
  /** Retries with the same key are not treated as reusing the token. */
  idempotencyKey?: string;
}

/** Cloudflare siteverify response (the fields we need). */
export interface SiteverifyResponse {
  success: boolean;
  'error-codes'?: string[];
  hostname?: string;
  action?: string;
}

/**
 * How siteverify is called. A separate provider so that it can be replaced in Jest tests
 * (no real network requests). Must throw if Cloudflare is unreachable or responds with non-2xx.
 */
export type SiteverifyClient = (request: SiteverifyRequest) => Promise<SiteverifyResponse>;
export const SITEVERIFY_CLIENT = Symbol('SITEVERIFY_CLIENT');

export const SITEVERIFY_TIMEOUT_MS = 5_000;

export class SiteverifyHttpError extends Error {
  constructor(public readonly status: number) {
    super(`Cloudflare siteverify responded with HTTP ${status}`);
  }
}

/** Default client: fetch with a 5 s timeout. */
export function createFetchSiteverifyClient(url: string): SiteverifyClient {
  return async ({ secret, response, remoteip, idempotencyKey }) => {
    const body = new URLSearchParams({ secret, response });
    if (remoteip) body.set('remoteip', remoteip);
    if (idempotencyKey) body.set('idempotency_key', idempotencyKey);
    const res = await fetch(url, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
    if (!res.ok) throw new SiteverifyHttpError(res.status);
    return (await res.json()) as SiteverifyResponse;
  };
}
