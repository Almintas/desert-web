import { formatCalendarDate, PAYMENT_TEXT, SHOP_NAME, TURNSTILE_ORIGIN } from '@desert-web/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { preconnect } from 'react-dom';
import { webEnv } from '@/lib/env';
import { getShopInfo } from '@/lib/shop-info';
import { loadSpecialOrderConfig, SPECIAL_ORDER_PATH } from '@/lib/special-orders';
import { SpecialOrderForm } from './special-order-form';

// Enabled flag, date limits and products are checked on every request (see loadSpecialOrderConfig).
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Specialus užsakymas',
  description: `Didesnis desertų kiekis šventei: pateikite užklausą, o ${SHOP_NAME} patvirtins kainą ir atsiėmimo laiką.`,
  alternates: { canonical: SPECIAL_ORDER_PATH },
};

export default async function SpecialOrderPage() {
  const [config, shopInfo] = await Promise.all([
    loadSpecialOrderConfig({ fresh: true }),
    getShopInfo(),
  ]);

  if (!config) {
    return (
      <section className="notice">
        <h1>Šiuo metu nepavyksta pasiekti parduotuvės</h1>
        <p>Pabandykite dar kartą po kelių minučių.</p>
        <p>
          <Link href="/" className="button secondary">
            Į parduotuvę
          </Link>
        </p>
      </section>
    );
  }

  if (!config.enabled || config.products.length === 0) {
    return (
      <section className="notice">
        <h1>Šiuo metu specialių užsakymų nepriimame</h1>
        <p>Užsukite vėliau arba rinkitės desertus įprasto pardavimo metu.</p>
        <p>
          <Link href="/" className="button secondary">
            Į parduotuvę
          </Link>
        </p>
      </section>
    );
  }

  // The connection to Cloudflare is opened while the page is still loading (api.js loads as soon as the form mounts).
  preconnect(TURNSTILE_ORIGIN);

  return (
    <div className="special-page">
      <p className="breadcrumbs">
        <Link href="/">← Į parduotuvę</Link>
      </p>
      <h1>Specialus užsakymas</h1>
      <section className="special-intro" aria-label="Kaip tai veikia">
        <p>
          Ruošiate šventę ir reikia daugiau desertų nei įprastame pardavime? Pateikite užklausą:
        </p>
        <ul className="special-facts">
          <li>Didesnis kiekis progai: gimtadieniui, krikštynoms, vestuvėms ar renginiui.</li>
          <li>Kiekvienam desertui nurodytas mažiausias kiekis.</li>
          <li>
            {shopInfo.customerEmails
              ? 'Pardavėjas patvirtins galutinę kainą ir atsiėmimo laiką. Apie tai parašysime el. paštu.'
              : 'Pardavėjas patvirtins galutinę kainą ir atsiėmimo laiką. Juos matysite užklausos puslapyje, kurio nuorodą gausite pateikę užklausą.'}
          </li>
          <li>{PAYMENT_TEXT}</li>
          <li>
            Anksčiausia data: <strong>{formatCalendarDate(config.earliestDate)}</strong>.
          </li>
        </ul>
      </section>
      <SpecialOrderForm
        config={config}
        turnstileSiteKey={webEnv().turnstileSiteKey}
        seller={{ email: shopInfo.seller.email, phone: shopInfo.seller.phone }}
      />
    </div>
  );
}
