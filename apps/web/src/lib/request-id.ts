'use client';

const PREFIX = 'dw-checkout-request:';

function uuidV4(): string {
  try {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // randomUUID works only in a secure context (https / localhost)
  }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * The ID of one submission attempt (POST /orders clientRequestId). Kept in sessionStorage, so that
 * on a retry (double click, lost response, reloaded page) the same one is sent
 * and the API returns the already created order. A new one is generated after success.
 */
export function getRequestId(windowId: string): string {
  try {
    const stored = sessionStorage.getItem(PREFIX + windowId);
    if (stored) return stored;
  } catch {
    // without sessionStorage: the ID lives only on this page
  }
  const id = uuidV4();
  try {
    sessionStorage.setItem(PREFIX + windowId, id);
  } catch {
    // ignored
  }
  return id;
}

export function resetRequestId(windowId: string): string {
  try {
    sessionStorage.removeItem(PREFIX + windowId);
  } catch {
    // ignored
  }
  return getRequestId(windowId);
}

export function forgetRequestId(windowId: string): void {
  try {
    sessionStorage.removeItem(PREFIX + windowId);
  } catch {
    // ignored
  }
}
