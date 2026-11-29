import {
  formatCalendarDate,
  formatEur,
  formatPhone,
  formatPickupRange,
  PAYMENT_TEXT,
  type SpecialOrderDto,
  type SpecialOrderStatus,
} from '@desert-web/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CopyLink } from '@/components/copy-link';
import { ApiError, apiFetch, TOO_MANY_REQUESTS_MESSAGE } from '@/lib/api';
import { forwardedClientHeaders } from '@/lib/client-headers';
import { formatDateTime } from '@/lib/format';
import { getShopInfo } from '@/lib/shop-info';
import { SPECIAL_ORDER_PATH } from '@/lib/special-orders';

// The status changes and the link is secret: never cached (see also the proxy.ts headers).
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Jūsų užklausa',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

const STATUS_LABELS: Record<SpecialOrderStatus, string> = {
  requested: 'Užklausa gauta',
  confirmed: 'Patvirtinta',
  completed: 'Įvykdyta',
  rejected: 'Atmesta',
  cancelled: 'Atšaukta',
};

/** One line for the customer: what this status means. */
const STATUS_EXPLANATIONS: Record<SpecialOrderStatus, string> = {
  requested: 'Užklausa gauta, netrukus patvirtinsime kainą ir atsiėmimo laiką.',
  confirmed: 'Užklausą patvirtinome: galutinė kaina ir atsiėmimo laikas nurodyti žemiau.',
  completed: 'Užsakymas atsiimtas ir apmokėtas. Ačiū!',
  rejected: 'Deja, šios užklausos įvykdyti negalime.',
  cancelled: 'Užklausa atšaukta. Mokėti nieko nereikia.',
};

const ACCESS_TOKEN = /^[A-Za-z0-9_-]{32}$/;

async function loadSpecialOrder(
  token: string,
): Promise<SpecialOrderDto | 'not-found' | 'too-many' | null> {
  if (!ACCESS_TOKEN.test(token)) return 'not-found';
  try {
    // With the customer IP: the API rate-limits views by it, not by the web server.
    return await apiFetch<SpecialOrderDto>(`/special-orders/access/${encodeURIComponent(token)}`, {
      headers: await forwardedClientHeaders(),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return 'not-found';
    if (error instanceof ApiError && error.status === 429) return 'too-many';
    console.error('[web] /special-orders/access failed', error);
    return null;
  }
}

export default async function SpecialOrderStatusPage({
  params,
}: {
  params: Promise<{ accessToken: string }>;
}) {
  const { accessToken } = await params;
  const [request, { customerEmails }] = await Promise.all([
    loadSpecialOrder(accessToken),
    getShopInfo(),
  ]);

  if (request === 'not-found') notFound();
  if (request === 'too-many') {
    return (
      <section className="notice">
        <h1>Užklausos dabar parodyti negalime</h1>
        <p>{TOO_MANY_REQUESTS_MESSAGE}</p>
      </section>
    );
  }
  if (!request) {
    return (
      <section className="notice">
        <h1>Šiuo metu nepavyksta parodyti užklausos</h1>
        <p>Pabandykite po kelių minučių. Nuoroda į užklausą lieka galioti.</p>
      </section>
    );
  }

  const { status, confirmation } = request;
  const active = status === 'requested' || status === 'confirmed';
  const paid = request.payment?.status === 'paid';
  const finalDiffers = !!confirmation && confirmation.totalCents !== request.estimatedTotalCents;

  return (
    <article className="order-page special-status">
      <header className="order-header">
        <p className="eyebrow">Specialus užsakymas</p>
        <h1>
          Užklausa <span className="nowrap">{request.requestNumber}</span>
        </h1>
        <p className="muted">Pateikta {formatDateTime(request.createdAt)}</p>
        <p className={`status-pill status-${status}`}>{STATUS_LABELS[status]}</p>
        <p className="status-explanation">{STATUS_EXPLANATIONS[status]}</p>
      </header>

      {status === 'rejected' ? (
        <div className="alert error" role="status">
          <p className="alert-title">Užklausa atmesta.</p>
          {request.rejectionReason ? (
            <p className="multiline">Priežastis: {request.rejectionReason}</p>
          ) : null}
          <p>
            Mokėti nieko nereikia. Galite{' '}
            <Link href={SPECIAL_ORDER_PATH}>pateikti naują užklausą</Link> su kita data ar kiekiu.
          </p>
        </div>
      ) : null}

      {status === 'cancelled' ? (
        <div className="alert error" role="status">
          <p className="alert-title">Užklausa atšaukta.</p>
          {request.cancellation?.reason ? (
            <p className="multiline">Priežastis: {request.cancellation.reason}</p>
          ) : null}
          <p>Jei manote, kad tai klaida, susisiekite su mumis (kontaktai puslapio apačioje).</p>
        </div>
      ) : null}

      {confirmation && (status === 'confirmed' || status === 'completed') ? (
        <section className="checkout-section special-confirmation" aria-labelledby="pickup-heading">
          <h2 id="pickup-heading">Atsiėmimas ir apmokėjimas</h2>
          <dl className="pickup-info">
            <div>
              <dt>Galutinė suma</dt>
              <dd>
                <strong className="special-final-total">
                  {formatEur(confirmation.totalCents)}
                </strong>
                {finalDiffers ? (
                  <span className="muted small">
                    {' '}
                    (orientacinė buvo {formatEur(request.estimatedTotalCents)})
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Atsiėmimas</dt>
              <dd>{formatPickupRange(confirmation.pickupFrom, confirmation.pickupTo)}</dd>
            </div>
            <div>
              <dt>Vieta</dt>
              <dd>{confirmation.pickupLocation}</dd>
            </div>
            <div>
              <dt>Apmokėjimas</dt>
              <dd>
                <span className={`payment-status ${paid ? 'paid' : 'unpaid'}`}>
                  {paid ? 'Apmokėta' : 'Neapmokėta'}
                </span>{' '}
                {paid ? null : PAYMENT_TEXT}
              </dd>
            </div>
          </dl>
          {confirmation.adminMessage ? (
            <div className="special-admin-message">
              <p className="special-admin-message-label">Pardavėjo žinutė</p>
              <p className="multiline">{confirmation.adminMessage}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      {active ? (
        <section className="save-link" aria-labelledby="save-link-heading">
          <h2 id="save-link-heading">Išsisaugokite šią nuorodą</h2>
          {/* We promise emails only when the API really sends them (shop-info customerEmails). */}
          {customerEmails ? (
            <p>
              Čia visada matysite užklausos būseną. Apie kiekvieną pasikeitimą (patvirtinimą,
              atmetimą ar atšaukimą) taip pat parašysime el. paštu{' '}
              <strong>{request.customer.email}</strong>.
            </p>
          ) : (
            <p>
              Čia matysite užklausos būseną. Kai patvirtinsime kainą ir atsiėmimo laiką, jie atsiras
              šiame puslapyje, todėl išsisaugokite nuorodą ir užsukite po dienos kitos. Jei reikės,
              susisieksime telefonu.
            </p>
          )}
          <CopyLink label="Užklausos nuoroda" />
        </section>
      ) : null}

      <section className="checkout-section" aria-labelledby="items-heading">
        <h2 id="items-heading">Užklausa</h2>
        <ul className="order-lines">
          {request.items.map((i) => (
            <li key={i.variantId}>
              <span className="order-line-name">
                {i.productName} <span className="muted">{i.variantName}</span>
              </span>
              <span className="order-line-qty">
                {i.quantity} × {formatEur(i.estimatedUnitPriceCents)}
              </span>
              <span className="order-line-total">{formatEur(i.estimatedLineTotalCents)}</span>
            </li>
          ))}
        </ul>
        <p className="cart-total">
          <span>Orientacinė suma</span>
          <strong>{formatEur(request.estimatedTotalCents)}</strong>
        </p>
        {confirmation ? null : (
          <p className="muted small">
            Orientacinė suma apskaičiuota pagal bazines kainas. Galutinę kainą nurodysime
            patvirtindami užklausą.
          </p>
        )}
        <dl className="pickup-info special-request-details">
          <div>
            <dt>Pageidaujama data</dt>
            <dd>{formatCalendarDate(request.desiredDate)}</dd>
          </div>
          {request.customerNotes ? (
            <div>
              <dt>Pastabos</dt>
              <dd className="multiline">{request.customerNotes}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="checkout-section" aria-labelledby="contact-heading">
        <h2 id="contact-heading">Jūsų kontaktai</h2>
        <p>
          {request.customer.name}
          <br />
          {request.customer.email}
          <br />
          {formatPhone(request.customer.phone)}
        </p>
      </section>

      <p>
        <Link href="/">← Į parduotuvę</Link>
      </p>
    </article>
  );
}
