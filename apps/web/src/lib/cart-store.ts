'use client';

import type { PublicSaleWindowDto } from '@desert-web/shared';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { canGiftWrap } from '@desert-web/shared';
import {
  adjustCart,
  type CartLine,
  type CartTotals,
  cartTotals,
  giftWrapQuantityOf,
  itemLabel,
  maxQuantity,
  sameLine,
  withGiftWrap,
} from './cart-logic';

/**
 * The cart in the browser, separately for each window (`dw-cart:v1:<windowId>`).
 * localStorage may be missing (private mode, cookies disabled, storage full): then
 * the cart lives in memory while the page is open. Every access is wrapped in try/catch.
 */
const PREFIX = 'dw-cart:v1:';
const EMPTY: CartLine[] = [];

const memory = new Map<string, CartLine[]>();
const listeners = new Set<() => void>();

function safeStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): CartLine[] | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return null;
    return data.flatMap((l: unknown) => {
      const line = l as Partial<CartLine> | null;
      if (
        !line ||
        typeof line.variantId !== 'string' ||
        typeof line.label !== 'string' ||
        !Number.isInteger(line.quantity) ||
        (line.quantity ?? 0) <= 0
      ) {
        return [];
      }
      const parsed: CartLine = {
        variantId: line.variantId,
        label: line.label,
        quantity: line.quantity!,
      };
      // An old cart without wrapping or a corrupted value: simply no wrapping.
      const gift = Number.isInteger(line.giftWrapQuantity) ? line.giftWrapQuantity! : 0;
      return [withGiftWrap(parsed, gift)];
    });
  } catch {
    return null;
  }
}

function load(windowId: string): CartLine[] {
  const cached = memory.get(windowId);
  if (cached) return cached;
  let lines: CartLine[] = EMPTY;
  try {
    lines = parse(safeStorage()?.getItem(PREFIX + windowId) ?? null) ?? EMPTY;
  } catch {
    // ignored: we stay with an empty cart in memory
  }
  memory.set(windowId, lines);
  return lines;
}

function save(windowId: string, lines: CartLine[]): void {
  memory.set(windowId, lines.length > 0 ? lines : EMPTY);
  try {
    const storage = safeStorage();
    if (lines.length > 0) storage?.setItem(PREFIX + windowId, JSON.stringify(lines));
    else storage?.removeItem(PREFIX + windowId);
  } catch {
    // ignored: the cart in memory is updated anyway
  }
  listeners.forEach((l) => l());
}

/** Clears the carts of other (old) windows, so localStorage does not grow. */
function dropOtherWindows(windowId: string): void {
  try {
    const storage = safeStorage();
    if (!storage) return;
    const stale: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX) && key !== PREFIX + windowId) stale.push(key);
    }
    stale.forEach((k) => storage.removeItem(k));
  } catch {
    // ignored
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed the cart: read it again.
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(PREFIX)) {
      memory.clear();
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function clearCart(windowId: string): void {
  save(windowId, EMPTY);
}

export interface UseCart {
  /** false during server and first client rendering (the cart has not been read yet). */
  ready: boolean;
  lines: CartLine[];
  count: number;
  totalCents: number;
  /** Totals with the breakdown (items and gift wrapping). */
  totals: CartTotals;
  quantityOf: (variantId: string) => number;
  setQuantity: (variantId: string, quantity: number) => void;
  /** How many units to gift-wrap (clamped to the quantity; only where wrapping is available). */
  setGiftWrap: (variantId: string, giftWrapQuantity: number) => void;
  replace: (lines: CartLine[]) => void;
  clear: () => void;
  /** What reconciling with the window changed on load (shown once). */
  loadChanges: string[];
  dismissLoadChanges: () => void;
}

/** The open window's cart. On load removes items that disappeared and reduces quantities. */
export function useCart(saleWindow: PublicSaleWindowDto): UseCart {
  const windowId = saleWindow.id;
  const lines = useSyncExternalStore(
    subscribe,
    () => load(windowId),
    () => EMPTY,
  );
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [loadChanges, setLoadChanges] = useState<string[]>([]);

  // On load (and when the window data changes) we reconcile with the window.
  useEffect(() => {
    dropOtherWindows(windowId);
    const current = load(windowId);
    const adjusted = adjustCart(current, saleWindow);
    const changed =
      adjusted.lines.length !== current.length ||
      adjusted.lines.some((l, i) => !sameLine(l, current[i]));
    if (changed) save(windowId, adjusted.lines);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the cart (localStorage) is reconciled with the window only after hydration
    if (adjusted.changes.length > 0) setLoadChanges(adjusted.changes);
  }, [windowId, saleWindow]);

  const setQuantity = useCallback(
    (variantId: string, quantity: number) => {
      const item = saleWindow.items.find((i) => i.variantId === variantId);
      if (!item) return;
      const q = Math.max(0, Math.min(Math.trunc(quantity), maxQuantity(item)));
      const current = load(windowId);
      const exists = current.some((l) => l.variantId === variantId);
      // When the quantity is reduced, wrapping is clamped to the new quantity (withGiftWrap).
      const next =
        q === 0
          ? current.filter((l) => l.variantId !== variantId)
          : exists
            ? current.map((l) =>
                l.variantId === variantId
                  ? withGiftWrap({ ...l, quantity: q }, giftWrapQuantityOf(l))
                  : l,
              )
            : [...current, { variantId, quantity: q, label: itemLabel(item) }];
      save(windowId, next);
    },
    [saleWindow, windowId],
  );

  const setGiftWrap = useCallback(
    (variantId: string, giftWrapQuantity: number) => {
      const item = saleWindow.items.find((i) => i.variantId === variantId);
      if (!canGiftWrap(saleWindow, item)) return;
      const current = load(windowId);
      if (!current.some((l) => l.variantId === variantId)) return;
      save(
        windowId,
        current.map((l) => (l.variantId === variantId ? withGiftWrap(l, giftWrapQuantity) : l)),
      );
    },
    [saleWindow, windowId],
  );

  const totals = useMemo(() => cartTotals(lines, saleWindow), [lines, saleWindow]);

  return {
    ready,
    lines,
    count: totals.count,
    totalCents: totals.totalCents,
    totals,
    quantityOf: (variantId) => lines.find((l) => l.variantId === variantId)?.quantity ?? 0,
    setQuantity,
    setGiftWrap,
    replace: (next) => save(windowId, next),
    clear: () => save(windowId, EMPTY),
    loadChanges,
    dismissLoadChanges: () => setLoadChanges([]),
  };
}

/**
 * The first non-empty cart of the given windows (for the header indicator): "<windowId>|<quantity>"
 * or '' (a string, so useSyncExternalStore gets a stable value). Updates when the
 * cart changes, in another tab too.
 */
export function useFirstCartCount(windowIds: readonly string[]): {
  windowId: string;
  count: number;
} | null {
  const key = windowIds.join(',');
  const snapshot = useSyncExternalStore(
    subscribe,
    () => {
      for (const id of key.split(',').filter(Boolean)) {
        const count = load(id).reduce((sum, l) => sum + l.quantity, 0);
        if (count > 0) return `${id}|${count}`;
      }
      return '';
    },
    () => '',
  );
  if (!snapshot) return null;
  const [windowId, count] = snapshot.split('|') as [string, string];
  return { windowId, count: Number(count) };
}
