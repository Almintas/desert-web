'use client';

import { useFirstCartCount } from '@/lib/cart-store';
import { plural } from '@/lib/format';
import { checkoutHref } from '@/lib/links';

/**
 * Krepšelio indikatorius antraštėje: rodomas tik kai atidaryto lango krepšelis netuščias,
 * veda į to lango užsakymą. Kiekis atsinaujina pasikeitus krepšeliui (ir kitame skirtuke).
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
