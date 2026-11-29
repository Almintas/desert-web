import type { SaleWindowPhase } from '@desert-web/shared';

/** Server Action response (on success a redirect happens). */
export interface SaleWindowFormState {
  /** A general error at the top of the form. */
  error?: string;
  /** Field errors by path like the API `issues` (e.g. "closesAt", "items.0.quantityTotal"). */
  fieldErrors?: Record<string, string>;
  /** WINDOW_HAS_ORDERS: a link to that window's order list. */
  ordersHref?: string;
  /** PICKUP_DATE_*: a link to the window editing (to add pickup days). */
  editHref?: string;
}

/** A product for the item picker in the form. */
export interface ProductOption {
  id: string;
  name: string;
  isActive: boolean;
  variants: { id: string; name: string; priceCents: number }[];
}

export const WINDOW_COMMANDS = [
  'publish',
  'unpublish',
  'open-now',
  'close-now',
  'cancel',
  'delete',
] as const;
export type WindowCommand = (typeof WINDOW_COMMANDS)[number];

export const PHASE_LABELS: Record<SaleWindowPhase, string> = {
  open: 'Vyksta',
  upcoming: 'Paskelbtas',
  draft: 'Juodraštis',
  closed: 'Pasibaigęs',
  cancelled: 'Atšauktas',
};
