'use client';

import {
  type AdminSaleWindowDto,
  centsToInput,
  formatEur,
  formatPickupDate,
  isCalendarDate,
  parseEurToCents,
  PICKUP_DATES_MAX,
  pickupDateBeforeClose,
  type PickupInfo,
  shopToday,
  utcToVilniusLocal,
  vilniusLocalToUtc,
} from '@desert-web/shared';
import Link from 'next/link';
import { type FormEvent, startTransition, useActionState, useRef, useState } from 'react';
import { saveSaleWindowAction } from './actions';
import type { ProductOption, SaleWindowFormState } from './form-state';

interface ItemRow {
  /** React key (stable even after a row is removed). */
  key: string;
  /** An existing window item: the product and variant cannot be changed (the identity is variantId). */
  existing: boolean;
  productId: string;
  variantId: string;
  productLabel: string;
  variantLabel: string;
  price: string;
  quantityTotal: string;
  /** Can be gift-wrapped (shown only when wrapping is enabled in the window). */
  giftWrapAllowed: boolean;
  sold: number;
  ordersCount: number;
}

interface Props {
  /** null: a new window. */
  windowId: string | null;
  initial?: AdminSaleWindowDto;
  products: ProductOption[];
  /** Pickup location and time from settings (for the helper text); null if it could not be loaded. */
  pickup: PickupInfo | null;
}

interface DateRow {
  key: string;
  value: string;
}

const INVALID_PRICE = 'Netinkama kaina (pvz., 12,50)';

function FieldError({ message }: { message?: string }) {
  return message ? <span className="field-error">{message}</span> : null;
}

export function SaleWindowForm({ windowId, initial, products, pickup }: Props) {
  const action = saveSaleWindowAction.bind(null, windowId);
  const [state, dispatch, pending] = useActionState<SaleWindowFormState, FormData>(action, {});
  const keySeq = useRef(0);
  const nextKey = () => `item-${keySeq.current++}`;
  const activeProducts = products.filter((p) => p.isActive);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [opensAt, setOpensAt] = useState(initial ? utcToVilniusLocal(initial.opensAt) : '');
  const [closesAt, setClosesAt] = useState(initial ? utcToVilniusLocal(initial.closesAt) : '');
  // A new window gets one empty day right away (it cannot be published without a day).
  // eslint-disable-next-line react-hooks/refs -- row key counter; the lazy initializer runs only on the first render
  const [pickupDates, setPickupDates] = useState<DateRow[]>(() => {
    const dates = initial?.pickupDates ?? [];
    return (dates.length > 0 ? dates : ['']).map((value) => ({ key: nextKey(), value }));
  });
  const [giftWrapEnabled, setGiftWrapEnabled] = useState(initial?.giftWrap.enabled ?? false);
  const [giftWrapPrice, setGiftWrapPrice] = useState(
    initial && initial.giftWrap.priceCents > 0 ? centsToInput(initial.giftWrap.priceCents) : '',
  );

  const emptyRow = (): ItemRow => ({
    key: nextKey(),
    existing: false,
    productId: '',
    variantId: '',
    productLabel: '',
    variantLabel: '',
    price: '',
    quantityTotal: '',
    giftWrapAllowed: true,
    sold: 0,
    ordersCount: 0,
  });
  // eslint-disable-next-line react-hooks/refs -- row key counter; the lazy initializer runs only on the first render
  const [items, setItems] = useState<ItemRow[]>(() =>
    initial
      ? initial.items.map((i) => ({
          key: nextKey(),
          existing: true,
          productId: i.productId,
          variantId: i.variantId,
          productLabel: i.productActive ? i.productName : `${i.productName} (archyvuotas)`,
          variantLabel: i.variantName,
          price: centsToInput(i.priceCents),
          quantityTotal: String(i.quantityTotal),
          giftWrapAllowed: i.giftWrapAllowed,
          sold: i.sold,
          ordersCount: i.ordersCount,
        }))
      : [emptyRow()],
  );

  // Server errors apply until the next save, but the error of a changed row is hidden
  // (otherwise, e.g., "Ši prekė lange jau yra" would stay even after picking another product).
  const [errorsState, setErrorsState] = useState(state);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  if (errorsState !== state) {
    setErrorsState(state);
    setDismissed(new Set());
  }
  const errors = Object.fromEntries(
    Object.entries(state.fieldErrors ?? {}).filter(([k]) => !dismissed.has(k)),
  );
  const dismiss = (...keys: string[]) => setDismissed((prev) => new Set([...prev, ...keys]));

  const usedVariants = new Set(items.map((i) => i.variantId).filter(Boolean));
  /** The variant is already in another row. */
  const usedElsewhere = (row: ItemRow, variantId: string) =>
    variantId !== row.variantId && usedVariants.has(variantId);

  function updateItem(key: string, patch: Partial<ItemRow>) {
    setItems((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function selectProduct(row: ItemRow, index: number, productId: string) {
    const product = activeProducts.find((p) => p.id === productId);
    // The only variant not used yet is selected right away.
    const free = product?.variants.filter((v) => !usedElsewhere(row, v.id)) ?? [];
    const only = free.length === 1 ? free[0] : undefined;
    updateItem(row.key, {
      productId,
      variantId: only?.id ?? '',
      price: only ? centsToInput(only.priceCents) : row.price,
    });
    dismiss(`items.${index}.variantId`, `items.${index}.priceCents`);
  }

  function selectVariant(row: ItemRow, index: number, variantId: string) {
    const variant = activeProducts
      .find((p) => p.id === row.productId)
      ?.variants.find((v) => v.id === variantId);
    // The price is filled with the variant's base price; it can be changed.
    updateItem(row.key, {
      variantId,
      price: variant ? centsToInput(variant.priceCents) : row.price,
    });
    dismiss(`items.${index}.variantId`, `items.${index}.priceCents`);
  }

  function removeItem(key: string) {
    setItems((rows) => rows.filter((r) => r.key !== key));
    // Row errors are tied to an index, which shifts after a removal.
    dismiss(...Object.keys(state.fieldErrors ?? {}).filter((k) => k.startsWith('items.')));
  }

  // Controlled fields + a manual dispatch: React does not reset the form, so the input stays after an error.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  }

  const giftWrapPriceError =
    giftWrapEnabled && giftWrapPrice.trim() !== '' && parseEurToCents(giftWrapPrice) === null
      ? 'Netinkama kaina (pvz., 2,00)'
      : errors['giftWrap.priceCents'];
  const giftWrapPriceCents = parseEurToCents(giftWrapPrice);

  // The closing day (Vilnius calendar): earlier pickup days are not valid.
  const closesUtc = closesAt ? vilniusLocalToUtc(closesAt) : null;
  const closeDay = closesUtc ? shopToday(closesUtc) : undefined;
  const dateError = (row: DateRow, index: number): string | undefined => {
    const server = errors[`pickupDates.${index}`];
    if (server) return server;
    if (!isCalendarDate(row.value) || !closesUtc) return undefined;
    if (pickupDateBeforeClose([row.value], closesUtc)) {
      return 'Atsiėmimo diena negali būti ankstesnė už lango uždarymo dieną.';
    }
    if (pickupDates.some((other, i) => i < index && other.value === row.value)) {
      return 'Ši diena jau pridėta';
    }
    return undefined;
  };
  const updateDate = (key: string, value: string) => {
    setPickupDates((rows) => rows.map((r) => (r.key === key ? { ...r, value } : r)));
    dismiss('pickupDates', ...Object.keys(errors).filter((k) => k.startsWith('pickupDates.')));
  };

  return (
    <form className="form window-form" onSubmit={onSubmit} noValidate>
      {state.error ? (
        <div className="alert error" role="alert">
          <p>{state.error}</p>
        </div>
      ) : null}

      <fieldset>
        <legend>Langas</legend>
        <label>
          Pavadinimas
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="pvz., Kalėdinis pardavimas"
            aria-invalid={Boolean(errors.title)}
          />
          <FieldError message={errors.title} />
        </label>
        <div className="grid-2">
          <label>
            Atidaroma
            <input
              type="datetime-local"
              name="opensAt"
              value={opensAt}
              onChange={(e) => setOpensAt(e.target.value)}
              aria-invalid={Boolean(errors.opensAt)}
            />
            <FieldError message={errors.opensAt} />
          </label>
          <label>
            Uždaroma
            <input
              type="datetime-local"
              name="closesAt"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
              aria-invalid={Boolean(errors.closesAt)}
            />
            <FieldError message={errors.closesAt} />
          </label>
        </div>
        <p className="hint">
          Laikas visada nurodomas Lietuvos laiku (Europe/Vilnius), nepriklausomai nuo tavo
          kompiuterio laiko juostos. Užsakymai priimami nuo atidarymo iki uždarymo.
        </p>
      </fieldset>
      {/* For now only pickup (location and time are in settings): delivery stays in the data
          model, but disabled. */}
      <FieldError message={errors.fulfillment} />

      <fieldset>
        <legend>Atsiėmimo dienos</legend>
        <p className="hint" id="pickup-dates-hint">
          Kurią dieną (ar dienas) pirkėjai atsiims užsakymus. Kai dienų kelios, pirkėjas pasirenka
          vieną. Atsiėmimo laikas ir vieta – nustatymuose
          {pickup ? ` (${pickup.hours}, ${pickup.location})` : ''}.{' '}
          <Link href="/settings#pickup">Keisti nustatymuose</Link>
        </p>
        <ul className="pickup-date-rows">
          {pickupDates.map((row, index) => {
            const message = dateError(row, index);
            return (
              <li key={row.key} className="pickup-date-row">
                <label>
                  <span className="visually-hidden">Atsiėmimo diena {index + 1}</span>
                  <input
                    type="date"
                    name="pickupDates"
                    value={row.value}
                    min={closeDay}
                    onChange={(e) => updateDate(row.key, e.target.value)}
                    aria-invalid={Boolean(message)}
                    aria-describedby="pickup-dates-hint"
                  />
                </label>
                <span className="muted small pickup-date-weekday">
                  {isCalendarDate(row.value) ? formatPickupDate(row.value) : ''}
                </span>
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => {
                    setPickupDates((rows) => rows.filter((r) => r.key !== row.key));
                    dismiss(
                      'pickupDates',
                      ...Object.keys(errors).filter((k) => k.startsWith('pickupDates.')),
                    );
                  }}
                  aria-label={`Pašalinti atsiėmimo dieną ${index + 1}`}
                >
                  Pašalinti
                </button>
                <FieldError message={message} />
              </li>
            );
          })}
        </ul>
        <FieldError message={errors.pickupDates} />
        {pickupDates.length < PICKUP_DATES_MAX ? (
          <div>
            <button
              type="button"
              className="button secondary small"
              onClick={() => setPickupDates((rows) => [...rows, { key: nextKey(), value: '' }])}
            >
              + Pridėti dieną
            </button>
          </div>
        ) : (
          <p className="hint">Daugiausia {PICKUP_DATES_MAX} atsiėmimo dienos.</p>
        )}
        {pickupDates.every((r) => !r.value) ? (
          <p className="hint">Be atsiėmimo dienos langą galima išsaugoti tik kaip juodraštį.</p>
        ) : null}
      </fieldset>

      <fieldset>
        <legend>Dovanų pakavimas</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            name="giftWrap.enabled"
            checked={giftWrapEnabled}
            onChange={(e) => {
              setGiftWrapEnabled(e.target.checked);
              dismiss('giftWrap.priceCents');
            }}
          />
          Leisti supakuoti kaip dovaną
        </label>
        {giftWrapEnabled ? (
          <>
            <label className="narrow">
              Kaina už pakuotę, €
              <input
                name="giftWrap.price"
                value={giftWrapPrice}
                onChange={(e) => {
                  setGiftWrapPrice(e.target.value);
                  dismiss('giftWrap.priceCents');
                }}
                inputMode="decimal"
                placeholder="2,00"
                aria-invalid={Boolean(giftWrapPriceError)}
                aria-describedby="gift-wrap-hint"
              />
              <FieldError message={giftWrapPriceError} />
            </label>
            <p className="hint" id="gift-wrap-hint">
              {giftWrapPriceCents && giftWrapPriceCents > 0
                ? `Pirkėjas mokės ${formatEur(giftWrapPriceCents)} už kiekvieną dovanų pakuotę. `
                : 'Pirkėjas mokės šią sumą už kiekvieną dovanų pakuotę. '}
              Kurias prekes galima pakuoti, pažymėk prekių lentelėje. Pakeitimai galioja tik
              naujiems užsakymams.
            </p>
          </>
        ) : (
          // When disabled the price is not lost: it is saved so it does not have to be re-entered when enabled again.
          <input type="hidden" name="giftWrap.price" value={giftWrapPrice} />
        )}
      </fieldset>

      <fieldset>
        <legend>Prekės</legend>
        <div className="table-wrap">
          <table className="table items-table">
            <thead>
              <tr>
                <th scope="col">Prekė</th>
                <th scope="col">Kaina, €</th>
                <th scope="col">Kiekis pardavimui</th>
                {giftWrapEnabled ? <th scope="col">Dovana</th> : null}
                <th scope="col">Išimti</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, i) => {
                const product = activeProducts.find((p) => p.id === row.productId);
                const priceError =
                  row.price.trim() !== '' && parseEurToCents(row.price) === null
                    ? INVALID_PRICE
                    : errors[`items.${i}.priceCents`];
                const qty = Number(row.quantityTotal);
                const belowSold =
                  row.existing &&
                  row.quantityTotal !== '' &&
                  Number.isInteger(qty) &&
                  qty < row.sold
                    ? `Ne mažiau nei parduota (${row.sold})`
                    : undefined;
                const prefix = `items.${i}`;
                return (
                  <tr key={row.key}>
                    <td className="item-cell">
                      {/* The row's label: a disabled select is not included in FormData. */}
                      <input type="hidden" name={`${prefix}.row`} value="1" />
                      <input
                        type="hidden"
                        name={`${prefix}.giftWrapAllowed`}
                        value={row.giftWrapAllowed ? '1' : '0'}
                      />
                      {row.existing ? (
                        <>
                          <input type="hidden" name={`${prefix}.productId`} value={row.productId} />
                          <input type="hidden" name={`${prefix}.variantId`} value={row.variantId} />
                          <span className="strong">{row.productLabel}</span>
                          <span className="muted small">{row.variantLabel}</span>
                        </>
                      ) : (
                        <>
                          <select
                            name={`${prefix}.productId`}
                            value={row.productId}
                            onChange={(e) => selectProduct(row, i, e.target.value)}
                            aria-label="Produktas"
                          >
                            <option value="">Pasirink produktą…</option>
                            {activeProducts.map((p) => {
                              const full =
                                p.id !== row.productId &&
                                p.variants.every((v) => usedElsewhere(row, v.id));
                              return (
                                <option key={p.id} value={p.id} disabled={full}>
                                  {full ? `${p.name} (jau lange)` : p.name}
                                </option>
                              );
                            })}
                          </select>
                          <select
                            name={`${prefix}.variantId`}
                            value={row.variantId}
                            onChange={(e) => selectVariant(row, i, e.target.value)}
                            disabled={!product}
                            aria-label="Variantas"
                            aria-invalid={Boolean(errors[`${prefix}.variantId`])}
                          >
                            <option value="">Variantas…</option>
                            {product?.variants.map((v) => (
                              <option key={v.id} value={v.id} disabled={usedElsewhere(row, v.id)}>
                                {usedElsewhere(row, v.id) ? `${v.name} (jau lange)` : v.name}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                      <FieldError message={errors[`${prefix}.variantId`]} />
                    </td>
                    <td>
                      <input
                        name={`${prefix}.price`}
                        value={row.price}
                        onChange={(e) => updateItem(row.key, { price: e.target.value })}
                        inputMode="decimal"
                        placeholder="12,50"
                        className="input-price"
                        aria-label="Kaina"
                        aria-invalid={Boolean(priceError)}
                      />
                      <FieldError message={priceError} />
                    </td>
                    <td>
                      <input
                        name={`${prefix}.quantityTotal`}
                        value={row.quantityTotal}
                        onChange={(e) => updateItem(row.key, { quantityTotal: e.target.value })}
                        inputMode="numeric"
                        className="input-number"
                        aria-label="Kiekis pardavimui"
                        aria-describedby="quantity-hint"
                        aria-invalid={Boolean(errors[`${prefix}.quantityTotal`] ?? belowSold)}
                      />
                      {row.existing ? (
                        <span className="muted small">
                          Parduota: {row.sold}
                          {row.sold > 0 ? ` · min. ${row.sold}` : ''}
                        </span>
                      ) : null}
                      <FieldError message={errors[`${prefix}.quantityTotal`] ?? belowSold} />
                    </td>
                    {giftWrapEnabled ? (
                      <td>
                        <label className="checkbox gift-wrap-allowed">
                          <input
                            type="checkbox"
                            checked={row.giftWrapAllowed}
                            onChange={(e) =>
                              updateItem(row.key, { giftWrapAllowed: e.target.checked })
                            }
                          />
                          Galima supakuoti kaip dovaną
                        </label>
                      </td>
                    ) : null}
                    <td className="actions">
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => removeItem(row.key)}
                        disabled={row.ordersCount > 0 || items.length === 1}
                        title={
                          row.ordersCount > 0
                            ? 'Šią prekę jau užsakė pirkėjai. Vietoj išėmimo nustatyk kiekį lygų parduotam.'
                            : undefined
                        }
                      >
                        Išimti
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <FieldError message={errors.items} />
        <p className="hint" id="quantity-hint">
          Kiekis pardavimui – kiek pasirinktų pakuočių (pvz. 12 vnt. dėžučių) parduosi šiame lange.
          Kai jos baigiasi, prekė rodoma kaip išparduota.
        </p>
        {items.some((r) => r.ordersCount > 0) ? (
          <p className="hint">
            Užsakytų prekių išimti negalima: vietoj to nustatyk jų kiekį lygų parduotam.
          </p>
        ) : null}
        <div>
          <button
            type="button"
            className="button secondary small"
            onClick={() => setItems((rows) => [...rows, emptyRow()])}
            disabled={activeProducts.length === 0}
          >
            + Pridėti prekę
          </button>
          {activeProducts.length === 0 ? (
            <span className="hint"> Pirmiau sukurk bent vieną aktyvų produktą.</span>
          ) : null}
        </div>
      </fieldset>

      <div className="form-actions">
        <button type="submit" className="button" disabled={pending}>
          {pending ? 'Saugoma…' : windowId ? 'Išsaugoti' : 'Sukurti juodraštį'}
        </button>
        <Link
          href={windowId ? `/sale-windows/${windowId}` : '/sale-windows'}
          className="button secondary"
        >
          Atšaukti
        </Link>
      </div>
    </form>
  );
}
