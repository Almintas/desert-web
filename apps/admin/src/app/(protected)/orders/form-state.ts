import type { OrderStatus } from '@desert-web/shared';

export interface OrderActionState {
  error?: string;
}

/** bulkStatusAction response. */
export interface BulkActionState {
  error?: string;
  /** Summary of the success (or partial success). */
  result?: {
    status: 'confirmed' | 'ready';
    updated: number;
    unchanged: number;
    failed: { orderNumber: string | null; status: OrderStatus | null; message: string }[];
  };
}
