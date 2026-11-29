import { SALE_WINDOW_STATUSES, type SaleWindowStatus } from '@desert-web/shared';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

/**
 * The pickup location and time are shared by all windows (in settings). Old documents may still
 * have pickupLocation / pickupFrom / pickupTo: they are no longer read or written.
 */
@Schema({ _id: false })
export class SaleWindowFulfillment {
  @Prop({ default: true })
  pickupAvailable!: boolean;

  @Prop({ default: false })
  deliveryAvailable!: boolean;
}
export const SaleWindowFulfillmentSchema = SchemaFactory.createForClass(SaleWindowFulfillment);

@Schema({ _id: false })
export class SaleWindowItem {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, ref: 'Product' })
  productId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  variantId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  priceCents!: number;

  @Prop({ required: true, min: 0 })
  quantityTotal!: number;

  /** Decreased atomically when ordering (condition quantityAvailable >= quantity). Never < 0. */
  @Prop({ required: true, min: 0 })
  quantityAvailable!: number;

  /** Old windows do not have this field: then it is allowed (see giftWrapAllowedOf). */
  @Prop({ default: true })
  giftWrapAllowed?: boolean;
}
export const SaleWindowItemSchema = SchemaFactory.createForClass(SaleWindowItem);

/** Gift wrapping in the window. Price in cents per unit; orders keep a copy of it. */
@Schema({ _id: false })
export class SaleWindowGiftWrap {
  @Prop({ default: false })
  enabled!: boolean;

  @Prop({ default: 0, min: 0 })
  priceCents!: number;
}
export const SaleWindowGiftWrapSchema = SchemaFactory.createForClass(SaleWindowGiftWrap);

/** Old windows without `giftWrap` are read as disabled. */
export function giftWrapOf(w: Pick<SaleWindow, 'giftWrap'>): SaleWindowGiftWrap {
  return { enabled: w.giftWrap?.enabled ?? false, priceCents: w.giftWrap?.priceCents ?? 0 };
}

/** Old windows without `pickupDates`: an empty list. */
export const pickupDatesOf = (w: Pick<SaleWindow, 'pickupDates'>): string[] => w.pickupDates ?? [];

/** Old windows do not have `giftWrapAllowed`: the default value is true. */
export const giftWrapAllowedOf = (item: Pick<SaleWindowItem, 'giftWrapAllowed'>): boolean =>
  item.giftWrapAllowed !== false;

@Schema({ collection: 'saleWindows', timestamps: true })
export class SaleWindow {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ type: String, enum: [...SALE_WINDOW_STATUSES], default: 'draft' })
  status!: SaleWindowStatus;

  @Prop({ required: true })
  opensAt!: Date;

  @Prop({ required: true })
  closesAt!: Date;

  @Prop({ type: SaleWindowFulfillmentSchema, default: () => ({}) })
  fulfillment!: SaleWindowFulfillment;

  @Prop({ type: [SaleWindowItemSchema], default: [] })
  items!: SaleWindowItem[];

  /** Old windows do not have this field (see giftWrapOf). */
  @Prop({ type: SaleWindowGiftWrapSchema })
  giftWrap?: SaleWindowGiftWrap;

  /**
   * Pickup days "YYYY-MM-DD" (Vilnius calendar), sorted. Old windows do not have this field
   * (see pickupDatesOf). The location and time are shared: settings.pickup.
   */
  @Prop({ type: [String], default: undefined })
  pickupDates?: string[];

  createdAt!: Date;
  updatedAt!: Date;
}

export type SaleWindowDocument = HydratedDocument<SaleWindow>;
export const SaleWindowSchema = SchemaFactory.createForClass(SaleWindow);

SaleWindowSchema.index({ status: 1, opensAt: 1, closesAt: 1 });
