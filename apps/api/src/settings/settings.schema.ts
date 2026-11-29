import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/** ID of the single settings document. */
export const GLOBAL_SETTINGS_ID = 'global';

@Schema({ _id: false })
export class SpecialOrderSettingsFields {
  @Prop({ default: false })
  enabled!: boolean;

  @Prop({ default: 7, min: 0, max: 60 })
  leadTimeDays!: number;

  @Prop({ default: 90, min: 1, max: 365 })
  maxDaysAhead!: number;
}
export const SpecialOrderSettingsFieldsSchema = SchemaFactory.createForClass(
  SpecialOrderSettingsFields,
);

/**
 * Shop info. Fields without defaults: while they are missing (the document has not been
 * saved yet), DEFAULT_SHOP_INFO is used when reading (see SettingsService). An empty string
 * is a real value ("not shown").
 */
@Schema({ _id: false })
export class ShopSellerFields {
  @Prop() name?: string;
  @Prop() businessId?: string;
  @Prop() address?: string;
  @Prop() email?: string;
  @Prop() phone?: string;
}

@Schema({ _id: false })
export class ShopSocialFields {
  @Prop() facebook?: string;
  @Prop() instagram?: string;
  @Prop() tiktok?: string;
}

@Schema({ _id: false })
export class ShopTextsFields {
  @Prop() tagline?: string;
  @Prop() subtagline?: string;
}

@Schema({ _id: false })
export class ShopFields {
  @Prop({ type: SchemaFactory.createForClass(ShopSellerFields) })
  seller?: ShopSellerFields;

  @Prop({ type: SchemaFactory.createForClass(ShopSocialFields) })
  social?: ShopSocialFields;

  @Prop({ type: SchemaFactory.createForClass(ShopTextsFields) })
  texts?: ShopTextsFields;
}
export const ShopFieldsSchema = SchemaFactory.createForClass(ShopFields);

/** Pickup location and time (free text). While missing: defaultPickupInfo (SettingsService). */
@Schema({ _id: false })
export class PickupFields {
  @Prop() location?: string;
  @Prop() hours?: string;
}
export const PickupFieldsSchema = SchemaFactory.createForClass(PickupFields);

/**
 * Shop settings: a single document `_id: 'global'`. Created lazily (the first time
 * the admin opens or saves the settings); while it does not exist, the default values apply.
 */
@Schema({ collection: 'settings', timestamps: true, versionKey: false })
export class Settings {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ type: SpecialOrderSettingsFieldsSchema, default: () => ({}) })
  specialOrders!: SpecialOrderSettingsFields;

  /** Missing until the owner saves the shop info (DEFAULT_SHOP_INFO applies). */
  @Prop({ type: ShopFieldsSchema })
  shop?: ShopFields;

  /** Missing until the owner saves the pickup info (defaultPickupInfo applies). */
  @Prop({ type: PickupFieldsSchema })
  pickup?: PickupFields;

  createdAt!: Date;
  updatedAt!: Date;
}

export type SettingsDocument = HydratedDocument<Settings>;
export const SettingsSchema = SchemaFactory.createForClass(Settings);
