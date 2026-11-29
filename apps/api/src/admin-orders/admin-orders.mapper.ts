import type { AdminOrderDto, AdminOrderListItemDto, AdminPickupOrderDto } from '@desert-web/shared';
import type { Types } from 'mongoose';
import type { Order } from '../orders/order.schema';
import { toOrderDto } from '../orders/orders.mapper';

export type WindowTitles = Map<string, string>;
/** Admin ID → email (for the history). Deleted admins are not here. */
export type AdminEmails = Map<string, string>;

function windowRef(o: Order, titles: WindowTitles) {
  const id = o.saleWindowId.toString();
  return { id, title: titles.get(id) ?? '—' };
}

export function toAdminOrderListItemDto(o: Order, titles: WindowTitles): AdminOrderListItemDto {
  return {
    id: o._id.toString(),
    orderNumber: o.orderNumber,
    createdAt: o.createdAt.toISOString(),
    customer: { name: o.customer.name, phone: o.customer.phone },
    itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
    giftWrapQuantity: o.items.reduce((sum, i) => sum + (i.giftWrapQuantity ?? 0), 0),
    totalCents: o.totalCents,
    fulfillmentMethod: o.fulfillment.method,
    pickupDate: o.pickupDate ?? null,
    status: o.status,
    saleWindow: windowRef(o, titles),
  };
}

export function toAdminPickupOrderDto(o: Order): AdminPickupOrderDto {
  return {
    id: o._id.toString(),
    orderNumber: o.orderNumber,
    customer: { name: o.customer.name, phone: o.customer.phone },
    items: o.items.map((i) => ({
      productName: i.productName,
      variantName: i.variantName,
      quantity: i.quantity,
      giftWrapQuantity: i.giftWrapQuantity ?? 0,
    })),
    totalCents: o.totalCents,
    status: o.status,
    // Old orders without payment: completed means paid (paid on pickup).
    paymentStatus: o.payment?.status ?? (o.status === 'completed' ? 'paid' : 'unpaid'),
    notes: o.fulfillment.notes?.trim() || null,
    pickupDate: o.pickupDate ?? null,
  };
}

export function toAdminOrderDto(
  o: Order,
  titles: WindowTitles,
  adminEmails: AdminEmails = new Map(),
): AdminOrderDto {
  // Orders created before statusHistory existed do not have it (or it starts with the
  // first admin change): creation is shown as a "pending" entry with createdAt.
  const stored = o.statusHistory ?? [];
  const history =
    stored[0]?.status === 'pending'
      ? stored
      : [{ status: 'pending' as const, at: o.createdAt, adminId: undefined }, ...stored];
  return {
    ...toOrderDto(o),
    saleWindow: windowRef(o, titles),
    statusHistory: history.map((h) => ({
      status: h.status,
      at: h.at.toISOString(),
      adminId: h.adminId?.toString() ?? null,
      adminEmail: h.adminId ? (adminEmails.get(h.adminId.toString()) ?? null) : null,
    })),
    cancellation: o.cancellation
      ? {
          reason: o.cancellation.reason ?? null,
          cancelledAt: o.cancellation.cancelledAt.toISOString(),
          cancelledBy: o.cancellation.cancelledBy?.toString() ?? null,
        }
      : null,
  };
}

/** Admin IDs from the status history and cancellation (to look up emails). */
export function adminIdsOf(o: Order): Types.ObjectId[] {
  const ids = (o.statusHistory ?? []).flatMap((h) => (h.adminId ? [h.adminId] : []));
  if (o.cancellation?.cancelledBy) ids.push(o.cancellation.cancelledBy);
  return ids;
}
