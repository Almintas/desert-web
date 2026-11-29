import { timingSafeEqual } from 'node:crypto';
import { webRevalidateInputSchema } from '@desert-web/shared';
import { revalidateTag } from 'next/cache';
import { webEnv } from '@/lib/env';

/**
 * POST /api/revalidate {"tags": ["sale-windows", …]}: called by the API after admin changes
 * (windows, products, settings), so customers see the new data immediately rather than after
 * the cache time. Authentication: X-Internal-Secret = INTERNAL_API_SECRET (no new
 * variables). Tags from WEB_CACHE_TAGS, others are rejected.
 */
export async function POST(request: Request): Promise<Response> {
  const secret = webEnv().internalApiSecret;
  if (!secret) return Response.json({ code: 'NOT_CONFIGURED' }, { status: 503 });
  if (!secretMatches(request.headers.get('x-internal-secret'), secret)) {
    return Response.json({ code: 'UNAUTHORIZED' }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = webRevalidateInputSchema.safeParse(body);
  if (!parsed.success) return Response.json({ code: 'VALIDATION_FAILED' }, { status: 400 });

  // Stale immediately: the next visitor gets the new data (not an old copy).
  for (const tag of parsed.data.tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: parsed.data.tags });
}

function secretMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
