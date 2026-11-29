import Link from 'next/link';
import { getShopInfo } from '@/lib/shop-info';
import {
  getCachedSpecialOrderConfig,
  SPECIAL_ORDER_PATH,
  specialOrdersOffered,
} from '@/lib/special-orders';

/**
 * The link to a special order on the home page (in all states). `prominent`: when
 * we are not taking orders or a sale is only upcoming, a larger quantity request is especially relevant.
 * Not shown when special orders are disabled (or on an API error).
 */
export async function SpecialOrderTeaser({ prominent = false }: { prominent?: boolean }) {
  const [config, { customerEmails }] = await Promise.all([
    getCachedSpecialOrderConfig(),
    getShopInfo(),
  ]);
  if (!specialOrdersOffered(config)) return null;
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
        nelaukdami pardavimo. Kainą ir atsiėmimo laiką patvirtinsime{' '}
        {customerEmails ? 'el. paštu' : 'užklausos puslapyje'}.
      </p>
      <p>
        <Link href={SPECIAL_ORDER_PATH} className="button primary">
          Pateikti užklausą
        </Link>
      </p>
    </section>
  );
}
