import type { OrderItemProblemDto, PublicSaleWindowDto } from '@desert-web/shared';

/** Fields whose errors are shown next to the fields themselves. */
export type CheckoutField = 'name' | 'email' | 'phone' | 'notes' | 'pickupDate';

/** Server Action response (useActionState state). */
export type CheckoutState =
  | { status: 'idle' }
  | { status: 'success'; accessToken: string; windowId: string }
  /** An error at the top of the form and/or next to the fields. */
  | {
      status: 'error';
      message: string;
      fieldErrors?: Partial<Record<CheckoutField, string>>;
      /** The request ID was already used for another order: the browser must generate a new one. */
      resetRequestId?: boolean;
      /** The new window view (e.g. the pickup days changed). */
      window?: PublicSaleWindowDto;
    }
  /** A quantity or limit error: the new window view and the API `details.items` to fix the cart. */
  | {
      status: 'stock';
      message: string;
      window: PublicSaleWindowDto;
      problems: OrderItemProblemDto[];
    }
  /** Gift wrapping is no longer available (`variantIds`): the new window view to fix the cart. */
  | {
      status: 'gift-wrap';
      message: string;
      window: PublicSaleWindowDto;
      variantIds: string[];
    }
  /** The window is closed (or no longer exists). */
  | { status: 'closed'; message: string };
