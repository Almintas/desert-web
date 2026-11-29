import type { SpecialOrderStatus } from '@desert-web/shared';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { SettingsService } from '../settings/settings.service';
import type { SpecialOrder } from '../special-orders/special-order.schema';
import { EmailOutbox, type PlannedEmail } from './email-outbox';
import {
  renderCustomerSpecialOrderReceived,
  renderCustomerSpecialOrderStatus,
  renderSellerNewSpecialOrder,
  SPECIAL_ORDER_STATUS_EMAILS,
  type SpecialOrderEmailData,
  type SpecialOrderStatusEmail,
} from './special-order-email-templates';

const isStatusEmail = (status: SpecialOrderStatus): status is SpecialOrderStatusEmail =>
  (SPECIAL_ORDER_STATUS_EMAILS as readonly string[]).includes(status);

/**
 * Special order emails (like OrderNotificationsService): only after a successful write, in the background,
 * without errors for the caller. For a new request: to the customer and the seller (ORDER_NOTIFY_EMAIL);
 * for the confirmed / rejected / cancelled transitions: to the customer. completed has no email.
 */
@Injectable()
export class SpecialOrderNotificationsService {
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

  /** A new request (not an idempotent retry). */
  specialOrderCreated(specialOrder: SpecialOrder): void {
    const id = specialOrder._id.toString();
    this.dispatch(specialOrder, [
      {
        template: 'special-order-created',
        audience: 'customer',
        render: renderCustomerSpecialOrderReceived,
        idempotencyKey: `special-order-created/${id}`,
      },
      {
        template: 'seller-new-special-order',
        audience: 'seller',
        render: renderSellerNewSpecialOrder,
        idempotencyKey: `seller-new-special-order/${id}`,
      },
    ]);
  }

  /**
   * A real status transition (the conditional update succeeded). A failed or repeated
   * transition does not get here, and the Resend key `special-order-status/<id>/<status>` protects against
   * double sending in case of network retries too.
   */
  specialOrderStatusChanged(specialOrder: SpecialOrder, status: SpecialOrderStatus): void {
    if (!isStatusEmail(status)) return;
    this.dispatch(specialOrder, [
      {
        template: `special-order-status-${status}`,
        audience: 'customer',
        render: (data) => renderCustomerSpecialOrderStatus(data, status),
        idempotencyKey: `special-order-status/${specialOrder._id.toString()}/${status}`,
      },
    ]);
  }

  private dispatch(specialOrder: SpecialOrder, planned: PlannedEmail<SpecialOrderEmailData>[]) {
    this.outbox.dispatch(`special order ${specialOrder._id.toString()}`, planned, () =>
      this.loadData(specialOrder),
    );
  }

  private async loadData(s: SpecialOrder): Promise<SpecialOrderEmailData> {
    const { seller } = await this.settings.shopInfo();
    const id = s._id.toString();
    const c = s.confirmation;
    return {
      id,
      requestNumber: s.requestNumber,
      customer: { name: s.customer.name, email: s.customer.email, phone: s.customer.phone },
      desiredDate: s.desiredDate,
      items: s.items.map((i) => ({
        productName: i.productName,
        variantName: i.variantName,
        quantity: i.quantity,
        estimatedLineTotalCents: i.estimatedLineTotalCents,
      })),
      estimatedTotalCents: s.estimatedTotalCents,
      customerNotes: s.customerNotes || null,
      confirmation: c
        ? {
            totalCents: c.totalCents,
            adminMessage: c.adminMessage || null,
            pickupFrom: c.pickupFrom,
            pickupTo: c.pickupTo,
            pickupLocation: c.pickupLocation,
          }
        : null,
      rejectionReason: s.rejectionReason || null,
      cancellationReason: s.cancellation?.reason || null,
      requestUrl: this.webUrl ? `${this.webUrl}/specialus-uzsakymas/${s.accessToken}` : null,
      newRequestUrl: this.webUrl ? `${this.webUrl}/specialus-uzsakymas` : null,
      adminRequestUrl: this.adminUrl ? `${this.adminUrl}/special-orders/${id}` : null,
      seller,
    };
  }
}
