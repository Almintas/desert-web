'use client';

import {
  ALLERGEN_FORM_ORDER,
  ALLERGEN_LABELS,
  ALLERGEN_OFFICIAL_NAMES,
  type AllergenCode,
  centsToInput,
  COMMON_ALLERGEN_COUNT,
  migrateAllergens,
  PRODUCT_IMAGE_ACCEPT,
  PRODUCT_IMAGE_MAX_COUNT,
  parseEurToCents,
  productTextWarnings,
} from '@desert-web/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type ChangeEvent,
  type FormEvent,
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { saveProductAction } from './actions';
import { FIELD, type ProductFormInitial, type ProductFormState } from './form-state';
import { attachImageAction, getUploadSignatureAction } from './image-actions';
import { imageFileError, MAX_MB, UploadError, uploadToCloudinary } from './image-upload';

interface VariantRow {
  /** React key (stable even after a row is removed). */
  key: string;
  /** The existing variant ID; empty for new ones. */
  id: string;
  name: string;
  price: string;
}

/** An image selected for a new product but not uploaded yet. */
interface PendingImage {
  key: string;
  file: File;
  /** blob: URL for the preview (browsers often do not show HEIC, then only the name is shown). */
  previewUrl: string;
}

/** Image upload after the product is created. */
interface UploadPhase {
  /** Which image is being uploaded (from 1). */
  current: number;
  total: number;
  percent: number;
}

interface Props {
  /** null: a new product. */
  productId: string | null;
  initial?: ProductFormInitial;
  categories: string[];
}

const INVALID_PRICE = 'Netinkama kaina (pvz., 12,50)';

function FieldError({ message, id }: { message?: string; id?: string }) {
  return message ? (
    <span className="field-error" id={id}>
      {message}
    </span>
  ) : null;
}

/** Non-blocking spelling warnings (productTextWarnings): the value is not changed. */
function TextWarnings({ value }: { value: string }) {
  const warnings = productTextWarnings(value);
  if (warnings.length === 0) return null;
  return (
    <span className="field-warning" role="status">
      {warnings.join(' ')}
    </span>
  );
}

const COMMON_ALLERGENS = ALLERGEN_FORM_ORDER.slice(0, COMMON_ALLERGEN_COUNT);
const OTHER_ALLERGENS = ALLERGEN_FORM_ORDER.slice(COMMON_ALLERGEN_COUNT);

export function ProductForm({ productId, initial, categories }: Props) {
  const action = saveProductAction.bind(null, productId);
  const [state, dispatch, pending] = useActionState<ProductFormState, FormData>(action, {});
  const keySeq = useRef(0);
  const nextKey = () => `row-${keySeq.current++}`;
  const uid = useId();
  const router = useRouter();
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  // Old free-text allergens: recognized ones are checked right away, others are shown in a warning.
  const legacy = migrateAllergens(initial?.allergens ?? []);
  const [allergens, setAllergens] = useState<ReadonlySet<AllergenCode>>(
    () =>
      new Set(
        legacy.result.filter((v): v is AllergenCode =>
          ALLERGEN_FORM_ORDER.includes(v as AllergenCode),
        ),
      ),
  );
  const toggleAllergen = (code: AllergenCode, on: boolean) =>
    setAllergens((set) => {
      const next = new Set(set);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });
  const allergenBox = (code: AllergenCode) => (
    <label key={code} className="checkbox" title={ALLERGEN_OFFICIAL_NAMES[code]}>
      <input
        type="checkbox"
        name={FIELD.allergens}
        value={code}
        checked={allergens.has(code)}
        onChange={(e) => toggleAllergen(code, e.target.checked)}
      />
      {ALLERGEN_LABELS[code]}
    </label>
  );
  // eslint-disable-next-line react-hooks/refs -- row key counter; the lazy initializer runs only on the first render
  const [variants, setVariants] = useState<VariantRow[]>(() =>
    initial
      ? initial.variants.map((v) => ({
          key: nextKey(),
          id: v.id,
          name: v.name,
          price: centsToInput(v.priceCents),
        }))
      : [{ key: nextKey(), id: '', name: '', price: '' }],
  );
  const [specialEnabled, setSpecialEnabled] = useState(initial?.specialOrder.enabled ?? false);
  const [minQuantity, setMinQuantity] = useState(String(initial?.specialOrder.minQuantity ?? 1));
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [imageErrors, setImageErrors] = useState<string[]>([]);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase | null>(null);
  const uploadStarted = useRef<string | null>(null);

  const errors = state.fieldErrors ?? {};
  const removedExisting = (initial?.variants ?? []).filter(
    (v) => !variants.some((row) => row.id === v.id),
  );
  const busy = pending || uploadPhase !== null || Boolean(state.createdId);

  // blob: URLs are released when the component goes away (when an image is removed, right away).
  const imagesRef = useRef(images);
  // eslint-disable-next-line react-hooks/refs -- "latest ref": the latest blob URLs to release on unmount
  imagesRef.current = images;
  useEffect(
    () => () => {
      for (const img of imagesRef.current) URL.revokeObjectURL(img.previewUrl);
    },
    [],
  );

  function onImagesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = ''; // the same file can be selected again
    const errorsNow: string[] = [];
    const added: PendingImage[] = [];
    let slots = PRODUCT_IMAGE_MAX_COUNT - images.length;
    for (const file of files) {
      const fileError = imageFileError(file);
      if (fileError) {
        errorsNow.push(`${file.name}: ${fileError}`);
      } else if (slots <= 0) {
        errorsNow.push(`${file.name}: daugiausia ${PRODUCT_IMAGE_MAX_COUNT} nuotraukos produktui.`);
      } else {
        slots -= 1;
        added.push({
          key: nextKey(),
          file,
          previewUrl: URL.createObjectURL(file),
        });
      }
    }
    setImageErrors(errorsNow);
    if (added.length > 0) setImages((list) => [...list, ...added]);
  }

  function removeImage(key: string) {
    const img = images.find((i) => i.key === key);
    if (img) URL.revokeObjectURL(img.previewUrl);
    setImages((list) => list.filter((i) => i.key !== key));
  }

  function moveImage(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    setImages((list) => {
      const next = [...list];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  // The product is created: we upload the selected images one by one and go to its page.
  // One file's error does not stop the others; the failed ones can be added on the product page.
  useEffect(() => {
    const createdId = state.createdId;
    if (!createdId || uploadStarted.current === createdId) return;
    uploadStarted.current = createdId;
    const queue = imagesRef.current.map((i) => i.file);

    void (async () => {
      let uploaded = 0;
      try {
        const signed = await getUploadSignatureAction();
        if (signed.ok) {
          for (const [i, file] of queue.entries()) {
            setUploadPhase({ current: i + 1, total: queue.length, percent: 0 });
            try {
              const upload = await uploadToCloudinary(file, signed.signature, (percent) =>
                setUploadPhase({ current: i + 1, total: queue.length, percent }),
              );
              const result = await attachImageAction(createdId, upload);
              if (result.ok) uploaded += 1;
            } catch (e) {
              if (!(e instanceof UploadError)) throw e;
            }
          }
        }
      } catch {
        // A connection error to the server: the remaining images stay not uploaded.
      }
      const failed = queue.length - uploaded;
      const query = failed > 0 ? `created=1&imageErrors=${failed}` : 'created=1';
      router.push(`/products/${encodeURIComponent(createdId)}?${query}`);
    })();
  }, [state.createdId, router]);

  function updateVariant(key: string, patch: Partial<VariantRow>) {
    setVariants((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  // Controlled fields + a manual dispatch: React does not reset the form automatically after an action,
  // so the entered values stay if the server returns an error.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  }

  const describedBy = (key: string) => (errors[key] ? `${uid}-${key}` : undefined);

  return (
    <form className="form product-form" onSubmit={onSubmit} noValidate>
      {state.error ? (
        <div className="alert error" role="alert">
          <p>{state.error}</p>
          {state.saleWindows && state.saleWindows.length > 0 ? (
            <ul>
              {state.saleWindows.map((w) => (
                <li key={w.id}>{w.title}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <fieldset>
        <legend>Pagrindinė informacija</legend>
        <label>
          Pavadinimas
          <input
            name={FIELD.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder="pvz., Pistacijų macarons"
            required
            aria-invalid={Boolean(errors.name)}
            aria-describedby={describedBy('name')}
          />
          <TextWarnings value={name} />
          <FieldError message={errors.name} id={describedBy('name')} />
        </label>
        <div className="grid-2">
          <label>
            Kategorija
            <input
              name={FIELD.category}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              list={`${uid}-categories`}
              maxLength={60}
              required
              aria-invalid={Boolean(errors.category)}
              aria-describedby={describedBy('category')}
            />
            <datalist id={`${uid}-categories`}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <FieldError message={errors.category} id={describedBy('category')} />
          </label>
        </div>
        <label>
          Aprašymas
          <textarea
            name={FIELD.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            maxLength={5000}
            placeholder="pvz., Traški kriauklelė ir švelnus pistacijų kremas. Laikyti šaldytuve, suvalgyti per 3 dienas."
            aria-invalid={Boolean(errors.description)}
            aria-describedby={describedBy('description')}
          />
          <TextWarnings value={description} />
          <FieldError message={errors.description} id={describedBy('description')} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Alergenai</legend>
        <p className="hint">
          Pažymėk visus produkte esančius alergenus (ES 14 alergenų sąrašas). Pirkėjai juos mato
          prie prekės.
        </p>
        {legacy.result.some((v) => !ALLERGEN_FORM_ORDER.includes(v as AllergenCode)) ||
        legacy.mapped.length > 0 ? (
          <div className="alert warning">
            {legacy.mapped.map(([text, code]) => (
              <p key={text}>
                Senas įrašas: „{text}“ – pažymėjome „{ALLERGEN_LABELS[code]}“, patikrink.
              </p>
            ))}
            {legacy.unknown.map((text) => (
              <p key={text}>
                Senas įrašas: „{text}“ – pasirink iš sąrašo. Išsaugojus šis įrašas bus pašalintas.
              </p>
            ))}
          </div>
        ) : null}
        <p className="allergen-group-title">Dažniausi</p>
        <div className="allergen-grid">{COMMON_ALLERGENS.map(allergenBox)}</div>
        <p className="allergen-group-title">Kiti</p>
        <div className="allergen-grid">{OTHER_ALLERGENS.map(allergenBox)}</div>
        <FieldError message={errors.allergens} />
      </fieldset>

      {productId === null ? (
        <fieldset>
          <legend>Nuotraukos</legend>
          <input type="hidden" name={FIELD.withImages} value={images.length > 0 ? '1' : ''} />
          {images.length === 0 ? (
            <p className="hint">Nuotraukų dar nėra. Pirmoji nuotrauka bus pagrindinė.</p>
          ) : (
            <ol className="image-grid">
              {images.map((img, index) => (
                <li key={img.key} className="image-tile">
                  <div className="image-frame">
                    <img
                      src={img.previewUrl}
                      alt={`Nuotrauka ${index + 1}: ${img.file.name}`}
                      width={160}
                      height={160}
                    />
                    {index === 0 ? <span className="badge main-image">Pagrindinė</span> : null}
                  </div>
                  <span className="muted small image-name">{img.file.name}</span>
                  <div className="image-actions">
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={() => moveImage(index, -1)}
                      disabled={busy || index === 0}
                      aria-label={`Perkelti nuotrauką ${index + 1} anksčiau`}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={() => moveImage(index, 1)}
                      disabled={busy || index === images.length - 1}
                      aria-label={`Perkelti nuotrauką ${index + 1} vėliau`}
                    >
                      →
                    </button>
                    <button
                      type="button"
                      className="button secondary danger small"
                      onClick={() => removeImage(img.key)}
                      disabled={busy}
                      aria-label={`Pašalinti nuotrauką ${index + 1}`}
                    >
                      Pašalinti
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {imageErrors.length > 0 ? (
            <ul className="field-error-list" role="alert">
              {imageErrors.map((message) => (
                <li key={message} className="field-error">
                  {message}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="upload-row">
            <input
              ref={imageInputRef}
              type="file"
              multiple
              accept={PRODUCT_IMAGE_ACCEPT}
              onChange={onImagesSelected}
              disabled={busy || images.length >= PRODUCT_IMAGE_MAX_COUNT}
              className="visually-hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
            <button
              type="button"
              className="button secondary"
              onClick={() => imageInputRef.current?.click()}
              disabled={busy || images.length >= PRODUCT_IMAGE_MAX_COUNT}
            >
              Pridėti nuotraukų
            </button>
            <span className="hint">
              {images.length < PRODUCT_IMAGE_MAX_COUNT
                ? `JPG, PNG, WEBP arba HEIC, iki ${MAX_MB} MB. Įkeliamos sukūrus produktą.`
                : `Pasiektas ${PRODUCT_IMAGE_MAX_COUNT} nuotraukų limitas.`}
            </span>
          </div>
        </fieldset>
      ) : null}

      <fieldset>
        <legend>Variantai ir kainos</legend>
        {variants.map((row, i) => {
          const localPriceError =
            row.price.trim() !== '' && parseEurToCents(row.price) === null
              ? INVALID_PRICE
              : undefined;
          const priceError = localPriceError ?? errors[`variants.${i}.priceCents`];
          const rowError = errors[`variants.${i}.id`];
          return (
            <div className="variant-row" key={row.key}>
              <input type="hidden" name={`variants.${i}.id`} value={row.id} />
              <label>
                Kiekis / svoris
                <input
                  name={`variants.${i}.name`}
                  value={row.name}
                  onChange={(e) => updateVariant(row.key, { name: e.target.value })}
                  placeholder="pvz., 12 vnt. dėžutė arba 1 kg"
                  maxLength={100}
                  required
                  aria-invalid={Boolean(errors[`variants.${i}.name`])}
                />
                <TextWarnings value={row.name} />
                <FieldError message={errors[`variants.${i}.name`]} />
              </label>
              <label>
                Kaina, €
                <input
                  name={`variants.${i}.price`}
                  value={row.price}
                  onChange={(e) => updateVariant(row.key, { price: e.target.value })}
                  inputMode="decimal"
                  placeholder="12,50"
                  required
                  aria-invalid={Boolean(priceError)}
                />
                <FieldError message={priceError} />
              </label>
              <button
                type="button"
                className="button secondary remove"
                onClick={() => setVariants((rows) => rows.filter((r) => r.key !== row.key))}
                disabled={variants.length === 1}
                aria-label={`Pašalinti variantą ${row.name || i + 1}`}
              >
                Pašalinti
              </button>
              {rowError ? <FieldError message={rowError} /> : null}
            </div>
          );
        })}
        <FieldError message={errors.variants} />
        {removedExisting.length > 0 ? (
          <p className="hint">
            Bus pašalinta: {removedExisting.map((v) => v.name).join(', ')}. Pardavimo languose
            naudojamų variantų pašalinti negalima.
          </p>
        ) : null}
        <div>
          <button
            type="button"
            className="button secondary small"
            onClick={() =>
              setVariants((rows) => [...rows, { key: nextKey(), id: '', name: '', price: '' }])
            }
          >
            + Pridėti variantą
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Specialūs užsakymai ir būsena</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            name={FIELD.specialOrderEnabled}
            checked={specialEnabled}
            onChange={(e) => setSpecialEnabled(e.target.checked)}
          />
          Galima užsakyti specialiu užsakymu
        </label>
        <label className="narrow">
          Minimalus kiekis
          <input
            name={FIELD.specialOrderMinQuantity}
            value={minQuantity}
            onChange={(e) => setMinQuantity(e.target.value)}
            inputMode="numeric"
            // readOnly, not disabled: when turned off the value is still sent and not lost.
            readOnly={!specialEnabled}
            aria-invalid={Boolean(errors['specialOrder.minQuantity'])}
          />
          <FieldError message={errors['specialOrder.minQuantity']} />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            name={FIELD.isActive}
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          Aktyvus (rodomas parduotuvėje)
        </label>
        {!isActive ? (
          <p className="hint">
            Archyvuotas produktas parduotuvėje nerodomas, bet lieka sąraše ir užsakymuose.
          </p>
        ) : null}
      </fieldset>

      <div className="form-actions">
        <button type="submit" className="button" disabled={busy}>
          {uploadPhase
            ? `Įkeliama nuotrauka ${uploadPhase.current} iš ${uploadPhase.total}… ${uploadPhase.percent}%`
            : busy
              ? 'Saugoma…'
              : productId
                ? 'Išsaugoti'
                : 'Sukurti produktą'}
        </button>
        <Link href="/products" className="button secondary">
          Atšaukti
        </Link>
      </div>
    </form>
  );
}
