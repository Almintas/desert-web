'use client';

import { SPECIAL_ORDER_MAX_QUANTITY } from '@desert-web/shared';
import { parseQuantity, sanitizeQuantityInput, stepDown, stepUp } from '@/lib/special-order-form';

interface Props {
  id: string;
  /** Item name for screen readers ("Makaronai 12 vnt."). */
  label: string;
  /** As typed in the field (empty = 0). */
  value: string;
  minQuantity: number;
  onChange: (value: string) => void;
  onBlur: () => void;
  invalid: boolean;
  describedBy: string | undefined;
  disabled?: boolean;
}

/**
 * Quantity for a special order: "−", a typed number, "+". Quantities are large, so the number
 * can be typed on the keyboard; "+" from 0 jumps straight to the minimum, "−" from it goes back to 0.
 */
export function QuantityInput({
  id,
  label,
  value,
  minQuantity,
  onChange,
  onBlur,
  invalid,
  describedBy,
  disabled = false,
}: Props) {
  const quantity = parseQuantity(value);
  const current = Number.isFinite(quantity) ? quantity : 0;
  const canDecrease = !disabled && current > 0;
  const canIncrease = !disabled && current < SPECIAL_ORDER_MAX_QUANTITY;
  const set = (q: number) => onChange(q === 0 ? '' : String(q));
  return (
    <div className="stepper qty-input" role="group" aria-label={`Kiekis: ${label}`}>
      <button
        type="button"
        className="stepper-button"
        aria-label={`Mažinti kiekį: ${label}`}
        aria-disabled={!canDecrease}
        disabled={disabled}
        onClick={() => canDecrease && set(stepDown(current, minQuantity))}
      >
        <span aria-hidden="true">−</span>
      </button>
      <input
        id={id}
        className="qty-input-value"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        placeholder="0"
        aria-label={`Kiekis: ${label}`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(sanitizeQuantityInput(e.target.value))}
        onBlur={onBlur}
      />
      <button
        type="button"
        className="stepper-button"
        aria-label={`Didinti kiekį: ${label}`}
        aria-disabled={!canIncrease}
        disabled={disabled}
        onClick={() => canIncrease && set(stepUp(current, minQuantity))}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}
