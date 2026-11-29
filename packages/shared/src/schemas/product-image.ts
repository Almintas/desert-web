import { z } from 'zod';
import { objectIdSchema } from './common';

/** Maximum number of images per product. */
export const PRODUCT_IMAGE_MAX_COUNT = 8;

/** Maximum upload file size (checked in the browser before uploading). */
export const PRODUCT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/** Longest side after upload (Cloudinary incoming transformation, c_limit). */
export const PRODUCT_IMAGE_MAX_DIMENSION = 2000;

/** Formats Cloudinary accepts (signed `allowed_formats`). */
export const PRODUCT_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'] as const;
export type ProductImageFormat = (typeof PRODUCT_IMAGE_FORMATS)[number];

/** MIME types matching PRODUCT_IMAGE_FORMATS (for file selection and the browser check). */
export const PRODUCT_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

/** `<input type="file" accept>` value: MIME types and extensions (some browsers do not know the HEIC type). */
export const PRODUCT_IMAGE_ACCEPT = [
  ...PRODUCT_IMAGE_MIME_TYPES,
  ...PRODUCT_IMAGE_FORMATS.map((f) => `.${f}`),
].join(',');

/**
 * Whether the file can be uploaded (by MIME type or, if it is missing or generic, by extension).
 * Cloudinary does the final format check against the signed `allowed_formats`.
 */
export function isAllowedProductImageFile(file: { name: string; type: string }): boolean {
  if ((PRODUCT_IMAGE_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase())) {
    return true;
  }
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? '';
  const genericType = file.type === '' || file.type === 'application/octet-stream';
  return genericType && (PRODUCT_IMAGE_FORMATS as readonly string[]).includes(extension);
}

/**
 * POST /admin/products/:id/images: fields of the Cloudinary upload response (the browser forwards
 * them unchanged). The API checks `signature` (public_id + version, signed with the API secret),
 * the folder and `secureUrl`.
 */
export const attachProductImageInputSchema = z.object({
  publicId: z.string().min(1).max(300),
  version: z.number().int().positive(),
  /** Cloudinary response signature: SHA-1 (40) or SHA-256 (64) hex. */
  signature: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/, 'Netinkamas parašas'),
  width: z.number().int().positive().max(100_000),
  height: z.number().int().positive().max(100_000),
  format: z.enum(PRODUCT_IMAGE_FORMATS),
  bytes: z.number().int().positive(),
  secureUrl: z.url({ protocol: /^https$/ }).max(1000),
});
export type AttachProductImageInput = z.infer<typeof attachProductImageInputSchema>;

/** PUT /admin/products/:id/images/order: IDs of all existing images in the new order. */
export const reorderProductImagesInputSchema = z.object({
  imageIds: z
    .array(objectIdSchema)
    .max(PRODUCT_IMAGE_MAX_COUNT)
    .refine((ids) => new Set(ids).size === ids.length, 'Nuotrauka kartojasi'),
});
export type ReorderProductImagesInput = z.infer<typeof reorderProductImagesInputSchema>;

/**
 * POST /admin/uploads/product-image-signature response. The browser sends to `uploadUrl`
 * the file and exactly these parameters (`api_key`, `timestamp`, `signature`, `folder`,
 * `allowed_formats`, `transformation`); if any of them is changed, Cloudinary rejects the signature.
 */
export interface ProductImageUploadSignatureDto {
  cloudName: string;
  apiKey: string;
  uploadUrl: string;
  timestamp: number;
  signature: string;
  folder: string;
  allowedFormats: string;
  transformation: string;
}

/** Public image (for customers). The first one in the list is the main one. */
export interface PublicProductImageDto {
  url: string;
  width: number;
  height: number;
  /** Product name. */
  alt: string;
}

/** Admin image: with an ID (for routes) and Cloudinary data. */
export interface AdminProductImageDto {
  id: string;
  publicId: string;
  version: number;
  url: string;
  width: number;
  height: number;
  format: string;
  bytes: number;
  createdAt: string;
}

/** Error codes returned by the image routes (the `code` field in the error response). */
export const PRODUCT_IMAGE_ERROR_CODES = [
  /** 503: the API has no Cloudinary settings (only in development / tests; in production the API does not start). */
  'IMAGES_NOT_CONFIGURED',
  /** 404 */
  'PRODUCT_NOT_FOUND',
  /** 400: the Cloudinary response signature is invalid. */
  'INVALID_UPLOAD_SIGNATURE',
  /** 400: the image is not in our folder or `secureUrl` does not match our Cloudinary account. */
  'FOREIGN_IMAGE',
  /** 409: this image has already been added. */
  'DUPLICATE_IMAGE',
  /** 409: the product already has PRODUCT_IMAGE_MAX_COUNT images. */
  'IMAGE_LIMIT_REACHED',
  /** 404: the product has no such image. */
  'IMAGE_NOT_FOUND',
  /** 409: the ordering list does not match the existing images (someone has just changed them). */
  'IMAGE_SET_MISMATCH',
] as const;
export type ProductImageErrorCode = (typeof PRODUCT_IMAGE_ERROR_CODES)[number];

export interface CloudinaryImageUrlOptions {
  width: number;
  height?: number;
  /** Default: `fill` if a height is given, otherwise `limit`. */
  crop?: 'fill' | 'fit' | 'limit' | 'pad' | 'thumb';
}

const UPLOAD_SEGMENT = '/upload/';

/**
 * Delivery URL from a saved Cloudinary URL: inserts the transformation after `/upload/`
 * (`f_auto,q_auto,c_…,w_…,h_…`). `f_auto` picks a suitable format for the browser, so
 * HEIC images display everywhere too. A non-Cloudinary URL is returned unchanged.
 */
export function cloudinaryImageUrl(url: string, options: CloudinaryImageUrlOptions): string {
  const at = url.indexOf(UPLOAD_SEGMENT);
  if (at === -1) return url;
  const crop = options.crop ?? (options.height ? 'fill' : 'limit');
  const parts = ['f_auto', 'q_auto', `c_${crop}`];
  if (crop === 'fill' || crop === 'thumb') parts.push('g_auto');
  parts.push(`w_${Math.round(options.width)}`);
  if (options.height) parts.push(`h_${Math.round(options.height)}`);
  const head = url.slice(0, at + UPLOAD_SEGMENT.length);
  return `${head}${parts.join(',')}/${url.slice(at + UPLOAD_SEGMENT.length)}`;
}
