import { allergenLabel, allergenListText, allergenOfficialName } from '@desert-web/shared';
import { Fragment } from 'react';

/** „kiaušiniai, pienas, riešutai“: alergenų kodai lietuviškai (seni įrašai rodomi kaip yra). */
export const allergenText = (allergens: readonly string[]) => allergenListText(allergens);

/**
 * Alergenų eilutė (kortelėje, prekės skydelyje, krepšelyje). Kiekvienas alergenas su oficialiu
 * pavadinimu patarime (title). Tuščiam sąrašui nieko nerodo.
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
