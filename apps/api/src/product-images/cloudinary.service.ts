import {
  PRODUCT_IMAGE_FORMATS,
  PRODUCT_IMAGE_MAX_DIMENSION,
  type ProductImageUploadSignatureDto,
} from '@desert-web/shared';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import type { Env } from '../config/env';
import { verifyCloudinaryResponseSignature } from './cloudinary-signature';
import type {
  CloudinaryAdminClient,
  CloudinaryDeleteResult,
  CloudinaryImagePage,
} from './image-cleanup';

export interface CloudinarySettings {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

/** Signed upload parameters, without timestamp. The client cannot change them. */
export const UPLOAD_ALLOWED_FORMATS = PRODUCT_IMAGE_FORMATS.join(',');
export const UPLOAD_TRANSFORMATION = `c_limit,h_${PRODUCT_IMAGE_MAX_DIMENSION},w_${PRODUCT_IMAGE_MAX_DIMENSION}`;

/**
 * A thin layer over the Cloudinary SDK. We do not use the global SDK configuration:
 * the credentials are passed to every call. The secret and full signatures
 * are never written to the logs.
 */
@Injectable()
export class CloudinaryService implements CloudinaryAdminClient {
  private readonly logger = new Logger(CloudinaryService.name);
  private readonly settings: CloudinarySettings | null;

  constructor(config: ConfigService<Env, true>) {
    const cloudName = config.get('CLOUDINARY_CLOUD_NAME', { infer: true });
    const apiKey = config.get('CLOUDINARY_API_KEY', { infer: true });
    const apiSecret = config.get('CLOUDINARY_API_SECRET', { infer: true });
    const folder = config.get('CLOUDINARY_FOLDER', { infer: true });
    this.settings =
      cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret, folder } : null;
  }

  /** The settings, or 503 IMAGES_NOT_CONFIGURED (in production the API does not start without them). */
  require(): CloudinarySettings {
    if (!this.settings) {
      throw new ServiceUnavailableException({
        code: 'IMAGES_NOT_CONFIGURED',
        message:
          'Nuotraukų įkėlimas nesukonfigūruotas: API trūksta CLOUDINARY_CLOUD_NAME, ' +
          'CLOUDINARY_API_KEY arba CLOUDINARY_API_SECRET.',
      });
    }
    return this.settings;
  }

  /** Signed parameters for a direct upload (browser → Cloudinary). */
  signUpload(now: Date = new Date()): ProductImageUploadSignatureDto {
    const s = this.require();
    const timestamp = Math.floor(now.getTime() / 1000);
    const params = {
      allowed_formats: UPLOAD_ALLOWED_FORMATS,
      folder: s.folder,
      timestamp,
      transformation: UPLOAD_TRANSFORMATION,
    };
    return {
      cloudName: s.cloudName,
      apiKey: s.apiKey,
      uploadUrl: `https://api.cloudinary.com/v1_1/${s.cloudName}/image/upload`,
      timestamp,
      signature: cloudinary.utils.api_sign_request(params, s.apiSecret),
      folder: s.folder,
      allowedFormats: UPLOAD_ALLOWED_FORMATS,
      transformation: UPLOAD_TRANSFORMATION,
    };
  }

  verifyResponseSignature(publicId: string, version: number, signature: string): boolean {
    return verifyCloudinaryResponseSignature(
      publicId,
      version,
      signature,
      this.require().apiSecret,
    );
  }

  /**
   * Deletes an image from Cloudinary. Best effort: an error is only logged
   * (the DB is already updated, and a leftover image in Cloudinary breaks nothing).
   */
  async destroyBestEffort(publicId: string): Promise<void> {
    const s = this.settings;
    if (!s) return;
    try {
      const options = { resource_type: 'image' as const, invalidate: true, ...credentials(s) };
      const result = (await cloudinary.uploader.destroy(publicId, options)) as
        { result?: string } | undefined;
      if (result?.result !== 'ok' && result?.result !== 'not found') {
        this.logger.warn(`Cloudinary destroy ${publicId}: unexpected response ${result?.result}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : JSON.stringify(error);
      this.logger.warn(`Cloudinary destroy ${publicId} failed: ${message}`);
    }
  }

  /** Admin API `resources`: one page of uploaded images (up to 500) with the given prefix. */
  async listImages(prefix: string, nextCursor?: string): Promise<CloudinaryImagePage> {
    const response = (await cloudinary.api.resources({
      resource_type: 'image',
      type: 'upload',
      prefix,
      max_results: 500,
      ...(nextCursor ? { next_cursor: nextCursor } : {}),
      ...credentials(this.require()),
    })) as {
      resources?: { public_id: string; created_at: string; bytes: number }[];
      next_cursor?: string;
    };
    return {
      images: (response.resources ?? []).map((r) => ({
        publicId: r.public_id,
        createdAt: r.created_at,
        bytes: r.bytes,
      })),
      nextCursor: response.next_cursor || undefined,
    };
  }

  /** Admin API `delete_resources` (up to 100 publicIds per call). */
  async deleteImages(publicIds: string[]): Promise<CloudinaryDeleteResult> {
    const response = (await cloudinary.api.delete_resources(publicIds, {
      resource_type: 'image',
      type: 'upload',
      invalidate: true,
      ...credentials(this.require()),
    })) as { deleted?: CloudinaryDeleteResult };
    return response.deleted ?? {};
  }
}

/** The SDK types do not describe credentials in the call options, but the SDK accepts them. */
function credentials(s: CloudinarySettings) {
  return { cloud_name: s.cloudName, api_key: s.apiKey, api_secret: s.apiSecret };
}
