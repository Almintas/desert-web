import { isCalendarDate, type SpecialOrderConfigDto, type WebCacheTag } from '@desert-web/shared';
import { cache } from 'react';
import { webEnv } from './env';

/** Kiek sekundžių talpinama konfigūracija antraštei ir pagrindiniam puslapiui (kaip shop-info). */
export const SPECIAL_ORDER_CONFIG_REVALIDATE_SECONDS = 60;
/** Talpyklos žymė: išvaloma po admin nustatymų ir produktų pakeitimų (žr. app/api/revalidate). */
export const SPECIAL_ORDER_CONFIG_TAG = 'special-order-config' satisfies WebCacheTag;
const SPECIAL_ORDER_CONFIG_TIMEOUT_MS = 3_000;

/** Užklausos puslapio adresas (antraštė, pagrindinis puslapis, laiškai). */
export const SPECIAL_ORDER_PATH = '/specialus-uzsakymas';

type Fetch = (
  input: string,
  init?: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
) => Promise<Response>;

/** Minimali atsakymo patikra: be jos sugadintas atsakymas sulaužytų puslapį. */
function isConfig(body: unknown): body is SpecialOrderConfigDto {
  const c = body as Partial<SpecialOrderConfigDto> | null;
  return (
    !!c &&
    typeof c.enabled === 'boolean' &&
    typeof c.earliestDate === 'string' &&
    isCalendarDate(c.earliestDate) &&
    typeof c.latestDate === 'string' &&
    isCalendarDate(c.latestDate) &&
    Array.isArray(c.products) &&
    c.products.every(
      (p) =>
        !!p &&
        typeof p.id === 'string' &&
        typeof p.minQuantity === 'number' &&
        Array.isArray(p.variants) &&
        Array.isArray(p.images) &&
        Array.isArray(p.allergens),
    )
  );
}

/**
 * GET /special-orders/config. null: API nepasiekiamas, ne 2xx arba netinkamas atsakymas
 * (taip pat build metu, kai API ar API_URL nėra).
 *
 * - `fresh: false` (antraštė, pagrindinis puslapis): talpinama 60 s, kaip shop-info.
 * - `fresh: true` (pati užklausos forma): visada nauja, kad įjungimas / išjungimas, datų ribos
 *   ir produktų sąrašas atitiktų tai, ką API tikrins pateikiant.
 */
export async function loadSpecialOrderConfig(
  options: { fresh?: boolean } = {},
  fetchImpl: Fetch = fetch,
  apiUrl?: string,
): Promise<SpecialOrderConfigDto | null> {
  try {
    const res = await fetchImpl(`${apiUrl ?? webEnv().apiUrl}/special-orders/config`, {
      headers: { Accept: 'application/json' },
      ...(options.fresh
        ? { cache: 'no-store' }
        : {
            next: {
              revalidate: SPECIAL_ORDER_CONFIG_REVALIDATE_SECONDS,
              tags: [SPECIAL_ORDER_CONFIG_TAG],
            },
          }),
      signal: AbortSignal.timeout(SPECIAL_ORDER_CONFIG_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isConfig(body) ? body : null;
  } catch {
    return null;
  }
}

/** Ar rodyti nuorodas į specialų užsakymą (įjungta ir yra ką užsakyti). Klaida: ne. */
export const specialOrdersOffered = (config: SpecialOrderConfigDto | null): boolean =>
  !!config && config.enabled && config.products.length > 0;

/** Talpinta konfigūracija, vienas kreipinys per užklausą (antraštė ir puslapis dalijasi). */
export const getCachedSpecialOrderConfig = cache(() => loadSpecialOrderConfig());
