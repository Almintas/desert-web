import { WEB_REVALIDATE_PATH, type WebCacheTag } from '@desert-web/shared';

export interface WebRevalidateRequest {
  /** WEB_URL be galinio „/“. */
  webUrl: string;
  /** INTERNAL_API_SECRET (siunčiama X-Internal-Secret antraštėje). */
  secret: string;
  tags: WebCacheTag[];
}

/** Kreipinys į web revalidacijos endpointą. Meta klaidą, jei nepavyko. Testuose pakeičiamas. */
export type WebRevalidateClient = (request: WebRevalidateRequest) => Promise<void>;

export const WEB_REVALIDATE_CLIENT = Symbol('WEB_REVALIDATE_CLIENT');

/** Ilgiausiai laukiama web atsakymo (admin atsakymas laukia ne ilgiau, žr. servisą). */
export const WEB_REVALIDATE_TIMEOUT_MS = 2_000;

export const fetchWebRevalidate: WebRevalidateClient = async ({ webUrl, secret, tags }) => {
  const res = await fetch(`${webUrl}${WEB_REVALIDATE_PATH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': secret },
    body: JSON.stringify({ tags }),
    signal: AbortSignal.timeout(WEB_REVALIDATE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
};
