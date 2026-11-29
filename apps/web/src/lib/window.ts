import 'server-only';
import type {
  CurrentSaleWindowResponse,
  PublicSaleWindowDto,
  WebCacheTag,
} from '@desert-web/shared';
import { apiFetch } from './api';
import { isOutdated, withoutEnded } from './window-time';
import { webEnv } from './env';

/** How many seconds the windows view is cached (home page, 404). */
export const SALE_WINDOWS_REVALIDATE_SECONDS = 15;
/** Cache tag: cleared after an order and admin changes (see the revalidation endpoint). */
export const SALE_WINDOWS_TAG = 'sale-windows' satisfies WebCacheTag;
const SALE_WINDOWS_TIMEOUT_MS = 5_000;

/** An older API returns only `open`. */
function normalizeCurrent(current: CurrentSaleWindowResponse): CurrentSaleWindowResponse {
  return { ...current, openWindows: current.openWindows ?? (current.open ? [current.open] : []) };
}

/**
 * The cached (SALE_WINDOWS_REVALIDATE_SECONDS, tag SALE_WINDOWS_TAG) windows view. API
 * briefly unreachable: Next returns the last good response. With no response at all (and at build
 * time, when there is no API): null, no errors in the log.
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

/**
 * For the home page: the cached view (fast, and when the API is briefly unreachable: the last
 * good one). If it already contradicts the clock, it is fetched again; on failure the
 * cached one without the ended windows is shown. The API still checks stock when ordering.
 */
export async function loadHomeWindows(now = Date.now()): Promise<CurrentSaleWindowResponse | null> {
  const cached = await loadCachedCurrentWindows();
  if (cached && !isOutdated(cached, now)) return cached;
  const fresh = await loadCurrentWindows();
  if (fresh) return fresh;
  return cached ? withoutEnded(cached, now) : null;
}

/** The open windows and the nearest one; null if the API is unreachable. */
export async function loadCurrentWindows(): Promise<CurrentSaleWindowResponse | null> {
  try {
    return normalizeCurrent(await apiFetch<CurrentSaleWindowResponse>('/sale-windows/current'));
  } catch (error) {
    console.error('[web] /sale-windows/current failed', error);
    return null;
  }
}

/** The selected open window: by `?langas=<id>`, otherwise the first one. */
export function pickOpenWindow(
  current: CurrentSaleWindowResponse,
  windowId: string | string[] | undefined,
): PublicSaleWindowDto | null {
  const id = Array.isArray(windowId) ? windowId[0] : windowId;
  return current.openWindows.find((w) => w.id === id) ?? current.openWindows[0] ?? null;
}
