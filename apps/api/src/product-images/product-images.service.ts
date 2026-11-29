import {
  type AdminProductDto,
  type AttachProductImageInput,
  objectIdSchema,
  PRODUCT_IMAGE_MAX_COUNT,
  type ProductImageErrorCode,
} from '@desert-web/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
import { Product, type ProductImage } from '../products/product.schema';
import { toAdminProductDto } from '../products/products.mapper';
import { CloudinaryService } from './cloudinary.service';

function imageError(
  Exception: new (body: object) => Error,
  code: ProductImageErrorCode,
  message: string,
): Error {
  return new Exception({ code, message });
}

const productNotFound = () =>
  imageError(NotFoundException, 'PRODUCT_NOT_FOUND', 'Produktas nerastas');
const imageNotFound = () =>
  imageError(NotFoundException, 'IMAGE_NOT_FOUND', 'Nuotrauka nerasta: galbūt ji jau pašalinta');
const duplicateImage = () =>
  imageError(ConflictException, 'DUPLICATE_IMAGE', 'Ši nuotrauka jau pridėta');
const limitReached = () =>
  imageError(
    ConflictException,
    'IMAGE_LIMIT_REACHED',
    `Produktas jau turi ${PRODUCT_IMAGE_MAX_COUNT} nuotraukas: daugiau pridėti negalima`,
  );

/** E11000 on the images.publicId unique index (the same image in another product). */
function isDuplicateImageError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  return e.code === 11000 && !!e.keyPattern && 'images.publicId' in e.keyPattern;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Product images. Images of archived products can be managed too.
 * The product PUT (AdminProductsService) never touches `images`, so there are no
 * conflicts with it; only these routes see each other's changes.
 */
@Injectable()
export class ProductImagesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Product.name) private readonly productModel: Model<Product>,
    private readonly cloudinary: CloudinaryService,
  ) {}

  /**
   * Appends an image uploaded to Cloudinary. First we check that the response was really
   * signed by Cloudinary with our secret, that the image is in our folder and the URL is from our account.
   *
   * The limit and duplicates are checked with a single conditional update (`images.<MAX-1>` does not exist
   * and there is no such publicId yet), so two concurrent additions to 7 images cannot
   * both pass: MongoDB document updates are atomic, the second no longer matches the condition.
   */
  async attach(productId: string, input: AttachProductImageInput): Promise<AdminProductDto> {
    const settings = this.cloudinary.require();
    if (!objectIdSchema.safeParse(productId).success) throw productNotFound();

    if (!this.cloudinary.verifyResponseSignature(input.publicId, input.version, input.signature)) {
      throw imageError(
        BadRequestException,
        'INVALID_UPLOAD_SIGNATURE',
        'Įkėlimo parašas neteisingas: įkelk nuotrauką iš naujo',
      );
    }

    const insideFolder =
      input.publicId.startsWith(`${settings.folder}/`) &&
      input.publicId.length > settings.folder.length + 1 &&
      !input.publicId.split('/').some((part) => part === '' || part === '.' || part === '..');
    const expectedUrl = new RegExp(
      `^https://res\\.cloudinary\\.com/${escapeRegExp(settings.cloudName)}/image/upload/` +
        `v${input.version}/${escapeRegExp(input.publicId)}\\.${escapeRegExp(input.format)}$`,
    );
    if (!insideFolder || !expectedUrl.test(input.secureUrl)) {
      throw imageError(
        BadRequestException,
        'FOREIGN_IMAGE',
        'Nuotrauka įkelta ne į šios parduotuvės Cloudinary katalogą',
      );
    }

    const id = new Types.ObjectId(productId);
    const image: Omit<ProductImage, '_id'> & { _id: Types.ObjectId } = {
      _id: new Types.ObjectId(),
      publicId: input.publicId,
      version: input.version,
      url: input.secureUrl,
      width: input.width,
      height: input.height,
      format: input.format,
      bytes: input.bytes,
      createdAt: new Date(),
    };

    let updated: Product | null;
    try {
      updated = await this.productModel
        .findOneAndUpdate(
          {
            _id: id,
            'images.publicId': { $ne: input.publicId },
            [`images.${PRODUCT_IMAGE_MAX_COUNT - 1}`]: { $exists: false },
          },
          { $push: { images: image } },
          { new: true },
        )
        .lean<Product>()
        .exec();
    } catch (error) {
      if (isDuplicateImageError(error)) throw duplicateImage();
      throw error;
    }

    if (!updated) {
      // The condition did not match: find out why (only for the message; the DB has already decided).
      const current = await this.productModel.findById(id, { images: 1 }).lean<Product>().exec();
      if (!current) throw productNotFound();
      if (current.images.some((i) => i.publicId === input.publicId)) throw duplicateImage();
      throw limitReached();
    }
    return toAdminProductDto(updated);
  }

  /**
   * Removes an image from the product, and after a successful transaction deletes it from Cloudinary
   * (best effort: a Cloudinary error does not fail the request, it is only logged).
   */
  async remove(productId: string, imageId: string): Promise<AdminProductDto> {
    this.cloudinary.require();
    if (!objectIdSchema.safeParse(productId).success) throw productNotFound();
    if (!objectIdSchema.safeParse(imageId).success) throw imageNotFound();

    const { product, removed } = await this.connection.transaction((session) =>
      this.removeInSession(productId, imageId, session),
    );
    await this.cloudinary.destroyBestEffort(removed.publicId);
    return toAdminProductDto(product);
  }

  private async removeInSession(
    productId: string,
    imageId: string,
    session: ClientSession,
  ): Promise<{ product: Product; removed: ProductImage }> {
    const existing = await this.productModel
      .findById(productId, { images: 1 })
      .session(session)
      .lean<Product>()
      .exec();
    if (!existing) throw productNotFound();
    const removed = existing.images.find((i) => i._id.toString() === imageId);
    if (!removed) throw imageNotFound();

    const product = await this.productModel
      .findOneAndUpdate(
        { _id: existing._id },
        { $pull: { images: { _id: removed._id } } },
        { new: true, session },
      )
      .lean<Product>()
      .exec();
    if (!product) throw productNotFound();
    return { product, removed };
  }

  /**
   * New order. `imageIds` must be exactly the current set of images, otherwise 409
   * (the admin saw a stale list). Transaction: if an image is added or removed at the same time,
   * both write the same document, so one gets a WriteConflict and is retried with the
   * latest list (and then gets 409 if the set has changed).
   */
  async reorder(productId: string, imageIds: string[]): Promise<AdminProductDto> {
    this.cloudinary.require();
    if (!objectIdSchema.safeParse(productId).success) throw productNotFound();

    const product = await this.connection.transaction(async (session) => {
      const existing = await this.productModel
        .findById(productId, { images: 1 })
        .session(session)
        .lean<Product>()
        .exec();
      if (!existing) throw productNotFound();

      const byId = new Map(existing.images.map((i) => [i._id.toString(), i]));
      const sameSet =
        imageIds.length === existing.images.length && imageIds.every((id) => byId.has(id));
      if (!sameSet) {
        throw imageError(
          ConflictException,
          'IMAGE_SET_MISMATCH',
          'Nuotraukos ką tik pasikeitė: atnaujink puslapį ir bandyk dar kartą',
        );
      }

      const updated = await this.productModel
        .findOneAndUpdate(
          { _id: existing._id },
          { $set: { images: imageIds.map((id) => byId.get(id)!) } },
          { new: true, session },
        )
        .lean<Product>()
        .exec();
      if (!updated) throw productNotFound();
      return updated;
    });
    return toAdminProductDto(product);
  }
}
