import type { OrderStatus } from '@desert-web/shared';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import type { Order } from '../orders/order.schema';
import { orderTotals } from '../orders/orders.mapper';
import { SettingsService } from '../settings/settings.service';
import { EmailOutbox, type PlannedEmail } from './email-outbox';
import {
  CUSTOMER_STATUS_EMAILS,
  type CustomerStatusEmail,
  type OrderEmailData,
  renderCustomerOrderReceived,
  renderCustomerOrderStatus,
  renderSellerNewOrder,
} from './order-email-templates';

type Template = 'order-created' | `order-status-${CustomerStatusEmail}` | 'seller-new-order';

const isCustomerStatusEmail = (status: OrderStatus): status is CustomerStatusEmail =>
  (CUSTOMER_STATUS_EMAILS as readonly string[]).includes(status);

/**
 * Order emails. Called only AFTER a successful DB transaction and never throws:
 * sending happens in the background via EmailOutbox (a failed email is only logged).
 */
@Injectable()
export class OrderNotificationsService {
  private readonly webUrl: string | undefined;
  private readonly adminUrl: string | undefined;

  constructor(
    config: ConfigService<Env, true>,
    private readonly settings: SettingsService,
    private readonly outbox: EmailOutbox,
  ) {
    this.webUrl = config.get('WEB_URL', { infer: true });
    this.adminUrl = config.get('ADMIN_URL', { infer: true });
  }

  /** A new order (not an idempotent retry): an email to the customer and the seller. */
  orderCreated(order: Order): void {
    const id = order._id.toString();
    this.dispatch(order, [
      {
        template: 'order-created',
        audience: 'customer',
        render: renderCustomerOrderReceived,
        idempotencyKey: `order-created/${id}`,
      },
      {
        template: 'seller-new-order',
        audience: 'seller',
        render: renderSellerNewOrder,
        idempotencyKey: `seller-new-order/${id}`,
      },
    ]);
  }

  /** A real status transition (after the changeStatus transaction). pending and completed have no email. */
  orderStatusChanged(order: Order, status: OrderStatus): void {
    if (!isCustomerStatusEmail(status)) return;
    this.dispatch(order, [
      {
        template: `order-status-${status}`,
        audience: 'customer',
        render: (data) => renderCustomerOrderStatus(data, status),
        idempotencyKey: `order-status/${order._id.toString()}/${status}`,
      },
    ]);
  }

  /**
   * For tests: waits until all emails being sent in the background are processed (special orders' too,
   * because the queue is shared).
   */
  whenIdle(): Promise<void> {
    return this.outbox.whenIdle();
  }

  private dispatch(
    order: Order,
    planned: (PlannedEmail<OrderEmailData> & { template: Template })[],
  ) {
    this.outbox.dispatch(`order ${order._id.toString()}`, planned, () => this.loadData(order));
  }

  private async loadData(order: Order): Promise<OrderEmailData> {
    // Seller details and pickup from settings (defaults until saved).
    const { seller, pickup } = await this.settings.shopInfo();
    const id = order._id.toString();
    return {
      orderId: id,
      orderNumber: order.orderNumber,
      customer: {
        name: order.customer.name,
        email: order.customer.email,
        phone: order.customer.phone,
      },
      items: order.items.map((i) => ({
        productName: i.productName,
        variantName: i.variantName,
        quantity: i.quantity,
        lineTotalCents: i.lineTotalCents,
        giftWrapQuantity: i.giftWrapQuantity ?? 0,
      })),
      ...orderTotals(order),
      fulfillment: {
        method: order.fulfillment.method,
        address: order.fulfillment.address ?? null,
        notes: order.fulfillment.notes ?? null,
      },
      pickup,
      pickupDate: order.pickupDate ?? null,
      cancellationReason: order.cancellation?.reason || null,
      orderUrl: this.webUrl ? `${this.webUrl}/uzsakymas/${order.accessToken}` : null,
      adminOrderUrl: this.adminUrl ? `${this.adminUrl}/orders/${id}` : null,
      seller,
    };
  }
}
