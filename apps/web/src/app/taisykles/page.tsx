/*
 * DRAFT. The terms of purchase must be reviewed and approved by the shop owner
 * (with a lawyer if needed) before they are treated as final. The seller details, pickup
 * location and time come from admin settings, and the owner's decisions from lib/legal.ts
 * (UNCLAIMED_ORDER_TEXT with a TODO).
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  formatPhone,
  PAYMENT_TEXT,
  SELLER_BUSINESS_ID_LABEL,
  sellerDisplayName,
  SHOP_NAME,
  telHref,
} from '@desert-web/shared';
import { PRIVACY_PATH, UNCLAIMED_ORDER_TEXT } from '@/lib/legal';
import { getShopInfo } from '@/lib/shop-info';

export const metadata: Metadata = {
  title: 'Pirkimo taisyklės',
  description: `Kaip užsakyti ${SHOP_NAME} desertus, atsiimti, sumokėti ir ką daryti, jei kas nepavyko.`,
  alternates: { canonical: '/taisykles' },
};

export default async function TermsPage() {
  const { seller, pickup, customerEmails } = await getShopInfo();
  const contact = (
    <>
      {seller.email ? <a href={`mailto:${seller.email}`}>{seller.email}</a> : null}
      {seller.email && seller.phone ? ' arba ' : null}
      {seller.phone ? <a href={telHref(seller.phone)}>{formatPhone(seller.phone)}</a> : null}
    </>
  );
  const hasContact = Boolean(seller.email || seller.phone);

  return (
    <article className="prose">
      <h1>Pirkimo taisyklės</h1>
      <p>
        Trumpai apie tai, kaip pas mus užsakyti desertus, juos atsiimti ir sumokėti. Užsakydami
        sutinkate su šiomis taisyklėmis.
      </p>

      <h2>Pardavėjas</h2>
      <p>
        {sellerDisplayName(seller)}
        {seller.businessId ? (
          <>
            <br />
            {SELLER_BUSINESS_ID_LABEL} {seller.businessId}
          </>
        ) : null}
        {seller.address ? (
          <>
            <br />
            {seller.address}
          </>
        ) : null}
        {hasContact ? (
          <>
            <br />
            {contact}
          </>
        ) : null}
      </p>

      <h2>Kaip užsakyti</h2>
      <p>
        Desertus gaminame partijomis, todėl užsakymus priimame tik pardavimo metu. Kada pardavimas
        vyksta ir kokie desertai jame parduodami, matysite pagrindiniame puslapyje. Kiekiai riboti:
        pateikus užsakymą desertai jums rezervuojami.
      </p>
      <p>
        Pasirinkite desertus, atsiėmimo dieną (jei jų kelios), nurodykite vardą, el. paštą ir
        telefoną ir pateikite užsakymą. Kainos nurodytos eurais.
      </p>

      <h2>Kada užsakymas priimtas</h2>
      <p>
        Pateikę užsakymą gausite nuorodą į jo puslapį
        {customerEmails ? ' ir el. laišką' : ''}. Užsakymas laikomas priimtu, kai jį patvirtiname
        (būsena „Patvirtintas“). Jei užsakymo įvykdyti negalėtume, su jumis susisieksime ir jį
        atšauksime.
      </p>

      <h2>Atsiėmimas ir apmokėjimas</h2>
      <p>
        Desertus atsiimate patys: {pickup.location}, {pickup.hours}. Atsiėmimo diena nurodyta
        pardavime ir jūsų užsakyme. Pristatymo neteikiame.
      </p>
      <p>{PAYMENT_TEXT} Užsakydami internetu nieko nemokate.</p>

      <h2>Jei užsakymo neatsiimate</h2>
      <p>
        {UNCLAIMED_ORDER_TEXT} Jei atvykti negalite, praneškite mums kuo anksčiau – pabandysime
        susitarti dėl kito laiko.
      </p>

      <h2>Užsakymo atšaukimas ar pakeitimas</h2>
      <p>
        Norėdami atšaukti ar pakeisti užsakymą, susisiekite su mumis
        {hasContact ? <> ({contact})</> : null} iki pardavimo pabaigos. Pasibaigus pardavimui
        desertai jau gaminami, todėl atšaukti ar pakeisti užsakymo gali nebepavykti.
      </p>

      <h2>Teisė atsisakyti sutarties</h2>
      <p>
        Desertai greitai genda ir gaminami pagal jūsų užsakymą, todėl 14 dienų teisė atsisakyti
        nuotoliniu būdu sudarytos sutarties jiems netaikoma.
      </p>

      <h2>Alergenai</h2>
      <p>
        Prie kiekvieno deserto nurodome jame esančius alergenus (pagal ES 14 alergenų sąrašą). Jei
        turite alergijų ar abejojate dėl sudėties, prieš užsakydami susisiekite su mumis
        {hasContact ? <> ({contact})</> : null}.
      </p>

      <h2>Pretenzijos</h2>
      <p>
        Jei desertas neatitinka aprašymo ar turite pastabų, praneškite mums kuo greičiau, geriausia
        atsiėmimo dieną{hasContact ? <> ({contact})</> : null}. Atsakysime per 14 dienų.
      </p>

      <h2>Ginčai</h2>
      <p>
        Ginčus stengiamės išspręsti tiesiogiai. Jei susitarti nepavyktų, galite kreiptis į
        Valstybinę vartotojų teisių apsaugos tarnybą (
        <a href="https://vvtat.lt" rel="noopener noreferrer">
          vvtat.lt
        </a>
        ) arba į teismą.
      </p>

      <h2>Asmens duomenys</h2>
      <p>
        Kaip tvarkome jūsų duomenis, aprašyta puslapyje <Link href={PRIVACY_PATH}>Privatumas</Link>.
      </p>

      <p>
        <Link href="/">← Į parduotuvę</Link>
      </p>
    </article>
  );
}
