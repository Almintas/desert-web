'use client';

import {
  formatCalendarDate,
  formatCalendarDay,
  formatEur,
  formatPackages,
  formatPhone,
  type SellerDetails,
  type SpecialOrderConfigDto,
  type SpecialOrderProductDto,
  telHref,
} from '@desert-web/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AllergenLine } from '@/components/allergens';
import { type ContactField, ContactFields } from '@/components/contact-fields';
import { ProductImage } from '@/components/product-image';
import { preloadTurnstile, Turnstile, type TurnstileHandle } from '@/components/turnstile';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/legal';
import { plural } from '@/lib/format';
import { forgetRequestId, getRequestId, resetRequestId } from '@/lib/request-id';
import {
  CHECK_FIELDS_MESSAGE,
  CUSTOMER_NOTES_MAX,
  estimatedTotalCents,
  type FieldErrors,
  parseQuantity,
  type QuantityValues,
  quantityError,
  selectedLines,
  type SpecialOrderFormState,
  type SpecialOrderFormValues,
  validateSpecialOrder,
} from '@/lib/special-order-form';
import { submitSpecialOrderAction } from './actions';
import { QuantityInput } from './quantity-input';

const INITIAL: SpecialOrderFormState = { status: 'idle' };

/** sessionStorage key for the submission attempt ID (see lib/request-id.ts). */
const REQUEST_KEY = 'special-order';

const PRODUCT_IMAGE_SIZES = '(max-width: 599px) 96px, 160px';

type Values = SpecialOrderFormValues;

export function SpecialOrderForm({
  config,
  turnstileSiteKey,
  seller,
}: {
  config: SpecialOrderConfigDto;
  /** Cloudflare Turnstile site key (NEXT_TURNSTILE_SITE_KEY, see lib/env.ts). */
  turnstileSiteKey: string;
  /** Seller contacts for questions (from admin settings). */
  seller: Pick<SellerDetails, 'email' | 'phone'>;
}) {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(submitSpecialOrderAction, INITIAL);
  const [values, setValues] = useState<Values>({
    name: '',
    email: '',
    phone: '',
    desiredDate: '',
    customerNotes: '',
  });
  const [quantities, setQuantities] = useState<QuantityValues>({});
  /** Variants whose field has already been left (the quantity error is shown only after that). */
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  /** API quantity errors (e.g. the admin has just raised the minimum); disappear when the quantity changes. */
  const [serverQtyErrors, setServerQtyErrors] = useState<Record<string, string>>({});
  /** Minimum quantities from an API error (variantId -> quantity), if they are higher than in the config. */
  const [minimums, setMinimums] = useState<Record<string, number>>({});
  const [unavailable, setUnavailable] = useState<ReadonlySet<string>>(new Set());
  const [limits, setLimits] = useState({
    earliestDate: config.earliestDate,
    latestDate: config.latestDate,
  });
  /** The browser check message (takes precedence over the previous server response). */
  const [clientMessage, setClientMessage] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  const submitting = useRef(false);
  const handled = useRef<SpecialOrderFormState>(INITIAL);
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  useEffect(preloadTurnstile, []);

  // One ID for the whole submission attempt (and retries), see request-id.ts.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is available only after hydration
    setRequestId(getRequestId(REQUEST_KEY));
  }, []);

  // Products with the latest minimums; variants no longer available stay visible, but locked.
  const products: SpecialOrderProductDto[] = config.products.map((p) => {
    const fromApi = p.variants.map((v) => minimums[v.id] ?? 0);
    return { ...p, minQuantity: Math.max(p.minQuantity, ...fromApi) };
  });
  const orderable = products
    .map((p) => ({ ...p, variants: p.variants.filter((v) => !unavailable.has(v.id)) }))
    .filter((p) => p.variants.length > 0);

  const focusFirstProblem = () =>
    requestAnimationFrame(() => {
      const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      (invalid ?? messageRef.current)?.focus();
    });

  // Server Action result: each new state is handled once.
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    submitting.current = false;
    // The Turnstile token is single-use: a new one is needed after every failed attempt.
    if (state.status !== 'success') turnstile.current?.reset();

    if (state.status === 'success') {
      forgetRequestId(REQUEST_KEY);
      router.replace(`/specialus-uzsakymas/${state.accessToken}`);
      return;
    }
    if (state.status === 'error') {
      /* eslint-disable react-hooks/set-state-in-effect -- reacting to a new Server Action result (handled once) */
      setFieldErrors(state.fieldErrors ?? {});
      setServerQtyErrors(state.quantityErrors ?? {});
      if (state.minimums) setMinimums((m) => ({ ...m, ...state.minimums }));
      const gone = state.unavailableVariantIds ?? [];
      if (gone.length > 0) {
        setUnavailable((u) => new Set([...u, ...gone]));
        setQuantities((q) => {
          const next = { ...q };
          for (const id of gone) delete next[id];
          return next;
        });
      }
      if (state.dateLimits) setLimits((l) => ({ ...l, ...state.dateLimits }));
      if (state.resetRequestId) setRequestId(resetRequestId(REQUEST_KEY));
      /* eslint-enable react-hooks/set-state-in-effect */
    }
    focusFirstProblem();
  }, [state, router]);

  const done = state.status === 'success';
  const disabled = state.status === 'disabled';
  const lines = selectedLines(orderable, quantities);
  const totalCents = estimatedTotalCents(lines);
  const unitCount = lines.reduce((sum, l) => sum + l.quantity, 0);

  function setValue(name: keyof Values, value: string) {
    setValues((v) => ({ ...v, [name]: value }));
    setFieldErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }

  function setQuantity(variantId: string, value: string) {
    setQuantities((q) => ({ ...q, [variantId]: value }));
    setServerQtyErrors((e) => {
      if (!e[variantId]) return e;
      const next = { ...e };
      delete next[variantId];
      return next;
    });
    if (fieldErrors.items) setFieldErrors((e) => ({ ...e, items: undefined }));
  }

  /** Line error: from the API or by the minimum quantity (for a left field or after an attempt). */
  function lineError(variantId: string, minQuantity: number): string | null {
    if (serverQtyErrors[variantId]) return serverQtyErrors[variantId]!;
    if (!submitted && !touched.has(variantId)) return null;
    return quantityError(parseQuantity(quantities[variantId]), minQuantity);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitting.current || done || disabled || !requestId || !turnstileToken) return;
    setSubmitted(true);
    const check = validateSpecialOrder(values, orderable, quantities, limits);
    if (!check.ok) {
      setFieldErrors(check.fieldErrors);
      setClientMessage(CHECK_FIELDS_MESSAGE);
      focusFirstProblem();
      return;
    }
    submitting.current = true;
    setClientMessage(null);
    setFieldErrors({});
    const formData = new FormData(event.currentTarget);
    formData.set('turnstileToken', turnstileToken);
    formData.set(
      'items',
      JSON.stringify(lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }))),
    );
    startTransition(() => dispatch(formData));
  }

  const message = clientMessage ?? (state.status === 'error' ? state.message : null);
  const contactErrors: Partial<Record<ContactField, string>> = {
    name: fieldErrors.name,
    email: fieldErrors.email,
    phone: fieldErrors.phone,
  };
  const notesLength = values.customerNotes.length;
  const pickedDate = /^\d{4}-\d{2}-\d{2}$/.test(values.desiredDate) ? values.desiredDate : null;

  return (
    <form ref={formRef} className="special-form" onSubmit={onSubmit} noValidate>
      <input type="hidden" name="clientRequestId" value={requestId ?? ''} />

      {disabled ? (
        <div ref={messageRef} tabIndex={-1} className="alert warning" role="alert">
          <p className="alert-title">{state.message}</p>
          <p>
            <Link href="/">Grįžti į parduotuvę</Link>
          </p>
        </div>
      ) : null}

      <fieldset className="special-fieldset" disabled={done || disabled}>
        <section className="checkout-section" aria-labelledby="special-items-heading">
          <h2 id="special-items-heading">1. Desertai ir kiekiai</h2>
          <p className="muted small">
            Įveskite kiekį prie norimų desertų. Kainos orientacinės: galutinę kainą patvirtins
            pardavėjas.
          </p>
          {fieldErrors.items ? (
            <p className="field-error" id="error-items" role="alert">
              {fieldErrors.items}
            </p>
          ) : null}
          <ul className="special-products">
            {products.map((product, index) => (
              <li key={product.id} className="special-product">
                <div className="special-product-head">
                  <ProductImage
                    image={product.images[0]}
                    alt=""
                    eager={index < 2}
                    priority={false}
                    sizes={PRODUCT_IMAGE_SIZES}
                  />
                  <div className="special-product-info">
                    <h3 className="special-product-name">{product.name}</h3>
                    <p className="special-product-min">
                      Mažiausias kiekis: {formatPackages(product.minQuantity)}
                    </p>
                    {product.description ? (
                      <p className="special-product-description">{product.description}</p>
                    ) : null}
                    <AllergenLine allergens={product.allergens} />
                  </div>
                </div>
                <ul className="special-variants">
                  {product.variants.map((variant) => {
                    const label = `${product.name} ${variant.name}`;
                    const gone = unavailable.has(variant.id);
                    const error = gone ? null : lineError(variant.id, product.minQuantity);
                    const quantity = parseQuantity(quantities[variant.id]);
                    const inputId = `qty-${variant.id}`;
                    return (
                      <li
                        key={variant.id}
                        className={`special-variant${gone ? ' unavailable' : ''}`}
                        data-variant-id={variant.id}
                      >
                        <label className="special-variant-text" htmlFor={inputId}>
                          <span className="special-variant-name">{variant.name}</span>
                          <span className="muted small">{formatEur(variant.priceCents)}</span>
                        </label>
                        <QuantityInput
                          id={inputId}
                          label={label}
                          value={quantities[variant.id] ?? ''}
                          minQuantity={product.minQuantity}
                          onChange={(v) => setQuantity(variant.id, v)}
                          onBlur={() =>
                            setTouched((t) => (t.has(variant.id) ? t : new Set(t).add(variant.id)))
                          }
                          invalid={!!error}
                          describedBy={error || gone ? `qty-error-${variant.id}` : undefined}
                          disabled={gone}
                        />
                        {gone ? (
                          <p className="special-variant-note" id={`qty-error-${variant.id}`}>
                            Šiuo metu specialiu užsakymu užsakyti negalima.
                          </p>
                        ) : error ? (
                          <p className="field-error" id={`qty-error-${variant.id}`}>
                            {error}
                          </p>
                        ) : quantity > 0 ? (
                          <p className="special-variant-line muted small">
                            ≈ {formatEur(variant.priceCents * quantity)}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
          <div className="special-estimate" aria-live="polite">
            <p className="cart-total">
              <span>Orientacinė suma</span>
              <strong>{formatEur(totalCents)}</strong>
            </p>
            <p className="muted small">
              {lines.length > 0
                ? `${lines.length} ${plural(lines.length, ['eilutė', 'eilutės', 'eilučių'])}, ${formatPackages(unitCount)}. `
                : 'Dar nieko nepasirinkote. '}
              Galutinę kainą patvirtins pardavėjas.
            </p>
          </div>
        </section>

        <section className="checkout-section" aria-labelledby="special-date-heading">
          <h2 id="special-date-heading">2. Pageidaujama data</h2>
          <div className="field">
            <label htmlFor="field-desiredDate">Kada norėtumėte atsiimti?</label>
            <input
              id="field-desiredDate"
              name="desiredDate"
              type="date"
              min={limits.earliestDate}
              max={limits.latestDate}
              value={values.desiredDate}
              onChange={(e) => setValue('desiredDate', e.target.value)}
              required
              aria-invalid={fieldErrors.desiredDate ? true : undefined}
              aria-describedby={`hint-desiredDate${fieldErrors.desiredDate ? ' error-desiredDate' : ''}`}
            />
            <p className="hint" id="hint-desiredDate">
              Galima rinktis nuo {formatCalendarDay(limits.earliestDate)} iki{' '}
              {formatCalendarDay(limits.latestDate)}
              {pickedDate && !fieldErrors.desiredDate ? (
                <>. Pasirinkta: {formatCalendarDate(pickedDate)}</>
              ) : null}
            </p>
            {fieldErrors.desiredDate ? (
              <p className="field-error" id="error-desiredDate">
                {fieldErrors.desiredDate}
              </p>
            ) : null}
          </div>
        </section>

        <section className="checkout-section" aria-labelledby="special-notes-heading">
          <h2 id="special-notes-heading">3. Pastabos</h2>
          <div className="field">
            <label htmlFor="field-customerNotes">
              Papasakokite apie progą <span className="optional">(nebūtina)</span>
            </label>
            <textarea
              id="field-customerNotes"
              name="customerNotes"
              rows={4}
              maxLength={CUSTOMER_NOTES_MAX}
              placeholder="Pvz., proga, pageidaujamos spalvos, užrašas, alergijos"
              value={values.customerNotes}
              onChange={(e) => setValue('customerNotes', e.target.value)}
              aria-invalid={fieldErrors.customerNotes ? true : undefined}
              aria-describedby={`count-customerNotes${fieldErrors.customerNotes ? ' error-customerNotes' : ''}`}
            />
            <p className="hint char-count" id="count-customerNotes">
              {notesLength} / {CUSTOMER_NOTES_MAX}
            </p>
            {fieldErrors.customerNotes ? (
              <p className="field-error" id="error-customerNotes">
                {fieldErrors.customerNotes}
              </p>
            ) : null}
          </div>
        </section>

        <section className="checkout-section" aria-labelledby="special-contacts-heading">
          <h2 id="special-contacts-heading">4. Jūsų kontaktai</h2>
          <ContactFields
            values={values}
            errors={contactErrors}
            onChange={(name, value) => setValue(name, value)}
          />
        </section>
      </fieldset>

      <div className="checkout-submit">
        {message && !disabled ? (
          <div ref={messageRef} tabIndex={-1} className="alert error" role="alert">
            <p>{message}</p>
          </div>
        ) : null}
        <Turnstile
          ref={turnstile}
          siteKey={turnstileSiteKey}
          onToken={setTurnstileToken}
          showStatus={!done && !disabled}
        />
        <p className="privacy-line">
          Pateikdami užklausą sutinkate su <Link href={TERMS_PATH}>pirkimo taisyklėmis</Link>. Jūsų
          duomenis naudosime tik šiai užklausai įvykdyti ir susisiekti dėl jos.{' '}
          <Link href={PRIVACY_PATH}>Privatumas</Link>
        </p>
        <button
          type="submit"
          className="button primary wide"
          disabled={pending || done || disabled || !requestId || !turnstileToken}
        >
          {done ? 'Užklausa pateikta…' : pending ? 'Pateikiama…' : 'Pateikti užklausą'}
        </button>
        {seller.email || seller.phone ? (
          <p className="allergy-note">
            Klausimų? Susisiekite:{' '}
            {seller.email ? <a href={`mailto:${seller.email}`}>{seller.email}</a> : null}
            {seller.email && seller.phone ? ' · ' : null}
            {seller.phone ? <a href={telHref(seller.phone)}>{formatPhone(seller.phone)}</a> : null}
          </p>
        ) : null}
      </div>
    </form>
  );
}
