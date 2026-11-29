'use client';

import {
  canGiftWrap,
  formatEur,
  formatPackages,
  formatPhone,
  formatPickupDate,
  formatPickupSummary,
  PAYMENT_TEXT,
  type PickupInfo,
  type PublicSaleWindowDto,
  type SellerDetails,
  telHref,
} from '@desert-web/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type RefObject,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AllergenLine } from '@/components/allergens';
import { ContactFields } from '@/components/contact-fields';
import { ProductImage } from '@/components/product-image';
import { Stepper } from '@/components/stepper';
import { preloadTurnstile, Turnstile, type TurnstileHandle } from '@/components/turnstile';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/legal';
import { adjustCart, giftWrapQuantityOf, maxQuantity, removeGiftWrap } from '@/lib/cart-logic';
import { clearCart, useCart } from '@/lib/cart-store';
import { formatDateTime } from '@/lib/format';
import { rememberLastProduct } from '@/lib/last-product';
import { forgetRequestId, getRequestId, resetRequestId } from '@/lib/request-id';
import { placeOrderAction } from './actions';
import type { CheckoutField, CheckoutState } from './checkout-state';
import { GiftWrapControl } from './gift-wrap-control';
import { SelectedProduct } from './selected-product';
import { KeepTogether } from '@/components/keep-together';

const INITIAL: CheckoutState = { status: 'idle' };

type Values = Record<CheckoutField, string>;

export function CheckoutForm({
  saleWindow: initialWindow,
  backHref,
  selectedVariantId,
  turnstileSiteKey,
  seller,
  pickup,
}: {
  saleWindow: PublicSaleWindowDto;
  /** The items page of this window. */
  backHref: string;
  /** The item the customer opened from a card (`?preke=`, already checked to be in the window). */
  selectedVariantId: string | null;
  /** Cloudflare Turnstile site key (NEXT_TURNSTILE_SITE_KEY, see lib/env.ts). */
  turnstileSiteKey: string;
  /** Seller contacts (from admin settings). */
  seller: Pick<SellerDetails, 'email' | 'phone'>;
  /** Pickup location and time (from admin settings, shared by all windows). */
  pickup: PickupInfo;
}) {
  const router = useRouter();
  const [saleWindow, setSaleWindow] = useState(initialWindow);
  const cart = useCart(saleWindow);
  const [state, dispatch, pending] = useActionState(placeOrderAction, INITIAL);
  const [values, setValues] = useState<Values>({
    name: '',
    email: '',
    phone: '',
    notes: '',
    pickupDate: '',
  });
  /** Browser check: in a multi-day window no day is selected. */
  const [pickupDateMissing, setPickupDateMissing] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [cartChanges, setCartChanges] = useState<string[]>([]);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  const submitting = useRef(false);
  const handled = useRef<CheckoutState>(INITIAL);
  const messageRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLElement>(null);

  // We start loading Turnstile api.js right away, even before loading the cart and showing the form.
  useEffect(preloadTurnstile, []);

  // The displayed item (SelectedProduct): the cart bar on the items list will return exactly to it.
  const shownVariantId = saleWindow.items.find((i) => i.variantId === selectedVariantId)?.variantId;
  useEffect(() => {
    if (shownVariantId) rememberLastProduct(saleWindow.id, shownVariantId);
  }, [saleWindow.id, shownVariantId]);

  // One ID for the whole submission attempt (and retries), see request-id.ts.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is available only after hydration
    setRequestId(getRequestId(saleWindow.id));
  }, [saleWindow.id]);

  // Server Action result: each new state is handled once.
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    submitting.current = false;

    // The Turnstile token is single-use: a new one is needed after every failed attempt.
    if (state.status !== 'success') turnstile.current?.reset();

    switch (state.status) {
      case 'success':
        clearCart(state.windowId);
        forgetRequestId(state.windowId);
        router.replace(`/uzsakymas/${state.accessToken}`);
        return;
      case 'stock': {
        const adjusted = adjustCart(cart.lines, state.window, state.problems);
        cart.replace(adjusted.lines);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to a new Server Action result (handled once)
        setSaleWindow(state.window);
        setCartChanges(adjusted.changes.length > 0 ? adjusted.changes : [state.message]);
        break;
      }
      case 'gift-wrap': {
        const adjusted = removeGiftWrap(cart.lines, state.window, state.variantIds);
        cart.replace(adjusted.lines);
        setSaleWindow(state.window);
        setCartChanges(adjusted.changes.length > 0 ? adjusted.changes : [state.message]);
        break;
      }
      case 'error':
        if (state.resetRequestId) setRequestId(resetRequestId(saleWindow.id));
        if (state.window) {
          setSaleWindow(state.window);
          // The selected day may be gone: the customer picks from the new ones.
          if (!(state.window.pickupDates ?? []).includes(values.pickupDate)) {
            setValues((v) => ({ ...v, pickupDate: '' }));
          }
        }
        break;
    }

    // Focus: the first invalid field, otherwise the notice.
    requestAnimationFrame(() => {
      const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      (invalid ?? messageRef.current)?.focus();
    });
  }, [state, cart, router, saleWindow.id, values.pickupDate]);

  const closed = state.status === 'closed';
  const done = state.status === 'success';
  const fieldErrors = state.status === 'error' ? (state.fieldErrors ?? {}) : {};

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const items = new Map(saleWindow.items.map((i) => [i.variantId, i]));
    if (pending || submitting.current || done || closed || !requestId || !turnstileToken) return;
    if (cart.lines.length === 0) return;
    // Several pickup days: we do not submit without a choice (the API would reject it anyway).
    if (pickupDates.length > 1 && !pickupDates.includes(values.pickupDate)) {
      setPickupDateMissing(true);
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('input[name="pickupDate"]')?.focus(),
      );
      return;
    }
    submitting.current = true;
    setCartChanges([]);
    const formData = new FormData(event.currentTarget);
    formData.set('turnstileToken', turnstileToken);
    formData.set(
      'items',
      JSON.stringify(
        cart.lines.map((l) => {
          const giftWrapQuantity = canGiftWrap(saleWindow, items.get(l.variantId))
            ? giftWrapQuantityOf(l)
            : 0;
          return {
            variantId: l.variantId,
            quantity: l.quantity,
            ...(giftWrapQuantity > 0 ? { giftWrapQuantity } : {}),
          };
        }),
      ),
    );
    startTransition(() => dispatch(formData));
  }

  // Name, email and phone: ContactFields; only the notes here.
  const field = (name: CheckoutField) => ({
    id: `field-${name}`,
    name,
    value: values[name],
    onChange: (e: { target: { value: string } }) =>
      setValues((v) => ({ ...v, [name]: e.target.value })),
    'aria-invalid': fieldErrors[name] ? true : undefined,
    'aria-describedby': fieldErrors[name] ? `error-${name}` : undefined,
  });

  const fieldError = (name: CheckoutField) =>
    fieldErrors[name] ? (
      <p className="field-error" id={`error-${name}`}>
        {fieldErrors[name]}
      </p>
    ) : null;

  useStickyTop(summaryRef, cart.ready);

  const pickupDates = saleWindow.pickupDates ?? [];
  const pickupDateError = pickupDateMissing
    ? 'Pasirinkite atsiėmimo dieną.'
    : fieldErrors.pickupDate;

  if (!cart.ready) {
    return <p className="muted">Įkeliamas krepšelis…</p>;
  }

  const items = new Map(saleWindow.items.map((i) => [i.variantId, i]));
  // While the cart is empty, the contact fields are visible but locked (entered values stay).
  const empty = cart.lines.length === 0 && !done;
  // The selected item is taken from the current window: after a stock error the window is refreshed.
  const selected = selectedVariantId ? items.get(selectedVariantId) : undefined;
  const variants = selected
    ? saleWindow.items.filter((i) => i.productId === selected.productId)
    : [];

  return (
    <form ref={formRef} className="checkout" onSubmit={onSubmit} noValidate>
      <input type="hidden" name="saleWindowId" value={saleWindow.id} />
      <input type="hidden" name="clientRequestId" value={requestId ?? ''} />

      {selected ? (
        <SelectedProduct
          variants={variants}
          giftWrapAvailable={saleWindow.giftWrap !== null}
          selectedVariantId={selected.variantId}
          quantityOf={cart.quantityOf}
          setQuantity={cart.setQuantity}
          backHref={backHref}
        />
      ) : null}

      {/* On a wide screen the right column (sticky), on a narrow one right after the item. */}
      <aside ref={summaryRef} className="checkout-summary" aria-labelledby="cart-heading">
        <section className="checkout-section cart-summary">
          <h2 id="cart-heading">Jūsų krepšelis</h2>
          {cart.loadChanges.length > 0 ? (
            <CartChanges changes={cart.loadChanges} retry={false} />
          ) : null}
          {cartChanges.length > 0 ? (
            <div ref={messageRef} tabIndex={-1}>
              <CartChanges changes={cartChanges} />
            </div>
          ) : null}
          {empty ? (
            <div className="empty-cart">
              <p>Krepšelis tuščias.</p>
              {selected ? null : (
                <p>
                  <Link href={backHref} className="button primary">
                    Rinktis desertus
                  </Link>
                </p>
              )}
            </div>
          ) : null}
          <ul className="cart-lines" hidden={cart.lines.length === 0}>
            {cart.lines.map((line) => {
              const item = items.get(line.variantId);
              if (!item) return null;
              const giftWrap = canGiftWrap(saleWindow, item) ? saleWindow.giftWrap : null;
              return (
                <li key={line.variantId} className="cart-line">
                  <ProductImage image={item.images[0]} alt="" eager={false} priority={false} />
                  <div className="cart-line-body">
                    <p className="cart-line-name">
                      {item.productName}
                      <span className="muted"> {item.variantName}</span>
                    </p>
                    <p className="muted small">
                      {line.quantity} × {formatEur(item.priceCents)}
                    </p>
                    <div className="cart-line-controls">
                      <Stepper
                        label={line.label}
                        value={line.quantity}
                        max={maxQuantity(item)}
                        onChange={(q) => cart.setQuantity(line.variantId, q)}
                      />
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => cart.setQuantity(line.variantId, 0)}
                        aria-label={`Pašalinti: ${line.label}`}
                      >
                        Pašalinti
                      </button>
                    </div>
                    <AllergenLine allergens={item.allergens} />
                  </div>
                  <p className="cart-line-total">{formatEur(item.priceCents * line.quantity)}</p>
                  {/* A separate line after the item (across the text and the amount), so it is not cramped on a phone. */}
                  {giftWrap ? (
                    <GiftWrapControl
                      label={line.label}
                      quantity={line.quantity}
                      giftWrapQuantity={giftWrapQuantityOf(line)}
                      priceCents={giftWrap.priceCents}
                      onChange={(g) => cart.setGiftWrap(line.variantId, g)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
          {empty ? null : (
            <>
              {cart.totals.giftWrapCount > 0 ? (
                <dl className="cart-subtotals">
                  <div>
                    <dt>Prekės</dt>
                    <dd>{formatEur(cart.totals.itemsCents)}</dd>
                  </div>
                  <div>
                    <dt>Dovanų pakavimas ({formatPackages(cart.totals.giftWrapCount)})</dt>
                    <dd>{formatEur(cart.totals.giftWrapCents)}</dd>
                  </div>
                </dl>
              ) : null}
              <p className="cart-total">
                <span>Iš viso</span>
                <strong>{formatEur(cart.totalCents)}</strong>
              </p>
            </>
          )}
          <CheckoutFacts
            saleWindow={saleWindow}
            pickup={pickup}
            selectedDate={pickupDates.includes(values.pickupDate) ? values.pickupDate : null}
          />
          {empty && !selected ? null : (
            <p className="allergy-note">
              {/* The note is always shown; contacts only when filled in (empty fields are skipped). */}
              {seller.email || seller.phone ? (
                <>
                  Jei turite alergijų ar klausimų dėl sudėties, prieš užsakydami susisiekite:{' '}
                  {seller.email ? <a href={`mailto:${seller.email}`}>{seller.email}</a> : null}
                  {seller.email && seller.phone ? ' · ' : null}
                  {seller.phone ? (
                    <a href={telHref(seller.phone)}>{formatPhone(seller.phone)}</a>
                  ) : null}
                </>
              ) : (
                'Jei turite alergijų ar klausimų dėl sudėties, prieš užsakydami susisiekite su mumis.'
              )}
            </p>
          )}
        </section>
      </aside>

      <div className="checkout-main">
        {empty ? (
          <p className="alert info locked-note" id="contacts-locked">
            Pirmiausia pasirinkite kiekį – tada galėsite įvesti savo duomenis.
          </p>
        ) : null}
        {pickupDates.length > 1 ? (
          <fieldset
            className={`checkout-section pickup-choice${empty ? ' locked' : ''}`}
            disabled={done || empty}
            aria-describedby={pickupDateError ? 'error-pickupDate' : undefined}
          >
            <legend>
              <h2>Atsiėmimo diena</h2>
            </legend>
            <p className="muted small">
              Atsiėmimas {pickup.hours}, {pickup.location}.
            </p>
            <div className="pickup-options">
              {pickupDates.map((d) => (
                <label key={d} className="pickup-option">
                  <input
                    type="radio"
                    name="pickupDate"
                    value={d}
                    checked={values.pickupDate === d}
                    onChange={() => {
                      setValues((v) => ({ ...v, pickupDate: d }));
                      setPickupDateMissing(false);
                    }}
                    required
                  />
                  <span>{formatPickupDate(d)}</span>
                </label>
              ))}
            </div>
            {pickupDateError ? (
              <p className="field-error" id="error-pickupDate" role="alert">
                {pickupDateError}
              </p>
            ) : null}
          </fieldset>
        ) : null}
        <fieldset
          className={`checkout-section${empty ? ' locked' : ''}`}
          disabled={done || empty}
          aria-describedby={empty ? 'contacts-locked' : undefined}
        >
          <legend>
            <h2>Jūsų kontaktai</h2>
          </legend>
          <ContactFields
            values={values}
            errors={fieldErrors}
            onChange={(name, value) => setValues((v) => ({ ...v, [name]: value }))}
          />
          <div className="field">
            <label htmlFor="field-notes">
              Pastabos <span className="optional">(nebūtina)</span>
            </label>
            <textarea {...field('notes')} rows={3} maxLength={1000} />
            {fieldError('notes')}
          </div>
        </fieldset>

        <div className="checkout-submit">
          {state.status === 'error' || state.status === 'closed' ? (
            <div
              ref={cartChanges.length > 0 ? undefined : messageRef}
              tabIndex={-1}
              className="alert error"
              role="alert"
            >
              <p>{state.message}</p>
              {closed ? (
                <p>
                  <Link href={backHref}>Grįžti į parduotuvę</Link>
                </p>
              ) : null}
            </div>
          ) : null}
          <Turnstile
            ref={turnstile}
            siteKey={turnstileSiteKey}
            onToken={setTurnstileToken}
            showStatus={!done && !closed}
          />
          <p className="privacy-line">
            Užsakydami sutinkate su <Link href={TERMS_PATH}>pirkimo taisyklėmis</Link>. Jūsų
            duomenis naudosime tik šiam užsakymui įvykdyti ir susisiekti dėl atsiėmimo.{' '}
            <Link href={PRIVACY_PATH}>Privatumas</Link>
          </p>
          <button
            type="submit"
            className="button primary wide"
            disabled={pending || done || closed || empty || !requestId || !turnstileToken}
          >
            {done
              ? 'Užsakymas pateiktas…'
              : pending
                ? 'Pateikiama…'
                : empty
                  ? 'Užsakyti'
                  : `Užsakyti už ${formatEur(cart.totalCents)}`}
          </button>
        </div>
      </div>
    </form>
  );
}

/** Distance from the top of the screen for the sticky cart (like 1.5rem in CSS). */
const STICKY_GAP_REM = 1.5;

/**
 * On a wide screen the cart is `position: sticky`. If it is taller than the screen, `top` becomes
 * negative (--summary-top) so it sticks by its bottom: the total and pickup stay visible, and
 * the top is revealed when scrolling back. On a narrow screen the variable is not used (see globals.css).
 */
function useStickyTop(ref: RefObject<HTMLElement | null>, ready: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const gap = STICKY_GAP_REM * rem;
      const top = Math.min(gap, window.innerHeight - el.offsetHeight - gap);
      el.style.setProperty('--summary-top', `${Math.round(top)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [ref, ready]);
}

/** Pickup, payment and the window end (in shop time) under the cart total. */
function CheckoutFacts({
  saleWindow,
  pickup,
  selectedDate,
}: {
  saleWindow: PublicSaleWindowDto;
  pickup: PickupInfo;
  /** The selected day (when the window has several); null: not selected yet. */
  selectedDate: string | null;
}) {
  const dates = saleWindow.pickupDates ?? [];
  return (
    <ul className="checkout-facts">
      <li>
        <strong>Atsiėmimas:</strong>{' '}
        <KeepTogether
          text={formatPickupSummary(selectedDate ? [selectedDate] : dates, pickup)}
          parts={[pickup.hours]}
        />
      </li>
      <li>{PAYMENT_TEXT}</li>
      <li>Užsakymai priimami iki {formatDateTime(saleWindow.closesAt)}</li>
    </ul>
  );
}

function CartChanges({ changes, retry = true }: { changes: string[]; retry?: boolean }) {
  return (
    <div className="alert warning" role="status">
      <p className="alert-title">Krepšelis pakeistas:</p>
      <ul>
        {changes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {retry ? (
        <p className="small">Patikrinkite krepšelį ir pateikite užsakymą dar kartą.</p>
      ) : null}
    </div>
  );
}
