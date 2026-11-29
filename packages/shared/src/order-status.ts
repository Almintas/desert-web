import type { OrderStatus } from './enums';

/** Order progress. Can only move forward (and skip statuses), never back. */
export const ORDER_STATUS_FLOW = ['pending', 'confirmed', 'ready', 'completed'] as const;

/** completed and cancelled are final: nothing moves out of them. */
export function isFinalOrderStatus(status: OrderStatus): boolean {
  return status === 'completed' || status === 'cancelled';
}

/** Which progress statuses `status` can move to (excluding cancellation). */
export function nextOrderStatuses(status: OrderStatus): OrderStatus[] {
  if (isFinalOrderStatus(status)) return [];
  const index = ORDER_STATUS_FLOW.indexOf(status as (typeof ORDER_STATUS_FLOW)[number]);
  return ORDER_STATUS_FLOW.slice(index + 1);
}

/** Which statuses can move to `to` (cancelling is allowed from any non-final status). */
export function orderStatusesAllowingTransitionTo(to: OrderStatus): OrderStatus[] {
  if (to === 'cancelled') return ['pending', 'confirmed', 'ready'];
  const index = ORDER_STATUS_FLOW.indexOf(to as (typeof ORDER_STATUS_FLOW)[number]);
  return index > 0 ? ORDER_STATUS_FLOW.slice(0, index) : [];
}
