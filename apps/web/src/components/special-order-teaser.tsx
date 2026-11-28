import Link from 'next/link';
import {
  getCachedSpecialOrderConfig,
  SPECIAL_ORDER_PATH,
  specialOrdersOffered,
} from '@/lib/special-orders';

/**
 * Nuoroda į specialų užsakymą pagrindiniame puslapyje (visose būsenose). `prominent`: kai
 * užsakymų nepriimame ar pardavimas tik bus, tada didesnio kiekio užklausa ypač aktuali.
 * Išjungus specialius užsakymus (ar API klaidos atveju) nerodoma.
 */
export async function SpecialOrderTeaser({ prominent = false }: { prominent?: boolean }) {
  if (!specialOrdersOffered(await getCachedSpecialOrderConfig())) return null;
  if (!prominent) {
    return (
      <p className="special-teaser-line">
        Reikia didesnio kiekio šventei?{' '}
        <Link href={SPECIAL_ORDER_PATH}>Pateikite specialaus užsakymo užklausą</Link>
      </p>
    );
  }
  return (
    <section className="special-teaser" aria-labelledby="special-teaser-heading">
      <h2 id="special-teaser-heading">Reikia desertų šventei?</h2>
      <p>
        Didesnį kiekį gimtadieniui, krikštynoms ar renginiui galite užsisakyti specialiu užsakymu,
        nelaukdami pardavimo. Kainą ir atsiėmimo laiką patvirtinsime el. paštu.
      </p>
      <p>
        <Link href={SPECIAL_ORDER_PATH} className="button primary">
          Pateikti užklausą
        </Link>
      </p>
    </section>
  );
}
