import 'server-only';
import { headers } from 'next/headers';
import { webEnv } from './env';

/**
 * Headers for calling the API on behalf of the customer:
 * - X-Internal-Secret (INTERNAL_API_SECRET): in production the API accepts POST /orders only with it
 *   (403 FORBIDDEN_CLIENT without it), because the API on Railway is publicly reachable;
 * - X-Client-IP: the real browser IP, so the API rate-limits by the customer, not by the Vercel IP.
 *
 * Without the secret (in development) there are no headers and the API rate-limits by the Next.js server IP. In production
 * without the secret the order is not sent to the API at all (see webEnv().missingForOrders and
 * uzsakymas/actions.ts); other requests (viewing an order) keep working.
 */
export async function forwardedClientHeaders(): Promise<Record<string, string>> {
  const secret = webEnv().internalApiSecret;
  if (!secret) return {};
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim();
  return ip ? { 'X-Internal-Secret': secret, 'X-Client-IP': ip } : { 'X-Internal-Secret': secret };
}
