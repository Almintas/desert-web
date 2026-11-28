import 'server-only';
import type { CurrentSaleWindowResponse, PublicSaleWindowDto } from '@desert-web/shared';
import { apiFetch } from './api';
import { webEnv } from './env';

/** Kiek sekundžių talpinamas langų vaizdas (pagrindinis puslapis, 404). */
export const SALE_WINDOWS_REVALIDATE_SECONDS = 15;
/** Talpyklos žymė: išvaloma po užsakymo ir admin pakeitimų (žr. revalidacijos endpointą). */
export const SALE_WINDOWS_TAG = 'sale-windows';
const SALE_WINDOWS_TIMEOUT_MS = 5_000;

/** Senesnis API grąžina tik `open`. */
function normalizeCurrent(current: CurrentSaleWindowResponse): CurrentSaleWindowResponse {
  return { ...current, openWindows: current.openWindows ?? (current.open ? [current.open] : []) };
}

/**
 * Talpinamas (SALE_WINDOWS_REVALIDATE_SECONDS, žymė SALE_WINDOWS_TAG) langų vaizdas. API
 * trumpam nepasiekiamas: Next grąžina paskutinį gerą atsakymą. Be jokio atsakymo (ir build
 * metu, kai API nėra): null, be klaidų loge.
 */
export async function loadCachedCurrentWindows(): Promise<CurrentSaleWindowResponse | null> {
  try {
    const res = await fetch(`${webEnv().apiUrl}/sale-windows/current`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: SALE_WINDOWS_REVALIDATE_SECONDS, tags: [SALE_WINDOWS_TAG] },
      signal: AbortSignal.timeout(SALE_WINDOWS_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return normalizeCurrent((await res.json()) as CurrentSaleWindowResponse);
  } catch {
    return null;
  }
}

export { WINDOW_PARAM, windowHref } from './links';

/** Atidaryti ir artimiausias langas; null, jei API nepasiekiamas. */
export async function loadCurrentWindows(): Promise<CurrentSaleWindowResponse | null> {
  try {
    return normalizeCurrent(await apiFetch<CurrentSaleWindowResponse>('/sale-windows/current'));
  } catch (error) {
    console.error('[web] /sale-windows/current failed', error);
    return null;
  }
}

/** Pasirinktas atidarytas langas: pagal `?langas=<id>`, kitaip pirmas. */
export function pickOpenWindow(
  current: CurrentSaleWindowResponse,
  windowId: string | string[] | undefined,
): PublicSaleWindowDto | null {
  const id = Array.isArray(windowId) ? windowId[0] : windowId;
  return current.openWindows.find((w) => w.id === id) ?? current.openWindows[0] ?? null;
}
