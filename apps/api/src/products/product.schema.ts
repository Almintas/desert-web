import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';

/**
 * A Cloudinary image. Each has its own _id, so that routes do not need the publicId
 * (it contains slashes). The first one in the array is the main one.
 */
@Schema()
export class ProductImage {
  _id!: Types.ObjectId;

  @Prop({ required: true })
  publicId!: string;

  @Prop({ required: true })
  version!: number;

  /** Cloudinary secure_url (without transformations; for delivery see cloudinaryImageUrl from shared). */
  @Prop({ required: true })
  url!: string;

  @Prop({ required: true })
  width!: number;

  @Prop({ required: true })
  height!: number;

  @Prop({ required: true })
  format!: string;

  @Prop({ required: true })
  bytes!: number;

  @Prop({ required: true, default: () => new Date() })
  createdAt!: Date;
}
export const ProductImageSchema = SchemaFactory.createForClass(ProductImage);

@Schema()
export class ProductVariant {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, min: 0 })
  priceCents!: number;
}
export const ProductVariantSchema = SchemaFactory.createForClass(ProductVariant);

@Schema({ _id: false })
export class ProductSpecialOrder {
  @Prop({ default: false })
  enabled!: boolean;

  @Prop({ default: 1, min: 1 })
  minQuantity!: number;
}
export const ProductSpecialOrderSchema = SchemaFactory.createForClass(ProductSpecialOrder);

@Schema({ collection: 'products', timestamps: true })
export class Product {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, trim: true, lowercase: true })
  slug!: string;

  @Prop({ default: '' })
  description!: string;

  @Prop({ required: true, trim: true })
  category!: string;

  @Prop({ type: [ProductImageSchema], default: [] })
  images!: ProductImage[];

  @Prop({ type: [String], default: [] })
  allergens!: string[];

  @Prop({ type: [ProductVariantSchema], default: [] })
  variants!: ProductVariant[];

  @Prop({ type: ProductSpecialOrderSchema, default: () => ({}) })
  specialOrder!: ProductSpecialOrder;

  @Prop({ default: true })
  isActive!: boolean;

  /**
   * Only for causing a conflict, not for data. Every window create / edit transaction
   * increments this field for all products listed in the window. This way the window transaction and
   * the product PUT transaction (admin-products) write the same document, and MongoDB aborts one of
   * them with a WriteConflict (otherwise there would be "write skew": each reads what the other
   * writes, but neither writes what the other reads). See AdminSaleWindowsService.
   */
  @Prop({ default: 0 })
  saleWindowLinkVersion!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);

ProductSchema.index({ isActive: 1, category: 1 });
// The same Cloudinary image cannot belong to two products (removing one would also
// delete the other's image). Within one document duplicates are rejected by the add condition.
ProductSchema.index(
  { 'images.publicId': 1 },
  { unique: true, partialFilterExpression: { 'images.publicId': { $exists: true } } },
);
