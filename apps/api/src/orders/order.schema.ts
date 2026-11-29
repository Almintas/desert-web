import {
  FULFILLMENT_METHODS,
  type FulfillmentMethod,
  ORDER_STATUSES,
  type OrderStatus,
  PAYMENT_STATUSES,
  type PaymentStatus,
} from '@desert-web/shared';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ _id: false })
export class OrderCustomer {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true })
  email!: string;

  /** lowercase + trim, used for the "per customer" limit. */
  @Prop({ required: true })
  emailNormalized!: string;

  @Prop({ required: true, trim: true })
  phone!: string;

  /** E.164 (+3706...), used for the "per customer" limit. */
  @Prop({ required: true })
  phoneNormalized!: string;
}
export const OrderCustomerSchema = SchemaFactory.createForClass(OrderCustomer);

/** A copy of the product name and price at the time of the order. */
@Schema({ _id: false })
export class OrderItem {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, ref: 'Product' })
  productId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  variantId!: Types.ObjectId;

  @Prop({ required: true })
  productName!: string;

  @Prop({ required: true })
  variantName!: string;

  @Prop({ required: true, min: 0 })
  unitPriceCents!: number;

  @Prop({ required: true, min: 1 })
  quantity!: number;

  /** Items only (unitPriceCents × quantity), without gift wrapping. */
  @Prop({ required: true, min: 0 })
  lineTotalCents!: number;

  /** How many units to gift-wrap. Old orders do not have these fields (= 0). */
  @Prop({ min: 0 })
  giftWrapQuantity?: number;

  /** The window's wrapping price per unit at the time of the order (0 when not wrapped). */
  @Prop({ min: 0 })
  giftWrapUnitPriceCents?: number;

  @Prop({ min: 0 })
  giftWrapTotalCents?: number;
}
export const OrderItemSchema = SchemaFactory.createForClass(OrderItem);

@Schema({ _id: false })
export class OrderFulfillment {
  @Prop({ type: String, enum: [...FULFILLMENT_METHODS], required: true })
  method!: FulfillmentMethod;

  @Prop()
  address?: string;

  @Prop()
  notes?: string;
}
export const OrderFulfillmentSchema = SchemaFactory.createForClass(OrderFulfillment);

@Schema({ _id: false })
export class OrderPayment {
  @Prop({ type: String, enum: [...PAYMENT_STATUSES], default: 'unpaid' })
  status!: PaymentStatus;

  /** PaymentMethod ('on_pickup'). Old orders do not have this field. */
  @Prop()
  method?: string;

  @Prop()
  providerRef?: string;

  @Prop()
  paidAt?: Date;
}
export const OrderPaymentSchema = SchemaFactory.createForClass(OrderPayment);

/** A status change. There is no adminId when changed by the system (e.g. the customer created the order). */
@Schema({ _id: false })
export class OrderStatusHistoryEntry {
  @Prop({ type: String, enum: [...ORDER_STATUSES], required: true })
  status!: OrderStatus;

  @Prop({ required: true })
  at!: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Admin' })
  adminId?: Types.ObjectId;
}
export const OrderStatusHistoryEntrySchema = SchemaFactory.createForClass(OrderStatusHistoryEntry);

@Schema({ _id: false })
export class OrderCancellation {
  @Prop({ trim: true })
  reason?: string;

  @Prop({ required: true })
  cancelledAt!: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Admin' })
  cancelledBy?: Types.ObjectId;
}
export const OrderCancellationSchema = SchemaFactory.createForClass(OrderCancellation);

@Schema({ collection: 'orders', timestamps: true })
export class Order {
  _id!: Types.ObjectId;

  /** "DW-2026-0042" */
  @Prop({ required: true })
  orderNumber!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, ref: 'SaleWindow' })
  saleWindowId!: Types.ObjectId;

  @Prop({ type: OrderCustomerSchema, required: true })
  customer!: OrderCustomer;

  @Prop({ type: [OrderItemSchema], required: true })
  items!: OrderItem[];

  /** Items total. Old orders do not have it (= totalCents, see orders.mapper). */
  @Prop({ min: 0 })
  itemsTotalCents?: number;

  /** Gift wrapping total. Old orders do not have it (= 0). */
  @Prop({ min: 0 })
  giftWrapTotalCents?: number;

  /** itemsTotalCents + giftWrapTotalCents. */
  @Prop({ required: true, min: 0 })
  totalCents!: number;

  @Prop({ type: String, default: 'EUR' })
  currency!: 'EUR';

  @Prop({ type: OrderFulfillmentSchema, required: true })
  fulfillment!: OrderFulfillment;

  /**
   * Pickup day "YYYY-MM-DD" (copied from the window's pickupDates at the time of the order). Old orders and
   * windows without days do not have it.
   */
  @Prop()
  pickupDate?: string;

  @Prop({ type: String, enum: [...ORDER_STATUSES], default: 'pending' })
  status!: OrderStatus;

  /** Old orders do not have this field (see admin-orders.mapper). */
  @Prop({ type: [OrderStatusHistoryEntrySchema], default: undefined })
  statusHistory?: OrderStatusHistoryEntry[];

  @Prop({ type: OrderCancellationSchema })
  cancellation?: OrderCancellation;

  @Prop({ type: OrderPaymentSchema })
  payment?: OrderPayment;

  /** The customer's secret link to the order (no account). Never shown publicly in admin lists. */
  @Prop({ required: true })
  accessToken!: string;

  /**
   * Client-generated UUID (POST /orders idempotency). Old orders do not have it,
   * so the unique index is partial (only where the field is a string).
   */
  @Prop()
  clientRequestId?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type OrderDocument = HydratedDocument<Order>;
export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ orderNumber: 1 }, { unique: true });
OrderSchema.index({ accessToken: 1 }, { unique: true });
OrderSchema.index(
  { clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } },
);
OrderSchema.index({ saleWindowId: 1, status: 1 });
OrderSchema.index({ createdAt: -1 });
OrderSchema.index({ saleWindowId: 1, createdAt: -1 });
OrderSchema.index({ saleWindowId: 1, 'customer.emailNormalized': 1 });
OrderSchema.index({ saleWindowId: 1, 'customer.phoneNormalized': 1 });
