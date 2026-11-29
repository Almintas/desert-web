import 'server-only';
import { webEnv } from './env';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** The whole error response body (`code`, `details`, `issues`), if the API returned JSON. */
    public readonly body: unknown = null,
  ) {
    super(message);
  }

  get code(): string | undefined {
    const code = (this.body as { code?: unknown } | null)?.code;
    return typeof code === 'string' ? code : undefined;
  }
}

function messageFrom(body: unknown, status: number): string {
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message === 'string') return message;
  return `Užklausa nepavyko (${status})`;
}

export { TOO_MANY_REQUESTS_MESSAGE } from './order-errors';

/** How long to wait for an API response at most. Longer: ApiError 504 with the code API_TIMEOUT. */
export const API_TIMEOUT_MS = 8_000;
export const API_TIMEOUT_CODE = 'API_TIMEOUT';

const isTimeout = (error: unknown) =>
  error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError');

export interface ApiRequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
}

/**
 * A call to the API without caching. A non-2xx response becomes an ApiError, no response within
 * API_TIMEOUT_MS: ApiError(504, code API_TIMEOUT). The API address: API_URL (server only:
 * the browser does not call the API; required in production, see env.ts).
 */
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const method = options.method ?? 'GET';
  try {
    const res = await fetch(`${webEnv().apiUrl}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => null);
      throw new ApiError(res.status, messageFrom(body, res.status), body);
    }
    return (await res.json()) as T;
  } catch (error) {
    if (!isTimeout(error)) throw error;
    throw new ApiError(
      504,
      `API did not respond within ${API_TIMEOUT_MS / 1000} s (${method} ${path})`,
      {
        code: API_TIMEOUT_CODE,
      },
    );
  }
}
