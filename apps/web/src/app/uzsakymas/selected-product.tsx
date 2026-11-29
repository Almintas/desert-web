'use client';

import { cloudinaryImageUrl, formatEur, type PublicSaleWindowItemDto } from '@desert-web/shared';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AllergenLine } from '@/components/allergens';
import { ProductImage } from '@/components/product-image';
import { Stepper } from '@/components/stepper';
import { itemLabel, maxQuantity } from '@/lib/cart-logic';
import { limitHint, stockClass, stockText } from '@/lib/item-status';

/** On the order page the image is up to ~300 px (wider screens) or full width (phone). */
const IMAGE_SIZES = '(max-width: 599px) calc(100vw - 66px), 300px';

/**
 * The item the customer opened by clicking a card (`?preke=<variantId>`): images, the full
 * description, allergens and all variants of the same product in this window with a quantity picker.
 * The quantity changes in the same cart as on the home page.
 */
export function SelectedProduct({
  variants,
  giftWrapAvailable,
  selectedVariantId,
  quantityOf,
  setQuantity,
  backHref,
}: {
  /** Variants of the same product in this window (window order), including the selected one. */
  variants: PublicSaleWindowItemDto[];
  /** Gift wrapping is enabled in the window (the choice itself is in the cart line). */
  giftWrapAvailable: boolean;
  selectedVariantId: string;
  quantityOf: (variantId: string) => number;
  setQuantity: (variantId: string, quantity: number) => void;
  backHref: string;
}) {
  const product = variants.find((v) => v.variantId === selectedVariantId) ?? variants[0]!;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const images = product.images;
  const image = images[Math.min(imageIndex, images.length - 1)];

  const inCart = variants.some((v) => quantityOf(v.variantId) > 0);
  const allSoldOut = variants.every((v) => v.quantityAvailable === 0);
  const choose = !inCart && !allSoldOut;
  // We highlight the URL variant, or if it is sold out, the first one in stock.
  const emphasised =
    variants.find((v) => v.variantId === selectedVariantId && v.quantityAvailable > 0) ??
    variants.find((v) => v.quantityAvailable > 0);

  // A hint about wrapping: one for the whole product, or next to the variants if not all of them allow it.
  const giftVariants = giftWrapAvailable ? variants.filter((v) => v.giftWrapAllowed) : [];
  const giftForAll = giftVariants.length > 0 && giftVariants.length === variants.length;

  // For screen readers: when coming from a card, focus goes to the item name (without scrolling).
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      className={`checkout-section selected-product${allSoldOut ? ' sold-out' : ''}`}
      aria-labelledby="selected-heading"
    >
      <div className="selected-product-top">
        <div className="selected-product-gallery">
          <ProductImage
            image={image}
            alt={image?.alt ?? product.productName}
            eager
            priority
            sizes={IMAGE_SIZES}
          />
          {images.length > 1 ? (
            <ul className="selected-product-thumbs" aria-label="Nuotraukos">
              {images.map((img, i) => (
                <li key={img.url}>
                  <button
                    type="button"
                    className="selected-product-thumb"
                    aria-label={`Nuotrauka ${i + 1} iš ${images.length}`}
                    aria-pressed={i === imageIndex}
                    onClick={() => setImageIndex(i)}
                  >
                    <img
                      src={cloudinaryImageUrl(img.url, { width: 128, height: 96 })}
                      width={64}
                      height={48}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="selected-product-info">
          <h2 id="selected-heading" ref={headingRef} tabIndex={-1}>
            {product.productName}
          </h2>
          {product.description.trim() ? (
            <p className="selected-product-description">{product.description.trim()}</p>
          ) : null}
          <AllergenLine allergens={product.allergens} />
          {giftForAll ? <p className="gift-wrap-hint">Galima supakuoti kaip dovaną</p> : null}
        </div>
      </div>

      {choose ? (
        <p className="choose-prompt" id="choose-prompt">
          Pasirinkite kiekį
        </p>
      ) : null}
      <ul className="variant-options">
        {variants.map((v) => {
          const soldOut = v.quantityAvailable === 0;
          const quantity = quantityOf(v.variantId);
          const hint = limitHint(v, quantity);
          const classes = [
            'variant-option',
            variants.length > 1 && v.variantId === selectedVariantId ? 'selected' : '',
            choose && v === emphasised ? 'emphasis' : '',
            soldOut ? 'sold-out' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li key={v.variantId} className={classes}>
              <div className="variant-option-text">
                <p className="variant-option-name">{v.variantName}</p>
                <p className="variant-option-meta">
                  <span className="price">{formatEur(v.priceCents)}</span>
                  {/* Sold out is shown instead of the quantity picker, so we do not repeat it. */}
                  {soldOut ? null : <span className={stockClass(v)}>{stockText(v)}</span>}
                </p>
              </div>
              <div className="variant-option-control">
                {soldOut ? (
                  <p className="variant-sold-out">Išparduota</p>
                ) : (
                  <Stepper
                    label={itemLabel(v)}
                    value={quantity}
                    max={maxQuantity(v)}
                    onChange={(q) => setQuantity(v.variantId, q)}
                  />
                )}
              </div>
              {hint ? <p className="limit-hint">{hint}</p> : null}
              {!giftForAll && giftVariants.includes(v) ? (
                <p className="gift-wrap-hint">Galima supakuoti kaip dovaną</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="selected-product-more">
        <Link href={backHref}>+ Pridėti kitų desertų</Link>
      </p>
    </section>
  );
}
