'use client';

import { useFirstCartCount } from '@/lib/cart-store';
import { plural } from '@/lib/format';
import { checkoutHref } from '@/lib/links';

/**
 * The cart indicator in the header: shown only when the open window's cart is not empty,
 * links to that window's order. The count updates when the cart changes (in another tab too).
 */
export function HeaderCart({ windowIds }: { windowIds: string[] }) {
  const cart = useFirstCartCount(windowIds);
  if (!cart) return null;
  const label = `Krepšelis: ${cart.count} ${plural(cart.count, ['prekė', 'prekės', 'prekių'])}`;
  return (
    <a
      href={checkoutHref(cart.windowId, windowIds.length)}
      className="header-cart"
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
        <path
          d="M6 8h12l-1 12H7L6 8Zm3 0V7a3 3 0 0 1 6 0v1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="header-cart-count">{cart.count}</span>
    </a>
  );
}
