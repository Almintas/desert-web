import type { SpecialOrderStatus } from './enums';

/**
 * Special order status transitions:
 * requested -> confirmed -> completed; requested -> rejected; requested | confirmed -> cancelled.
 * completed, rejected and cancelled are final.
 */
export const SPECIAL_ORDER_TRANSITIONS: Readonly<
  Record<SpecialOrderStatus, readonly SpecialOrderStatus[]>
> = {
  requested: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  rejected: [],
  cancelled: [],
};

/** Active statuses (still awaiting action): the default admin list filter. */
export const ACTIVE_SPECIAL_ORDER_STATUSES = [
  'requested',
  'confirmed',
] as const satisfies readonly SpecialOrderStatus[];

export function isFinalSpecialOrderStatus(status: SpecialOrderStatus): boolean {
  return SPECIAL_ORDER_TRANSITIONS[status].length === 0;
}

export function canTransitionSpecialOrder(
  from: SpecialOrderStatus,
  to: SpecialOrderStatus,
): boolean {
  return SPECIAL_ORDER_TRANSITIONS[from].includes(to);
}

/** Which statuses can move to `to` (the condition for a conditional DB update). */
export function specialOrderStatusesAllowingTransitionTo(
  to: SpecialOrderStatus,
): SpecialOrderStatus[] {
  return (Object.keys(SPECIAL_ORDER_TRANSITIONS) as SpecialOrderStatus[]).filter((from) =>
    canTransitionSpecialOrder(from, to),
  );
}
