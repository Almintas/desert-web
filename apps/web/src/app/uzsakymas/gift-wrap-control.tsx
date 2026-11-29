'use client';

import { formatEur } from '@desert-web/shared';
import { useId } from 'react';
import { Stepper } from '@/components/stepper';

/**
 * The cart line's "Supakuoti kaip dovaną". For a single unit just a checkbox; when there are more units,
 * checking it wraps all of them, and "Kiek supakuoti: N iš Q" lets you choose fewer
 * (lowering to 0 unchecks it).
 */
export function GiftWrapControl({
  label,
  quantity,
  giftWrapQuantity,
  priceCents,
  onChange,
}: {
  /** Item name for screen readers. */
  label: string;
  quantity: number;
  giftWrapQuantity: number;
  /** Wrapping price per unit. */
  priceCents: number;
  onChange: (giftWrapQuantity: number) => void;
}) {
  const id = useId();
  const checked = giftWrapQuantity > 0;
  return (
    <div className={`gift-wrap${checked ? ' checked' : ''}`}>
      <label className="gift-wrap-toggle" htmlFor={`${id}-toggle`}>
        <input
          id={`${id}-toggle`}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked ? quantity : 0)}
        />
        <span>
          Supakuoti kaip dovaną{' '}
          <span className="gift-wrap-price">(+{formatEur(priceCents)} už kiekvieną pakuotę)</span>
          <span className="visually-hidden">: {label}</span>
        </span>
      </label>
      {checked && quantity > 1 ? (
        <div className="gift-wrap-count">
          <span aria-hidden="true">Kiek supakuoti:</span>
          <Stepper
            compact
            label={label}
            value={giftWrapQuantity}
            max={quantity}
            onChange={onChange}
            valueSuffix={`iš ${quantity}`}
            labels={{
              group: `Kiek supakuoti kaip dovaną: ${label}`,
              decrease: `Supakuoti mažiau: ${label}`,
              increase: `Supakuoti daugiau: ${label}`,
              value: 'Supakuoti: ',
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
