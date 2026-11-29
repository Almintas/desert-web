import type { PublicSaleWindowItemDto } from '@desert-web/shared';
import { maxQuantity } from './cart-logic';
import { LOW_STOCK_THRESHOLD } from './shop';

type StockItem = Pick<PublicSaleWindowItemDto, 'quantityAvailable'>;

/** Stock text on the card and on the order page. */
export function stockText({ quantityAvailable }: StockItem): string {
  if (quantityAvailable === 0) return 'Išparduota';
  if (quantityAvailable <= LOW_STOCK_THRESHOLD) return `Liko ${quantityAvailable}`;
  return 'Yra';
}

/** CSS classes for the stock text (`stock low`, `stock none`). */
export function stockClass({ quantityAvailable }: StockItem): string {
  if (quantityAvailable === 0) return 'stock none';
  if (quantityAvailable <= LOW_STOCK_THRESHOLD) return 'stock low';
  return 'stock';
}

/** An explanation when the whole stock is in the cart; null if more can still be added. */
export function limitHint(
  item: Pick<PublicSaleWindowItemDto, 'quantityAvailable'>,
  quantity: number,
): string | null {
  if (quantity === 0 || quantity < maxQuantity(item)) return null;
  return 'Daugiau neturime';
}
