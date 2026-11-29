import {
  type AdminProductInput,
  objectIdSchema,
  type AdminProductDto,
  type ProductErrorCode,
  slugify,
  type VariantInUseErrorBody,
} from '@desert-web/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
import { Product } from '../products/product.schema';
import { toAdminProductDto } from '../products/products.mapper';
import { SaleWindow } from '../sale-windows/sale-window.schema';

function productError(
  Exception: new (body: object) => Error,
  code: ProductErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
): Error {
  return new Exception({ code, message, ...extra });
}

const slugTaken = () =>
  productError(ConflictException, 'SLUG_TAKEN', 'Toks adresas jau naudojamas kito produkto');

/** Length of the generated slug base: leaves room for a suffix (-2, -3...) within 120 characters. */
const GENERATED_SLUG_BASE_MAX = 110;
/** How many times to retry if a concurrent creation took the slug just picked. */
const GENERATED_SLUG_ATTEMPTS = 5;

/** Slug base from the name; if the name has no letters or digits, "produktas". */
function slugBase(name: string): string {
  const base = slugify(name).slice(0, GENERATED_SLUG_BASE_MAX).replace(/-+$/, '');
  return base || 'produktas';
}

const productNotFound = () =>
  productError(NotFoundException, 'PRODUCT_NOT_FOUND', 'Produktas nerastas');

/** E11000 on the products.slug unique index (a race between the check and the write). */
function isDuplicateSlugError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  return e.code === 11000 && !!e.keyPattern && 'slug' in e.keyPattern;
}

/**
 * Fields the admin form changes. `images` is intentionally not here. Without `slug` in the input
 * the existing slug is not changed (the public address would change).
 */
function editableFields(input: AdminProductInput) {
  return {
    name: input.name,
    ...(input.slug ? { slug: input.slug } : {}),
    description: input.description,
    category: input.category,
    allergens: input.allergens,
    specialOrder: input.specialOrder,
    isActive: input.isActive,
  };
}

@Injectable()
export class AdminProductsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Product.name) private readonly productModel: Model<Product>,
    @InjectModel(SaleWindow.name) private readonly saleWindowModel: Model<SaleWindow>,
  ) {}

  /** All products, archived ones too, by name in Lithuanian alphabetical order. */
  async findAll(): Promise<AdminProductDto[]> {
    const products = await this.productModel
      .find()
      .collation({ locale: 'lt' })
      .sort({ name: 1, _id: 1 })
      .lean<Product[]>()
      .exec();
    return products.map(toAdminProductDto);
  }

  async findById(id: string): Promise<AdminProductDto> {
    if (!objectIdSchema.safeParse(id).success) throw productNotFound();
    const product = await this.productModel.findById(id).lean<Product>().exec();
    if (!product) throw productNotFound();
    return toAdminProductDto(product);
  }

  /**
   * With `slug` in the input: a taken slug returns 409 SLUG_TAKEN. Without it the slug is built from
   * the name, and a taken one gets a suffix ("tortas", "tortas-2", "tortas-3"...).
   */
  async create(input: AdminProductInput): Promise<AdminProductDto> {
    // A new product has no variants yet, so any `id` is foreign.
    const withId = input.variants.filter((v) => v.id).map((v) => v.id!);
    if (withId.length > 0) throw this.unknownVariants(withId);

    if (input.slug) {
      if (await this.productModel.exists({ slug: input.slug })) throw slugTaken();
      try {
        return await this.insert(input, input.slug);
      } catch (error) {
        if (isDuplicateSlugError(error)) throw slugTaken();
        throw error;
      }
    }

    const base = slugBase(input.name);
    for (let attempt = 0; attempt < GENERATED_SLUG_ATTEMPTS; attempt += 1) {
      try {
        return await this.insert(input, await this.freeSlug(base));
      } catch (error) {
        // A concurrent creation managed to take the same slug: pick another one.
        if (!isDuplicateSlugError(error)) throw error;
      }
    }
    throw slugTaken();
  }

  private async insert(input: AdminProductInput, slug: string): Promise<AdminProductDto> {
    const created = await this.productModel.create({
      ...editableFields(input),
      slug,
      variants: input.variants.map((v) => ({ name: v.name, priceCents: v.priceCents })),
    });
    return toAdminProductDto(created.toObject<Product>());
  }

  /** `base`, or if taken, the first free `base-N` (N from 2). */
  private async freeSlug(base: string): Promise<string> {
    // base consists only of [a-z0-9-], so it does not need escaping in the regex.
    const pattern = new RegExp(`^${base}(?:-\\d+)?$`);
    const docs = await this.productModel
      .find({ slug: pattern }, { slug: 1 })
      .lean<Pick<Product, 'slug'>[]>()
      .exec();
    const taken = new Set(docs.map((d) => d.slug));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
  }

  /**
   * Full update (without images).
   *
   * Variants: those with an `id` are updated in place (same _id, so sale window and order
   * references stay valid), those without an `id` are created, and those in the DB but no longer in the input
   * are removed, unless a draft or a not yet finished published window uses them.
   *
   * Changing a variant's priceCents does not affect existing sale windows: a window has its own
   * items[].priceCents, and orders keep a copy of the price.
   *
   * Transaction: we read the product, check the windows and write at once, so two
   * concurrent PUTs do not overwrite each other's variants (the second gets a WriteConflict and is retried).
   */
  async update(id: string, input: AdminProductInput): Promise<AdminProductDto> {
    if (!objectIdSchema.safeParse(id).success) throw productNotFound();

    try {
      const updated = await this.connection.transaction((session) =>
        this.updateInSession(id, input, session),
      );
      return toAdminProductDto(updated);
    } catch (error) {
      if (isDuplicateSlugError(error)) throw slugTaken();
      throw error;
    }
  }

  /**
   * The body of one update() transaction (separate so that tests can control the order of
   * transactions).
   *
   * Race with sale windows: here we read windows (whether a variant is used) and write the
   * product, while creating / editing a window reads the product and writes the window. Since neither
   * side writes what the other reads, MongoDB would not notice the conflict itself, and the window could
   * end up with a variant that was just removed. So the window transaction also WRITES this product
   * ($inc saleWindowLinkVersion, see AdminSaleWindowsService.linkProducts). Both transactions
   * change the same document, so the one writing later gets a WriteConflict and is retried:
   * the retried PUT already sees the new window and returns VARIANT_IN_USE, and the retried window
   * write sees the removed variant and returns VARIANT_NOT_FOUND.
   */
  async updateInSession(
    id: string,
    input: AdminProductInput,
    session: ClientSession,
  ): Promise<Product> {
    const existing = await this.productModel.findById(id).session(session).lean<Product>().exec();
    if (!existing) throw productNotFound();

    if (input.slug) {
      const slugOwner = await this.productModel
        .exists({ slug: input.slug, _id: { $ne: existing._id } })
        .session(session);
      if (slugOwner) throw slugTaken();
    }

    const existingById = new Map(existing.variants.map((v) => [v._id.toString(), v]));
    const unknown = input.variants.filter((v) => v.id && !existingById.has(v.id)).map((v) => v.id!);
    if (unknown.length > 0) throw this.unknownVariants(unknown);

    const keptIds = new Set(input.variants.filter((v) => v.id).map((v) => v.id!));
    const removedIds = existing.variants
      .filter((v) => !keptIds.has(v._id.toString()))
      .map((v) => v._id);
    await this.assertVariantsRemovable(existing._id, removedIds, session);

    const variants = input.variants.map((v) => ({
      _id: v.id ? existingById.get(v.id)!._id : new Types.ObjectId(),
      name: v.name,
      priceCents: v.priceCents,
    }));

    const updated = await this.productModel
      .findByIdAndUpdate(
        existing._id,
        { $set: { ...editableFields(input), variants } },
        { new: true, runValidators: true, session },
      )
      .lean<Product>()
      .exec();
    if (!updated) throw productNotFound();
    return updated;
  }

  /**
   * A variant cannot be removed while a draft window or a published window that has not
   * finished yet (closesAt in the future) uses it. Finished and cancelled windows do not block:
   * orders keep copies of the product and variant names and prices.
   */
  private async assertVariantsRemovable(
    productId: Types.ObjectId,
    variantIds: Types.ObjectId[],
    session: ClientSession,
  ): Promise<void> {
    if (variantIds.length === 0) return;

    const windows = await this.saleWindowModel
      .find(
        {
          items: { $elemMatch: { productId, variantId: { $in: variantIds } } },
          $or: [{ status: 'draft' }, { status: 'published', closesAt: { $gt: new Date() } }],
        },
        { title: 1, items: 1 },
      )
      .sort({ opensAt: 1 })
      .session(session)
      .lean<SaleWindow[]>()
      .exec();
    if (windows.length === 0) return;

    const removed = new Set(variantIds.map((v) => v.toString()));
    const inUse = new Set(
      windows.flatMap((w) =>
        w.items.map((i) => i.variantId.toString()).filter((v) => removed.has(v)),
      ),
    );
    const body: VariantInUseErrorBody = {
      code: 'VARIANT_IN_USE',
      message:
        'Šių variantų pašalinti negalima: jie naudojami juodraštiniuose arba dar ' +
        'nesibaigusiuose pardavimo languose. Pirmiau išimk juos iš tų langų.',
      variantIds: [...inUse],
      saleWindows: windows.map((w) => ({ id: w._id.toString(), title: w.title })),
    };
    throw new ConflictException(body);
  }

  private unknownVariants(variantIds: string[]): Error {
    return productError(
      BadRequestException,
      'VARIANT_NOT_FOUND',
      'Variantas nepriklauso šiam produktui',
      { variantIds },
    );
  }
}
