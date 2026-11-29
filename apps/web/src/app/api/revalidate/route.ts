import { timingSafeEqual } from 'node:crypto';
import { webRevalidateInputSchema } from '@desert-web/shared';
import { revalidateTag } from 'next/cache';
import { webEnv } from '@/lib/env';

/**
 * POST /api/revalidate {"tags": ["sale-windows", …]}: API kviečia po admin pakeitimų
 * (langai, produktai, nustatymai), kad pirkėjai iškart matytų naujus duomenis, o ne po
 * talpinimo laiko. Autentifikacija: X-Internal-Secret = INTERNAL_API_SECRET (be naujų
 * kintamųjų). Žymės iš WEB_CACHE_TAGS, kitos atmetamos.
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

  // Iškart pasenusi: kitas lankytojas gauna naujus duomenis (ne seną kopiją).
  for (const tag of parsed.data.tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: parsed.data.tags });
}

function secretMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
