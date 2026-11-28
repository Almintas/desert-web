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
 * Specialių užsakymų laiškai (kaip OrderNotificationsService): tik po sėkmingo įrašo, fone,
 * be klaidų kvietėjui. Naujai užklausai: pirkėjui ir pardavėjui (ORDER_NOTIFY_EMAIL);
 * perėjimams confirmed / rejected / cancelled: pirkėjui. completed laiško neturi.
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

  /** Nauja užklausa (ne idempotentiškas pakartojimas). */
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
   * Tikras būsenos perėjimas (sąlyginis atnaujinimas pavyko). Nepavykęs ar pakartotas
   * perėjimas čia neateina, o Resend raktas `special-order-status/<id>/<status>` saugo nuo
   * dvigubo siuntimo ir tinklo pakartojimų atveju.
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
