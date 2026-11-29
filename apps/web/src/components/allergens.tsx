import { allergenLabel, allergenListText, allergenOfficialName } from '@desert-web/shared';
import { Fragment } from 'react';

/** "kiaušiniai, pienas, riešutai": allergen codes in Lithuanian (old entries are shown as is). */
export const allergenText = (allergens: readonly string[]) => allergenListText(allergens);

/**
 * Allergen line (on the card, in the item panel, in the cart). Each allergen has its official
 * name in a tooltip (title). Shows nothing for an empty list.
 */
export function AllergenLine({ allergens }: { allergens: readonly string[] }) {
  if (allergens.length === 0) return null;
  return (
    <p className="allergens">
      <span className="allergens-label">Alergenai:</span>{' '}
      {allergens.map((value, i) => (
        <Fragment key={value}>
          {i > 0 ? ', ' : null}
          <span title={allergenOfficialName(value)}>{allergenLabel(value)}</span>
        </Fragment>
      ))}
    </p>
  );
}
