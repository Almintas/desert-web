import type { Metadata } from 'next';
import Link from 'next/link';
import { MacaronBoxGame } from '@/components/macaron-box-game';
import { formatDateTime } from '@/lib/format';
import {
  getCachedSpecialOrderConfig,
  SPECIAL_ORDER_PATH,
  specialOrdersOffered,
} from '@/lib/special-orders';
import { loadCachedCurrentWindows } from '@/lib/window';

export const metadata: Metadata = {
  title: 'Puslapis nerastas',
  robots: { index: false, follow: false },
};

/**
 * 404 „Pasiklydęs macaron“: „Į parduotuvę“ matomas iš karto (žaisti nebūtina), o kol žmogus
 * čia, gali sudėti macarons į dėžutę. Vykstantis pardavimas ir specialūs užsakymai rodomi,
 * jei API pasiekiamas (klaidos atveju tyliai praleidžiami).
 */
export default async function NotFound() {
  const [current, special] = await Promise.all([
    loadCachedCurrentWindows(),
    getCachedSpecialOrderConfig(),
  ]);
  const open = current?.openWindows[0] ?? null;

  return (
    <section className="lost-page">
      <div className="lost-text">
        <p className="eyebrow">Klaida 404</p>
        <h1>Šio puslapio dėžutėje nėra</h1>
        <p className="lost-lead">Kol jo ieškome – sudėkite macarons į dėžutę.</p>
        <div className="lost-actions">
          <Link href="/" className="button primary">
            Į parduotuvę
          </Link>
        </div>
        {open ? (
          <p className="lost-sale">
            Dabar vyksta: <strong>{open.title}</strong> – užsakykite iki{' '}
            {formatDateTime(open.closesAt)}
          </p>
        ) : null}
        {specialOrdersOffered(special) ? (
          <p className="lost-secondary">
            <Link href={SPECIAL_ORDER_PATH}>Reikia desertų šventei? Specialus užsakymas</Link>
          </p>
        ) : null}
      </div>
      <MacaronBoxGame />
    </section>
  );
}
