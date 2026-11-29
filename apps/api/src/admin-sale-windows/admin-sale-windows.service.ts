import {
  type AdminSaleWindowDto,
  type AdminSaleWindowInput,
  formatCalendarDay,
  formatPackages,
  getSaleWindowPhase,
  objectIdSchema,
  pickupDateBeforeClose,
  type SaleWindowErrorCode,
  shopToday,
} from '@desert-web/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
import { Order } from '../orders/order.schema';
import { Product } from '../products/product.schema';
import { pickupDatesOf, SaleWindow, type SaleWindowItem } from '../sale-windows/sale-window.schema';
import { type OrderStats, toAdminSaleWindowDto } from './admin-sale-windows.mapper';

function windowError(
  Exception: new (body: object) => Error,
  code: SaleWindowErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
): Error {
  return new Exception({ code, message, ...extra });
}

const notFound = () =>
  windowError(NotFoundException, 'SALE_WINDOW_NOT_FOUND', 'Pardavimo langas nerastas');

const invalidStatus = (message: string) =>
  windowError(ConflictException, 'INVALID_STATUS', message);

const hasOrders = (message: string) => windowError(ConflictException, 'WINDOW_HAS_ORDERS', message);

const pickupDateRequired = (message: string) =>
  windowError(ConflictException, 'PICKUP_DATE_REQUIRED', message);

/** Each pickup day is not earlier than the closing day (Vilnius calendar). */
function assertPickupDatesAfterClose(pickupDates: readonly string[], closesAt: Date): void {
  const early = pickupDateBeforeClose(pickupDates, closesAt);
  if (!early) return;
  const closesDate = shopToday(closesAt);
  throw windowError(
    BadRequestException,
    'PICKUP_DATE_BEFORE_CLOSE',
    `Atsiėmimo diena (${formatCalendarDay(early)}) negali būti ankstesnė už lango uždarymo dieną (${formatCalendarDay(closesDate)}).`,
    { pickupDate: early, closesDate },
  );
}

/** A published window must have at least one pickup day, and all of them must be valid. */
function assertPublishable(pickupDates: readonly string[], closesAt: Date): void {
  if (pickupDates.length === 0) {
    throw pickupDateRequired(
      'Pridėk bent vieną atsiėmimo dieną: be jos pirkėjai nežinos, kada atsiimti užsakymą.',
    );
  }
  assertPickupDatesAfterClose(pickupDates, closesAt);
}

const NOT_CANCELLED = { $ne: 'cancelled' } as const;

const MINUTE_MS = 60_000;

/**
 * The admin form sends times with minute precision (datetime-local), while "Atidaryti dabar" /
 * "Uždaryti dabar" save them with seconds. If the submitted time equals the saved one
 * truncated to the minute, we treat it as unchanged and keep the saved one (with seconds).
 * Otherwise an unchanged window would "shift" back to the start of the minute: e.g. a window
 * that was just opened would "open" earlier than it actually did.
 */
function keepStoredSeconds(input: AdminSaleWindowInput, stored: SaleWindow): AdminSaleWindowInput {
  const keep = (submitted: Date, prev: Date): Date =>
    submitted.getTime() === Math.floor(prev.getTime() / MINUTE_MS) * MINUTE_MS ? prev : submitted;

  let opensAt = keep(input.opensAt, stored.opensAt);
  let closesAt = keep(input.closesAt, stored.closesAt);
  // In theory the saved seconds could break the ordering: then we take the submitted times.
  if (closesAt <= opensAt) ({ opensAt, closesAt } = input);

  return { ...input, opensAt, closesAt };
}

@Injectable()
export class AdminSaleWindowsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(SaleWindow.name) private readonly saleWindowModel: Model<SaleWindow>,
    @InjectModel(Product.name) private readonly productModel: Model<Product>,
    @InjectModel(Order.name) private readonly orderModel: Model<Order>,
  ) {}

  /** All windows, newest opensAt first. */
  async findAll(): Promise<AdminSaleWindowDto[]> {
    const windows = await this.saleWindowModel
      .find()
      .sort({ opensAt: -1, _id: -1 })
      .lean<SaleWindow[]>()
      .exec();
    return this.toDtos(windows);
  }

  async findById(id: string): Promise<AdminSaleWindowDto> {
    if (!objectIdSchema.safeParse(id).success) throw notFound();
    const w = await this.saleWindowModel.findById(id).lean<SaleWindow>().exec();
    if (!w) throw notFound();
    return (await this.toDtos([w]))[0]!;
  }

  /** A new window is always created as a draft. */
  async create(input: AdminSaleWindowInput): Promise<AdminSaleWindowDto> {
    const created = await this.connection.transaction((s) => this.createInSession(input, s));
    return (await this.toDtos([created]))[0]!;
  }

  async createInSession(input: AdminSaleWindowInput, session: ClientSession): Promise<SaleWindow> {
    assertPickupDatesAfterClose(input.pickupDates, input.closesAt);
    await this.assertItemsValid(input.items, new Set(), session);
    await this.linkProducts(input.items, session);
    const [created] = await this.saleWindowModel.create(
      [
        {
          ...this.windowFields(input),
          status: 'draft',
          items: input.items.map((i) => ({
            ...this.itemFields(i),
            quantityAvailable: i.quantityTotal,
          })),
        },
      ],
      { session },
    );
    return created!.toObject<SaleWindow>();
  }

  /**
   * Full update. Items are matched by variantId:
   * - new item: quantityAvailable = quantityTotal;
   * - existing: quantityAvailable changes by as much as quantityTotal (the sold quantity
   *   stays), and the new quantityTotal cannot be less than sold;
   * - removed: only if no non-cancelled orders contain it.
   * The price (and the gift wrap price and toggles) can be changed freely: orders keep a copy of the price,
   * so this affects only new ones.
   *
   * Concurrent orders: the transaction reads and writes the window document, while an order
   * decreases quantityAvailable in it. Both write the same document, so one gets a
   * WriteConflict and is retried with the latest quantities (no lost updates).
   */
  async update(id: string, input: AdminSaleWindowInput): Promise<AdminSaleWindowDto> {
    if (!objectIdSchema.safeParse(id).success) throw notFound();
    const updated = await this.connection.transaction((s) => this.updateInSession(id, input, s));
    return (await this.toDtos([updated]))[0]!;
  }

  async updateInSession(
    id: string,
    input: AdminSaleWindowInput,
    session: ClientSession,
  ): Promise<SaleWindow> {
    const stored = await this.loadEditable(id, session);
    input = keepStoredSeconds(input, stored);
    // Published window: the days cannot be left empty, and a changed closing time is checked.
    if (stored.status === 'published') assertPublishable(input.pickupDates, input.closesAt);
    else assertPickupDatesAfterClose(input.pickupDates, input.closesAt);
    await this.assertRemovedPickupDatesUnused(stored, input.pickupDates, session);
    const storedByVariant = new Map(stored.items.map((i) => [i.variantId.toString(), i]));
    await this.assertItemsValid(input.items, new Set(storedByVariant.keys()), session);

    const inputVariants = new Set(input.items.map((i) => i.variantId));
    const removed = stored.items.filter((i) => !inputVariants.has(i.variantId.toString()));
    if (removed.length > 0) {
      const ordered = await this.orderedVariantIds(
        stored._id,
        removed.map((i) => i.variantId),
        session,
      );
      if (ordered.length > 0) {
        throw windowError(
          ConflictException,
          'ITEM_HAS_ORDERS',
          'Prekės, kurią jau užsakė pirkėjai, iš lango išimti negalima. Vietoj to nustatyk ' +
            'jos kiekį lygų parduotam.',
          { variantId: ordered[0], variantIds: ordered },
        );
      }
    }

    const items = input.items.map((i) => {
      const prev = storedByVariant.get(i.variantId);
      if (!prev) return { ...this.itemFields(i), quantityAvailable: i.quantityTotal };
      const sold = prev.quantityTotal - prev.quantityAvailable;
      if (i.quantityTotal < sold) {
        throw windowError(
          ConflictException,
          'QUANTITY_BELOW_SOLD',
          `Kiekis negali būti mažesnis nei jau parduota (${formatPackages(sold)})`,
          { variantId: i.variantId, sold, requestedTotal: i.quantityTotal },
        );
      }
      return { ...this.itemFields(i), quantityAvailable: i.quantityTotal - sold };
    });

    await this.linkProducts(input.items, session);
    // Fulfillment fields are changed one by one: old pickup fields (pickupLocation etc.)
    // stay untouched in the document.
    const { fulfillment, ...fields } = this.windowFields(input);
    const updated = await this.saleWindowModel
      .findByIdAndUpdate(
        stored._id,
        {
          $set: {
            ...fields,
            'fulfillment.pickupAvailable': fulfillment.pickupAvailable,
            'fulfillment.deliveryAvailable': fulfillment.deliveryAvailable,
            items,
          },
        },
        { new: true, runValidators: true, session },
      )
      .lean<SaleWindow>()
      .exec();
    if (!updated) throw notFound();
    return updated;
  }

  /** draft -> published. Published windows may overlap. */
  publish(id: string): Promise<AdminSaleWindowDto> {
    return this.mutate(id, async (w, _session, now) => {
      if (w.status !== 'draft') throw invalidStatus('Paskelbti galima tik juodraštį');
      if (w.closesAt <= now) {
        throw invalidStatus('Lango pabaiga jau praėjo. Pirmiau pakeisk lango laikus.');
      }
      assertPublishable(pickupDatesOf(w), w.closesAt);
      return { status: 'published' };
    });
  }

  /** published -> draft, only if the window has no non-cancelled orders. */
  unpublish(id: string): Promise<AdminSaleWindowDto> {
    return this.mutate(id, async (w, session) => {
      if (w.status !== 'published') throw invalidStatus('Langas nėra paskelbtas');
      if ((await this.countOrders(w._id, session)) > 0) {
        throw hasOrders('Lange jau yra užsakymų, todėl grąžinti į juodraštį negalima');
      }
      return { status: 'draft' };
    });
  }

  /** draft / published -> cancelled, only if there are no non-cancelled orders. */
  cancel(id: string): Promise<AdminSaleWindowDto> {
    return this.mutate(id, async (w, session) => {
      if ((await this.countOrders(w._id, session)) > 0) {
        throw hasOrders(
          'Lange jau yra užsakymų, todėl atšaukti negalima. Pirmiau reikia atšaukti užsakymus.',
        );
      }
      return { status: 'cancelled' };
    });
  }

  /** opensAt = now, and publishes. */
  openNow(id: string): Promise<AdminSaleWindowDto> {
    return this.mutate(id, async (w, _session, now) => {
      if (getSaleWindowPhase(w, now) === 'open') throw invalidStatus('Langas jau atidarytas');
      if (w.closesAt <= now) {
        throw invalidStatus('Lango pabaiga jau praėjo. Pirmiau pakeisk uždarymo laiką.');
      }
      assertPublishable(pickupDatesOf(w), w.closesAt);
      return { status: 'published', opensAt: now };
    });
  }

  /** closesAt = now for a published window that is currently open. */
  closeNow(id: string): Promise<AdminSaleWindowDto> {
    return this.mutate(id, async (w, _session, now) => {
      if (getSaleWindowPhase(w, now) !== 'open') {
        throw invalidStatus('Uždaryti galima tik šiuo metu atidarytą langą');
      }
      return { closesAt: now };
    });
  }

  /** Only a draft without orders. */
  async remove(id: string): Promise<void> {
    if (!objectIdSchema.safeParse(id).success) throw notFound();
    await this.connection.transaction(async (session) => {
      const w = await this.loadEditable(id, session);
      if (w.status !== 'draft') throw invalidStatus('Ištrinti galima tik juodraštį');
      if ((await this.countOrders(w._id, session)) > 0) {
        throw hasOrders('Lange yra užsakymų, todėl ištrinti negalima');
      }
      await this.saleWindowModel.deleteOne({ _id: w._id }, { session }).exec();
    });
  }

  /**
   * Shared status action: reads the window in a transaction, `change` checks the rules
   * and returns the fields to change. The time is taken at each (possibly retried) attempt.
   */
  private async mutate(
    id: string,
    change: (
      w: SaleWindow,
      session: ClientSession,
      now: Date,
    ) => Promise<Partial<Pick<SaleWindow, 'status' | 'opensAt' | 'closesAt'>>>,
  ): Promise<AdminSaleWindowDto> {
    if (!objectIdSchema.safeParse(id).success) throw notFound();
    const updated = await this.connection.transaction(async (session) => {
      const now = new Date();
      const w = await this.loadEditable(id, session);
      const patch = await change(w, session, now);
      const result = await this.saleWindowModel
        .findByIdAndUpdate(w._id, { $set: patch }, { new: true, session })
        .lean<SaleWindow>()
        .exec();
      if (!result) throw notFound();
      return result;
    });
    return (await this.toDtos([updated]))[0]!;
  }

  /** The window in a transaction; a cancelled one is read-only. */
  private async loadEditable(id: string, session: ClientSession): Promise<SaleWindow> {
    const w = await this.saleWindowModel.findById(id).session(session).lean<SaleWindow>().exec();
    if (!w) throw notFound();
    if (w.status === 'cancelled') {
      throw windowError(
        ConflictException,
        'WINDOW_CANCELLED',
        'Atšauktas langas tik skaitomas: jo keisti negalima',
      );
    }
    return w;
  }

  /**
   * The product must exist, the variant must belong to it, and the product must be active.
   * An archived product is allowed only if that item was already in the window (`existingVariants`):
   * such an item stays and is sold until the admin removes it.
   */
  private async assertItemsValid(
    items: AdminSaleWindowInput['items'],
    existingVariants: Set<string>,
    session: ClientSession,
  ): Promise<void> {
    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await this.productModel
      .find({ _id: { $in: productIds } }, { isActive: 1, variants: 1 })
      .session(session)
      .lean<Product[]>()
      .exec();
    const byId = new Map(products.map((p) => [p._id.toString(), p]));

    for (const item of items) {
      const product = byId.get(item.productId);
      const extra = { variantId: item.variantId };
      if (!product) {
        throw windowError(BadRequestException, 'PRODUCT_NOT_FOUND', 'Produktas nerastas', extra);
      }
      if (!product.variants.some((v) => v._id.equals(item.variantId))) {
        throw windowError(
          BadRequestException,
          'VARIANT_NOT_FOUND',
          'Variantas nepriklauso produktui (galbūt jis ką tik pašalintas)',
          extra,
        );
      }
      if (!product.isActive && !existingVariants.has(item.variantId)) {
        throw windowError(
          BadRequestException,
          'PRODUCT_INACTIVE',
          'Archyvuoto produkto į langą pridėti negalima',
          extra,
        );
      }
    }
  }

  /**
   * Really changes (not a no-op) every product listed in the window, so that a concurrent
   * product PUT (AdminProductsService.updateInSession) conflicts with this transaction.
   *
   * Without this: the PUT reads the windows ("variant not used") and writes the product, while this
   * transaction reads the product ("variant exists") and writes the window. Neither writes what
   * the other reads, so both would commit and the window would reference a removed variant (write
   * skew). With $inc both write the product document: the later one gets a WriteConflict
   * (TransientTransactionError) and is retried, and on retry it already sees the other's result.
   * Test: test/admin-sale-windows.concurrency.spec.ts.
   */
  private async linkProducts(
    items: AdminSaleWindowInput['items'],
    session: ClientSession,
  ): Promise<void> {
    const productIds = [...new Set(items.map((i) => i.productId))];
    await this.productModel
      .updateMany(
        { _id: { $in: productIds } },
        { $inc: { saleWindowLinkVersion: 1 } },
        { session, timestamps: false },
      )
      .exec();
  }

  /** Pickup days being removed must not have non-cancelled orders. */
  private async assertRemovedPickupDatesUnused(
    stored: SaleWindow,
    pickupDates: readonly string[],
    session: ClientSession,
  ): Promise<void> {
    const removed = pickupDatesOf(stored).filter((d) => !pickupDates.includes(d));
    if (removed.length === 0) return;
    const used = (
      (await this.orderModel
        .distinct('pickupDate', {
          saleWindowId: stored._id,
          status: NOT_CANCELLED,
          pickupDate: { $in: removed },
        })
        .session(session)
        .exec()) as string[]
    ).sort();
    if (used.length === 0) return;
    throw windowError(
      ConflictException,
      'PICKUP_DATE_HAS_ORDERS',
      used.length === 1
        ? `Atsiėmimo dienos ${formatCalendarDay(used[0]!)} pašalinti negalima: ją jau pasirinko pirkėjai.`
        : `Atsiėmimo dienų ${used.map(formatCalendarDay).join(', ')} pašalinti negalima: jas jau pasirinko pirkėjai.`,
      { pickupDates: used },
    );
  }

  private async countOrders(windowId: Types.ObjectId, session: ClientSession): Promise<number> {
    return this.orderModel
      .countDocuments({ saleWindowId: windowId, status: NOT_CANCELLED })
      .session(session)
      .exec();
  }

  /** Which of `variantIds` have non-cancelled orders in this window. */
  private async orderedVariantIds(
    windowId: Types.ObjectId,
    variantIds: Types.ObjectId[],
    session: ClientSession,
  ): Promise<string[]> {
    const found = await this.orderModel
      .distinct('items.variantId', {
        saleWindowId: windowId,
        status: NOT_CANCELLED,
        'items.variantId': { $in: variantIds },
      })
      .session(session)
      .exec();
    const wanted = new Set(variantIds.map((v) => v.toString()));
    return (found as Types.ObjectId[]).map((v) => v.toString()).filter((v) => wanted.has(v));
  }

  private windowFields(input: AdminSaleWindowInput) {
    const f = input.fulfillment;
    return {
      title: input.title,
      opensAt: input.opensAt,
      closesAt: input.closesAt,
      fulfillment: { pickupAvailable: f.pickupAvailable, deliveryAvailable: f.deliveryAvailable },
      // Like item prices: can be changed at any time, orders keep a copy.
      giftWrap: { enabled: input.giftWrap.enabled, priceCents: input.giftWrap.priceCents },
      // The schema has already sorted them and checked uniqueness.
      pickupDates: input.pickupDates,
    };
  }

  private itemFields(
    i: AdminSaleWindowInput['items'][number],
  ): Omit<SaleWindowItem, 'quantityAvailable'> {
    return {
      productId: new Types.ObjectId(i.productId),
      variantId: new Types.ObjectId(i.variantId),
      priceCents: i.priceCents,
      quantityTotal: i.quantityTotal,
      giftWrapAllowed: i.giftWrapAllowed,
    };
  }

  private async toDtos(windows: SaleWindow[]): Promise<AdminSaleWindowDto[]> {
    if (windows.length === 0) return [];
    const now = new Date();
    const productIds = [
      ...new Set(windows.flatMap((w) => w.items.map((i) => i.productId.toString()))),
    ];
    const windowIds = windows.map((w) => w._id);
    const [products, [facets]] = await Promise.all([
      this.productModel
        .find({ _id: { $in: productIds } })
        .lean<Product[]>()
        .exec(),
      this.orderModel
        .aggregate<{
          perWindow: { _id: Types.ObjectId; count: number }[];
          perItem: { _id: { w: Types.ObjectId; v: Types.ObjectId }; count: number }[];
        }>([
          { $match: { saleWindowId: { $in: windowIds }, status: NOT_CANCELLED } },
          {
            $facet: {
              perWindow: [{ $group: { _id: '$saleWindowId', count: { $sum: 1 } } }],
              perItem: [
                { $unwind: '$items' },
                {
                  $group: {
                    _id: { w: '$saleWindowId', v: '$items.variantId' },
                    count: { $sum: 1 },
                  },
                },
              ],
            },
          },
        ])
        .exec(),
    ]);
    const productsById = new Map(products.map((p) => [p._id.toString(), p]));

    return windows.map((w) => {
      const key = w._id.toString();
      const stats: OrderStats = {
        ordersCount: facets?.perWindow.find((p) => p._id.toString() === key)?.count ?? 0,
        ordersByVariant: new Map(
          (facets?.perItem ?? [])
            .filter((p) => p._id.w.toString() === key)
            .map((p) => [p._id.v.toString(), p.count]),
        ),
      };
      return toAdminSaleWindowDto(w, productsById, stats, now);
    });
  }
}
