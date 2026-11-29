import { WEB_REVALIDATE_PATH, type WebCacheTag } from '@desert-web/shared';

export interface WebRevalidateRequest {
  /** WEB_URL without a trailing "/". */
  webUrl: string;
  /** INTERNAL_API_SECRET (sent in the X-Internal-Secret header). */
  secret: string;
  tags: WebCacheTag[];
}

/** A call to the web revalidation endpoint. Throws if it fails. Replaced in tests. */
export type WebRevalidateClient = (request: WebRevalidateRequest) => Promise<void>;

export const WEB_REVALIDATE_CLIENT = Symbol('WEB_REVALIDATE_CLIENT');

/** How long to wait for the web response at most (the admin response waits no longer, see the service). */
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
