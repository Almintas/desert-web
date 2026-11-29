'use client';

interface Props {
  /** Item name for screen readers ("Makaronai 12 vnt."). */
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
  /**
   * Screen reader texts for a different quantity (e.g. how many to gift-wrap).
   * Default: the cart quantity ("Kiekis: …", "Mažinti kiekį: …", "Didinti kiekį: …").
   */
  labels?: { group: string; decrease: string; increase: string; value: string };
  /** Text after the value, e.g. "iš 3". */
  valueSuffix?: string;
  /** A smaller variant (44 px buttons). */
  compact?: boolean;
}

/**
 * Quantity picker: "−", the value, "+". The buttons stay focusable at the limits (aria-disabled),
 * so a keyboard user does not lose focus, and the changed quantity is announced (aria-live).
 */
export function Stepper({ label, value, max, onChange, labels, valueSuffix, compact }: Props) {
  const canDecrease = value > 0;
  const canIncrease = value < max;
  const text = labels ?? {
    group: `Kiekis: ${label}`,
    decrease: `Mažinti kiekį: ${label}`,
    increase: `Didinti kiekį: ${label}`,
    value: 'Krepšelyje: ',
  };
  return (
    <div className={compact ? 'stepper compact' : 'stepper'} role="group" aria-label={text.group}>
      <button
        type="button"
        className="stepper-button"
        aria-label={text.decrease}
        aria-disabled={!canDecrease}
        onClick={() => canDecrease && onChange(value - 1)}
      >
        <span aria-hidden="true">−</span>
      </button>
      <output className="stepper-value" aria-live="polite" aria-atomic="true">
        <span className="visually-hidden">{text.value}</span>
        {value}
        {valueSuffix ? <span className="stepper-suffix"> {valueSuffix}</span> : null}
      </output>
      <button
        type="button"
        className="stepper-button"
        aria-label={text.increase}
        aria-disabled={!canIncrease}
        title={canIncrease ? undefined : `Daugiau nebėra (likutis: ${max})`}
        onClick={() => canIncrease && onChange(value + 1)}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}
