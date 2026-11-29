import { SPECIAL_ORDER_STATUSES, type SpecialOrderStatus } from '@desert-web/shared';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  OrderCustomer,
  OrderCustomerSchema,
  OrderFulfillment,
  OrderFulfillmentSchema,
  OrderPayment,
  OrderPaymentSchema,
} from '../orders/order.schema';

/** A copy of the product name and base price at the time of the request. */
@Schema({ _id: false })
export class SpecialOrderItem {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, ref: 'Product' })
  productId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  variantId!: Types.ObjectId;

  @Prop({ required: true })
  productName!: string;

  @Prop({ required: true })
  variantName!: string;

  @Prop({ required: true, min: 1 })
  quantity!: number;

  /** The variant's base priceCents at the time of the request (the admin sets the final price). */
  @Prop({ required: true, min: 0 })
  estimatedUnitPriceCents!: number;

  @Prop({ required: true, min: 0 })
  estimatedLineTotalCents!: number;
}
export const SpecialOrderItemSchema = SchemaFactory.createForClass(SpecialOrderItem);

/** There is no adminId when the status was set by the system (a request submitted by the customer). */
@Schema({ _id: false })
export class SpecialOrderStatusHistoryEntry {
  @Prop({ type: String, enum: [...SPECIAL_ORDER_STATUSES], required: true })
  status!: SpecialOrderStatus;

  @Prop({ required: true })
  at!: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Admin' })
  adminId?: Types.ObjectId;
}
export const SpecialOrderStatusHistoryEntrySchema = SchemaFactory.createForClass(
  SpecialOrderStatusHistoryEntry,
);

@Schema({ _id: false })
export class SpecialOrderConfirmation {
  /** Final total in cents (may differ from estimatedTotalCents). */
  @Prop({ required: true, min: 0 })
  totalCents!: number;

  @Prop({ trim: true })
  adminMessage?: string;

  /** Pickup time range (UTC; the admin enters it in Vilnius time). */
  @Prop({ required: true })
  pickupFrom!: Date;

  @Prop({ required: true })
  pickupTo!: Date;

  @Prop({ required: true, trim: true })
  pickupLocation!: string;

  @Prop({ required: true })
  confirmedAt!: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Admin' })
  confirmedBy?: Types.ObjectId;
}
export const SpecialOrderConfirmationSchema =
  SchemaFactory.createForClass(SpecialOrderConfirmation);

@Schema({ _id: false })
export class SpecialOrderCancellation {
  @Prop({ trim: true })
  reason?: string;

  @Prop({ required: true })
  cancelledAt!: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Admin' })
  cancelledBy?: Types.ObjectId;
}
export const SpecialOrderCancellationSchema =
  SchemaFactory.createForClass(SpecialOrderCancellation);

/**
 * A special request for a large quantity. Does not touch sale window quantities. Statuses:
 * requested -> confirmed -> completed; requested -> rejected; requested | confirmed -> cancelled.
 */
@Schema({ collection: 'specialOrders', timestamps: true })
export class SpecialOrder {
  _id!: Types.ObjectId;

  /** "SP-2026-0007" (counter special-order-<year>). */
  @Prop({ required: true })
  requestNumber!: string;

  @Prop({ type: OrderCustomerSchema, required: true })
  customer!: OrderCustomer;

  /**
   * Desired date "YYYY-MM-DD" (Vilnius calendar). A string, not a Date: a calendar day
   * is not an instant, so it cannot shift because of the UTC offset or daylight saving time, and
   * lexicographic comparison matches chronological order (filters and sorting).
   */
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  desiredDate!: string;

  @Prop({ type: [SpecialOrderItemSchema], required: true })
  items!: SpecialOrderItem[];

  @Prop({ required: true, min: 0 })
  estimatedTotalCents!: number;

  @Prop({ type: String, default: 'EUR' })
  currency!: 'EUR';

  @Prop({ trim: true })
  customerNotes?: string;

  /** Always { method: 'pickup' } (delivery stays in the model but is not offered). */
  @Prop({ type: OrderFulfillmentSchema, required: true })
  fulfillment!: OrderFulfillment;

  @Prop({ type: String, enum: [...SPECIAL_ORDER_STATUSES], default: 'requested' })
  status!: SpecialOrderStatus;

  @Prop({ type: [SpecialOrderStatusHistoryEntrySchema], default: [] })
  statusHistory!: SpecialOrderStatusHistoryEntry[];

  @Prop({ type: SpecialOrderConfirmationSchema })
  confirmation?: SpecialOrderConfirmation;

  @Prop({ trim: true })
  rejectionReason?: string;

  @Prop({ type: SpecialOrderCancellationSchema })
  cancellation?: SpecialOrderCancellation;

  /** Initially unpaid / on_pickup; completed sets paid and paidAt. */
  @Prop({ type: OrderPaymentSchema })
  payment?: OrderPayment;

  /** The customer's secret link (no account). */
  @Prop({ required: true })
  accessToken!: string;

  /** Client UUID (POST /special-orders idempotency). */
  @Prop()
  clientRequestId?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type SpecialOrderDocument = HydratedDocument<SpecialOrder>;
export const SpecialOrderSchema = SchemaFactory.createForClass(SpecialOrder);

SpecialOrderSchema.index({ requestNumber: 1 }, { unique: true });
SpecialOrderSchema.index({ accessToken: 1 }, { unique: true });
SpecialOrderSchema.index(
  { clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } },
);
SpecialOrderSchema.index({ status: 1, desiredDate: 1 });
