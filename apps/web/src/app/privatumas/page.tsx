import type { Metadata } from 'next';
import Link from 'next/link';
import {
  formatPhone,
  SELLER_BUSINESS_ID_LABEL,
  sellerDisplayName,
  SHOP_NAME,
  telHref,
} from '@desert-web/shared';
import { DATA_RETENTION_TEXT, TERMS_PATH } from '@/lib/legal';
import { getShopInfo } from '@/lib/shop-info';

export const metadata: Metadata = {
  title: 'Privatumas',
  description: `Kokius duomenis renka ${SHOP_NAME} ir kam jie naudojami.`,
};

export default async function PrivacyPage() {
  const { seller, customerEmails } = await getShopInfo();
  return (
    <article className="prose">
      <h1>Privatumas</h1>
      <p>
        Trumpai ir paprastai: ką sužinome apie jus, kai užsakote ar pateikiate specialaus užsakymo
        užklausą, ir ką su tuo darome.
      </p>

      <h2>Kokius duomenis renkame</h2>
      <ul>
        <li>vardą,</li>
        <li>el. pašto adresą,</li>
        <li>telefono numerį,</li>
        <li>užsakymo turinį ir jūsų pastabas, jei jas parašote.</li>
      </ul>
      <p>
        Pateikdami specialaus užsakymo užklausą (didesniam kiekiui) nurodote tuos pačius
        kontaktinius duomenis, taip pat pageidaujamą datą, norimus desertus ir pastabas. Juos
        saugome ir naudojame tam pačiam tikslui kaip ir užsakymų duomenis.
      </p>

      <h2>Kam juos naudojame</h2>
      <p>
        Tik tam, kad paruoštume ir atiduotume jūsų užsakymą ir prireikus susisiektume dėl jo
        atsiėmimo (pvz., jei pasikeistų atsiėmimo laikas).
      </p>

      <h2>Kuo remdamiesi tvarkome duomenis</h2>
      <ul>
        <li>
          Užsakymo ar užklausos duomenis – kad įvykdytume su jumis sudarytą sutartį (Bendrojo
          duomenų apsaugos reglamento (BDAR) 6 straipsnio 1 dalies b punktas).
        </li>
        <li>
          Naršyklės ir IP adreso patikrą apsaugai nuo robotų („Cloudflare Turnstile“) – dėl mūsų
          teisėto intereso apsaugoti užsakymų formas nuo piktnaudžiavimo (BDAR 6 straipsnio 1 dalies
          f punktas).
        </li>
      </ul>

      <h2>Kiek laiko saugome</h2>
      <p>{DATA_RETENTION_TEXT}</p>

      <h2>El. laiškai</h2>
      {customerEmails ? (
        <>
          <p>
            Užsakymo ir jo būsenos laiškus (pvz., kad užsakymas gautas ar paruoštas atsiimti), taip
            pat specialaus užsakymo užklausos laiškus (gauta, patvirtinta, atmesta ar atšaukta)
            siunčiame per „Resend“, el. laiškų siuntimo paslaugų teikėją. Per jį pardavėjui
            siunčiamas ir pranešimas apie naują užsakymą ar užklausą su jūsų vardu, el. paštu,
            telefonu ir pastabomis.
          </p>
          <p>
            Jūsų el. pašto adresą naudojame tik šiems laiškams ir susisiekti dėl užsakymo.
            Naujienlaiškių ir reklamos nesiunčiame.
          </p>
        </>
      ) : (
        <>
          <p>
            Pardavėjui apie naują užsakymą ar užklausą pranešame el. laišku per „Resend“, el. laiškų
            siuntimo paslaugų teikėją. Tame laiške yra jūsų vardas, el. paštas, telefonas ir
            pastabos.
          </p>
          <p>
            Laiškų pirkėjams šiuo metu nesiunčiame: užsakymo ar užklausos būseną matysite per
            nuorodą, kurią gausite pateikę užsakymą ar užklausą. Jūsų el. pašto adresą naudojame tik
            susisiekti dėl užsakymo ar užklausos. Naujienlaiškių ir reklamos nesiunčiame.
          </p>
        </>
      )}

      <h2>Kam juos perduodame</h2>
      <p>
        Jūsų duomenų neparduodame ir reklamai neperduodame. Jie saugomi mūsų užsakymų sistemoje,
        kurią naudoja tik pardavėjas. Laiškams išsiųsti juos tvarko „Resend“ (žr. aukščiau).
      </p>

      <h2>Slapukai ir naršyklė</h2>
      <p>
        Krepšelis laikomas tik jūsų naršyklėje (vietinėje atmintyje), kol pateiksite užsakymą.
        Reklaminių ar sekimo slapukų nenaudojame.
      </p>
      <p>
        Užsakymo ir užklausos formas nuo robotų saugo „Cloudflare Turnstile“: pateikiant užsakymą ar
        užklausą Cloudflare patikrina naršyklę ir jos IP adresą.
      </p>

      <h2>Jūsų teisės</h2>
      <p>Jūs turite teisę:</p>
      <ul>
        <li>sužinoti, kokius duomenis apie jus turime, ir gauti jų kopiją;</li>
        <li>prašyti ištaisyti netikslius duomenis;</li>
        <li>prašyti duomenis ištrinti, kai jų nebereikia arba nėra pagrindo juos tvarkyti;</li>
        <li>prašyti apriboti duomenų tvarkymą;</li>
        <li>
          nesutikti, kad duomenys būtų tvarkomi dėl mūsų teisėto intereso (apsauga nuo robotų);
        </li>
        <li>gauti savo pateiktus duomenis įprastu kompiuteriu skaitomu formatu.</li>
      </ul>
      <p>
        Jei manote, kad jūsų duomenis tvarkome netinkamai, galite pateikti skundą Valstybinei
        duomenų apsaugos inspekcijai (
        <a href="https://vdai.lrv.lt" rel="noopener noreferrer">
          vdai.lrv.lt
        </a>
        ). Vis dėlto pirmiausia kviečiame kreiptis į mus – pasistengsime išspręsti.
      </p>

      <h2>Kaip su mumis susisiekti</h2>
      <p>
        Norėdami pasinaudoti savo teisėmis ar paklausti apie savo duomenis, parašykite arba
        paskambinkite:
      </p>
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
        {seller.email ? (
          <>
            <br />
            <a href={`mailto:${seller.email}`}>{seller.email}</a>
          </>
        ) : null}
        {seller.phone ? (
          <>
            <br />
            <a href={telHref(seller.phone)}>{formatPhone(seller.phone)}</a>
          </>
        ) : null}
      </p>

      <p>
        Kaip užsakyti, atsiimti ir sumokėti, aprašyta{' '}
        <Link href={TERMS_PATH}>pirkimo taisyklėse</Link>.
      </p>

      <p>
        <Link href="/">← Į parduotuvę</Link>
      </p>
    </article>
  );
}
