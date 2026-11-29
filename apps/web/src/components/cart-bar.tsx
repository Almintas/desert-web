'use client';

import { formatEur } from '@desert-web/shared';
import Link from 'next/link';
import { plural } from '@/lib/format';

/**
 * The cart bar at the bottom of the screen (always visible on a phone). "Užsakyti" goes to the order, and
 * the rest of the bar on the left (the summary and the empty space up to the button) is a link back to
 * the last opened item, e.g. when coming back via "Pridėti kitų desertų".
 */
export function CartBar({
  count,
  totalCents,
  href,
  summaryHref,
}: {
  count: number;
  totalCents: number;
  /** The order page (with `?langas=` when several sales run at the same time). */
  href: string;
  /** The summary link: the order with the last opened item (`?preke=`) or the same as `href`. */
  summaryHref: string;
}) {
  if (count === 0) return null;
  const countText = `${count} ${plural(count, ['prekė', 'prekės', 'prekių'])}`;
  const total = formatEur(totalCents);
  return (
    <div className="cart-bar" role="region" aria-label="Krepšelis">
      <div className="cart-bar-inner">
        <Link
          href={summaryHref}
          className="cart-bar-summary"
          aria-label={`Peržiūrėti krepšelį: ${countText}, ${total}`}
        >
          <span className="cart-bar-count">{countText}</span>
          <span className="cart-bar-total">{total}</span>
        </Link>
        <Link href={href} className="button primary">
          Užsakyti
        </Link>
      </div>
    </div>
  );
}
