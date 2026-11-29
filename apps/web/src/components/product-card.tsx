'use client';

import { formatEur, type PublicSaleWindowItemDto } from '@desert-web/shared';
import Link from 'next/link';
import { itemLabel, maxQuantity } from '@/lib/cart-logic';
import { limitHint, stockClass, stockText } from '@/lib/item-status';
import { AllergenLine } from './allergens';
import { ProductImage } from './product-image';
import { Stepper } from './stepper';

/** How many cards fit in the first row on the widest screen (they are not loaded lazily). */
const FIRST_ROW = 3;

interface Props {
  item: PublicSaleWindowItemDto;
  index: number;
  /** null: view only (an upcoming window). */
  cart: { quantity: number; onChange: (q: number) => void } | null;
  /**
   * The order page with this item. The whole card becomes a link ("stretched link"), while the quantity
   * picker stays above it. Missing: the card is not clickable (an upcoming window).
   */
  href?: string;
}

/**
 * The description under the variant name (up to 2 lines). A separate piece: if we stop showing
 * descriptions on the card, it is enough to remove this component and the .product-description styles.
 */
function ProductDescription({ text }: { text: string }) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return (
    <p className="product-description" title={trimmed}>
      {trimmed}
    </p>
  );
}

/**
 * Allergens under the quantity picker once the item is in the cart. On a wide screen the space is reserved
 * in advance (the text is only transparent), so the cards in the row do not jump; on a narrow one
 * (one column) the line expands. Screen readers always hear the allergens.
 */
function AllergenReveal({ allergens, shown }: { allergens: string[]; shown: boolean }) {
  if (allergens.length === 0) return null;
  return (
    <div className="allergen-reveal" data-shown={shown}>
      <div className="allergen-reveal-inner">
        <AllergenLine allergens={allergens} />
      </div>
    </div>
  );
}

export function ProductCard({ item, index, cart, href }: Props) {
  const label = itemLabel(item);
  const soldOut = item.quantityAvailable === 0;
  const max = maxQuantity(item);
  const hint = cart ? limitHint(item, cart.quantity) : null;

  return (
    <li className={`product-card${soldOut ? ' sold-out' : ''}${href ? ' linked' : ''}`}>
      <ProductImage
        image={item.images[0]}
        alt={item.images[0]?.alt ?? item.productName}
        eager={index < FIRST_ROW}
        priority={index === 0}
      />
      <div className="product-body">
        <h3 className="product-name">
          {href ? (
            <Link
              href={href}
              className="product-link"
              aria-label={`${item.productName}, ${item.variantName} – peržiūrėti ir užsakyti`}
            >
              {item.productName}
            </Link>
          ) : (
            item.productName
          )}
        </h3>
        <p className="product-variant">{item.variantName}</p>
        <ProductDescription text={item.description} />
        <div className="product-meta">
          <span className="price">{formatEur(item.priceCents)}</span>
          {cart ? <span className={stockClass(item)}>{stockText(item)}</span> : null}
        </div>
        {cart ? (
          soldOut ? (
            <button type="button" className="button sold-out-button" disabled>
              Išparduota
            </button>
          ) : (
            <div className="product-actions">
              <Stepper label={label} value={cart.quantity} max={max} onChange={cart.onChange} />
              {hint ? <p className="limit-hint">{hint}</p> : null}
              <AllergenReveal allergens={item.allergens} shown={cart.quantity > 0} />
            </div>
          )
        ) : null}
      </div>
    </li>
  );
}
