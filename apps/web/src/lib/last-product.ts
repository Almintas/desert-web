'use client';

import { useEffect, useState } from 'react';

/**
 * The last item opened on the order page (`?preke=`), separately for each window. With it
 * the cart bar on the items list returns to the same page (e.g. after "Pridėti kitų desertų").
 * Kept in sessionStorage (only for this tab); without it the bar links to the regular order.
 */
const PREFIX = 'dw:lastProduct:';

export function rememberLastProduct(windowId: string, variantId: string): void {
  try {
    sessionStorage.setItem(PREFIX + windowId, variantId);
  } catch {
    // ignored: the bar will simply link to the regular order
  }
}

function readLastProduct(windowId: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + windowId) || null;
  } catch {
    return null;
  }
}

/**
 * The last opened item: `undefined` until read (the server and the first client
 * render, so there is no hydration mismatch), then the variant ID or null.
 */
export function useLastProduct(windowId: string): string | null | undefined {
  const [lastProduct, setLastProduct] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is available only after hydration
    setLastProduct(readLastProduct(windowId));
  }, [windowId]);
  return lastProduct;
}
