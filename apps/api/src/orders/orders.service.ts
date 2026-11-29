import { randomBytes } from 'node:crypto';
import {
  type CreateOrderInput,
  type CreateOrderResponse,
  formatCalendarDay,
  getShopYear,
  isSaleWindowOpen,
  normalizeEmail,
  normalizePhone,
  type OrderAccessDto,
  type OrderErrorCode,
  type OrderItemProblemDto,
  type PaymentMethod,
} from '@desert-web/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type ClientSession, type Connection, type Model, mongo, type Types } from 'mongoose';
import { CountersService } from '../counters/counters.service';
import { OrderNotificationsService } from '../notifications/order-notifications.service';
import { Product } from '../products/product.schema';
import {
  giftWrapAllowedOf,
  giftWrapOf,
  pickupDatesOf,
  SaleWindow,
  type SaleWindowItem,
} from '../sale-windows/sale-window.schema';
import { TurnstileService } from '../turnstile/turnstile.service';
import { Order, type OrderItem } from './order.schema';
import { toOrderAccessDto, toOrderDto } from './orders.mapper';

/** An order line matched with the window item. */
interface OrderLine {
  variantId: string;
  quantity: number;
  /** How many units to gift-wrap (the schema has already ensured 0..quantity). */
  giftWrapQuantity: number;
  windowItem: SaleWindowItem;
}

const ACCESS_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

function orderError(
  Exception: new (body: object) => Error,
  code: OrderErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
): Error {
  return new Exception({ code, message, ...extra });
}

/**
 * An item error with `details.items` (which lines and how many are still allowed). The first line's
 * `variantId` is also kept at the top level (for compatibility with older clients).
 */
function itemError(
  Exception: new (body: object) => Error,
  code: OrderErrorCode,
  message: string,
  items: OrderItemProblemDto[],
  extra: Record<string, unknown> = {},
): Error {
  return orderError(Exception, code, message, {
    variantId: items[0]?.variantId,
    ...extra,
    details: { items },
  });
}

const PAYMENT_METHOD: PaymentMethod = 'on_pickup';

/** Order totals from the line copies: items + gift wrapping. */
function sumTotals(items: OrderItem[]) {
  const itemsTotalCents = items.reduce((sum, i) => sum + i.lineTotalCents, 0);
  const giftWrapTotalCents = items.reduce((sum, i) => sum + (i.giftWrapTotalCents ?? 0), 0);
  return { itemsTotalCents, giftWrapTotalCents, totalCents: itemsTotalCents + giftWrapTotalCents };
}

/** A result with a flag saying whether the order was created now (201) or found by clientRequestId (200). */
export interface CreateOrderResult {
  response: CreateOrderResponse;
  created: boolean;
}

const isDuplicateKeyError = (error: unknown): boolean =>
  error instanceof mongo.MongoServerError && error.code === 11000;

@Injectable()
export class OrdersService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Order.name) private readonly orderModel: Model<Order>,
    @InjectModel(SaleWindow.name) private readonly saleWindowModel: Model<SaleWindow>,
    @InjectModel(Product.name) private readonly productModel: Model<Product>,
    private readonly countersService: CountersService,
    private readonly turnstile: TurnstileService,
    private readonly notifications: OrderNotificationsService,
  ) {}

  /**
   * Creates an order in an open sale window.
   *
   * Everything happens in one transaction: the window check, the quantity reservation (a single
   * atomic updateOne with the condition quantityAvailable >= quantity) and the order write.
   * Every order writes to the same window document, so concurrent orders
   * in the same window get a WriteConflict and the driver retries the transaction. This way
   * quantities are always computed from the latest data. The customer can buy as many as they want:
   * only the window's remaining stock limits it.
   */
  async create(
    input: CreateOrderInput,
    context: { clientIp?: string } = {},
  ): Promise<CreateOrderResult> {
    // A retry of an already created order (same clientRequestId, window and email)
    // is returned without Turnstile: a customer whose response got lost must not get an error.
    const replay = await this.findByClientRequestId(input);
    if (replay) return replay;

    // Only for a new order: the token is checked BEFORE the transaction, so on failure
    // nothing is reserved. idempotency_key = clientRequestId, so that a concurrent duplicate of the same
    // submission (a double click) does not get timeout-or-duplicate.
    await this.turnstile.verify(input.turnstileToken, {
      remoteIp: context.clientIp,
      idempotencyKey: input.clientRequestId,
    });

    try {
      const { order, ...result } = await this.createOnce(input);
      // Only for a new order and only after the commit: the transaction may have been retried, but
      // createOnce returns the result of the last (successful) attempt. Emails are sent in the background.
      if (result.created && order) this.notifications.orderCreated(order);
      return result;
    } catch (error) {
      // A concurrent duplicate whose transaction committed between our check and our write.
      // Usually this ends in a WriteConflict and a driver retry (then we already find the duplicate
      // at the start of the transaction), but in the E11000 case we return the existing order here.
      if (isDuplicateKeyError(error)) {
        const existing = await this.findByClientRequestId(input);
        if (existing) return existing;
      }
      throw error;
    }
  }

  /**
   * Everything happens in one transaction: the idempotency check, the window check,
   * the quantity reservation (a single atomic updateOne with the condition quantityAvailable >= quantity)
   * and the order write. Every order writes to the same window document, so
   * concurrent orders in the same window get a WriteConflict and the driver retries the
   * transaction. This way the quantities and the clientRequestId check are always
   * based on the latest data: a retried duplicate finds the already created order and
   * does not reserve the quantity a second time.
   */
  private async createOnce(
    input: CreateOrderInput,
  ): Promise<CreateOrderResult & { order?: Order }> {
    const emailNormalized = normalizeEmail(input.customer.email);
    const phoneNormalized = normalizePhone(input.customer.phone);
    const accessToken = randomBytes(24).toString('base64url');

    return this.connection.transaction(
      async (session): Promise<CreateOrderResult & { order?: Order }> => {
        // Idempotency first: a retry returns the order even if the window is already closed.
        const existing = await this.findByClientRequestId(input, session);
        if (existing) return existing;

        // The time is taken at each attempt (the transaction may be retried).
        const now = new Date();

        const saleWindow = await this.saleWindowModel
          .findById(input.saleWindowId)
          .session(session)
          .lean<SaleWindow>()
          .exec();
        if (!saleWindow) {
          throw orderError(NotFoundException, 'SALE_WINDOW_NOT_FOUND', 'Pardavimo langas nerastas');
        }
        if (!isSaleWindowOpen(saleWindow, now)) {
          throw orderError(
            ConflictException,
            'SALE_WINDOW_CLOSED',
            'Šiuo metu užsakymai nepriimami: pardavimo langas uždarytas',
          );
        }

        this.assertFulfillmentAvailable(saleWindow, input.fulfillment.method);
        const pickupDate = this.resolvePickupDate(saleWindow, input.pickupDate);
        const lines = this.matchLines(saleWindow, input.items);
        this.assertGiftWrapAvailable(saleWindow, lines);
        this.assertStock(lines);
        const items = await this.buildItemSnapshots(
          lines,
          giftWrapOf(saleWindow).priceCents,
          session,
        );
        await this.reserveStock(saleWindow._id, lines, now, session);

        const year = getShopYear(now);
        const seq = await this.countersService.next(`order-${year}`, session);
        const orderNumber = `DW-${year}-${String(seq).padStart(4, '0')}`;

        const [created] = await this.orderModel.create(
          [
            {
              orderNumber,
              saleWindowId: saleWindow._id,
              customer: {
                name: input.customer.name,
                email: input.customer.email.trim(),
                emailNormalized,
                phone: input.customer.phone,
                phoneNormalized,
              },
              items,
              ...sumTotals(items),
              currency: 'EUR',
              fulfillment: {
                method: input.fulfillment.method,
                address:
                  input.fulfillment.method === 'delivery' ? input.fulfillment.address : undefined,
                notes: input.fulfillment.notes || undefined,
              },
              pickupDate,
              status: 'pending',
              statusHistory: [{ status: 'pending', at: now }],
              payment: { status: 'unpaid', method: PAYMENT_METHOD },
              accessToken,
              clientRequestId: input.clientRequestId,
            },
          ],
          { session },
        );
        if (!created) throw new InternalServerErrorException('Failed to create order');
        const order = created.toObject<Order>();
        return { response: { order: toOrderDto(order), accessToken }, created: true, order };
      },
    );
  }

  /**
   * An already created order with the same clientRequestId. Returned only for the same window and
   * the same customer (email): the ID is not a secret key, so for someone else's request
   * retry we do not hand out the order (and the accessToken).
   */
  private async findByClientRequestId(
    input: CreateOrderInput,
    session?: ClientSession,
  ): Promise<CreateOrderResult | null> {
    const query = this.orderModel.findOne({ clientRequestId: input.clientRequestId });
    if (session) query.session(session);
    const order = await query.lean<Order>().exec();
    if (!order) return null;

    const sameRequest =
      order.saleWindowId.equals(input.saleWindowId) &&
      order.customer.emailNormalized === normalizeEmail(input.customer.email);
    if (!sameRequest) {
      throw orderError(
        ConflictException,
        'IDEMPOTENCY_CONFLICT',
        'Ši užklausa jau panaudota kitam užsakymui. Atnaujinkite puslapį ir bandykite dar kartą.',
      );
    }
    return {
      response: { order: toOrderDto(order), accessToken: order.accessToken },
      created: false,
    };
  }

  /** The customer's order view by the secret link (with the window title). */
  async findByAccessToken(accessToken: string): Promise<OrderAccessDto> {
    const notFound = new NotFoundException('Užsakymas nerastas');
    if (!ACCESS_TOKEN_PATTERN.test(accessToken)) throw notFound;

    const order = await this.orderModel.findOne({ accessToken }).lean<Order>().exec();
    if (!order) throw notFound;
    const saleWindow = await this.saleWindowModel
      .findById(order.saleWindowId, { title: 1 })
      .lean<Pick<SaleWindow, '_id' | 'title'>>()
      .exec();
    return toOrderAccessDto(order, saleWindow);
  }

  /**
   * Pickup day from the window: a single day is set automatically, with several the customer must
   * pick one of them. Old windows without days: no date (a day submitted by the customer is not valid).
   */
  private resolvePickupDate(
    saleWindow: SaleWindow,
    requested: string | undefined,
  ): string | undefined {
    const dates = pickupDatesOf(saleWindow);
    if (requested === undefined && dates.length <= 1) return dates[0];
    if (requested !== undefined && dates.includes(requested)) return requested;
    throw orderError(
      BadRequestException,
      'INVALID_PICKUP_DATE',
      requested === undefined
        ? 'Pasirinkite atsiėmimo dieną.'
        : dates.length > 0
          ? `Atsiėmimo diena netinka. Galimos dienos: ${dates.map(formatCalendarDay).join(', ')}.`
          : 'Šiame pardavime atsiėmimo dienos pasirinkti negalima.',
      { details: { pickupDates: dates } },
    );
  }

  private assertFulfillmentAvailable(saleWindow: SaleWindow, method: 'pickup' | 'delivery'): void {
    const f = saleWindow.fulfillment;
    const available = method === 'pickup' ? f?.pickupAvailable : f?.deliveryAvailable;
    if (!available) {
      throw orderError(
        BadRequestException,
        'FULFILLMENT_NOT_AVAILABLE',
        method === 'pickup'
          ? 'Šiame pardavimo lange atsiėmimas negalimas'
          : 'Šiame pardavimo lange pristatymas negalimas',
      );
    }
  }

  private matchLines(saleWindow: SaleWindow, requested: CreateOrderInput['items']): OrderLine[] {
    const notInWindow: OrderItemProblemDto[] = [];
    const lines: OrderLine[] = [];
    for (const { variantId, quantity, giftWrapQuantity } of requested) {
      const windowItem = saleWindow.items.find((i) => i.variantId.equals(variantId));
      if (!windowItem) {
        notInWindow.push({ variantId, requested: quantity, allowed: 0 });
        continue;
      }
      lines.push({ variantId, quantity, giftWrapQuantity, windowItem });
    }

    if (notInWindow.length > 0) {
      throw itemError(
        BadRequestException,
        'ITEM_NOT_IN_WINDOW',
        'Šios prekės nėra šiame pardavimo lange',
        notInWindow,
      );
    }
    return lines;
  }

  /**
   * Gift wrapping: enabled in the window and the item allows it. The price copy is taken from the same
   * transaction snapshot of the window; a concurrent admin window PUT writes the same document,
   * so one transaction gets a WriteConflict and is retried with the latest data.
   */
  private assertGiftWrapAvailable(saleWindow: SaleWindow, lines: OrderLine[]): void {
    const enabled = giftWrapOf(saleWindow).enabled;
    const unavailable = lines
      .filter((l) => l.giftWrapQuantity > 0 && (!enabled || !giftWrapAllowedOf(l.windowItem)))
      .map((l) => ({ variantId: l.variantId, requested: l.giftWrapQuantity, allowed: 0 }));
    if (unavailable.length === 0) return;
    throw itemError(
      ConflictException,
      'GIFT_WRAP_UNAVAILABLE',
      enabled
        ? 'Kai kurių prekių supakuoti kaip dovaną negalima'
        : 'Šiame pardavime supakuoti kaip dovaną nebegalima',
      unavailable,
    );
  }

  /** A clear error for the customer saying which items are no longer in stock (per the transaction snapshot). */
  private assertStock(lines: OrderLine[]): void {
    const short = lines
      .filter((l) => l.windowItem.quantityAvailable < l.quantity)
      .map((l) => ({
        variantId: l.variantId,
        requested: l.quantity,
        available: l.windowItem.quantityAvailable,
      }));
    if (short.length > 0) {
      throw itemError(
        ConflictException,
        'INSUFFICIENT_STOCK',
        'Kai kurių prekių nebeužtenka',
        short.map((s) => ({
          variantId: s.variantId,
          requested: s.requested,
          allowed: s.available,
        })),
        { items: short },
      );
    }
  }

  /** `giftWrapPriceCents`: the window's wrapping price at the time of the order (copied to the lines). */
  private async buildItemSnapshots(
    lines: OrderLine[],
    giftWrapPriceCents: number,
    session: ClientSession,
  ): Promise<OrderItem[]> {
    const productIds = [...new Set(lines.map((l) => l.windowItem.productId.toString()))];
    const products = await this.productModel
      .find({ _id: { $in: productIds } })
      .session(session)
      .lean<Product[]>()
      .exec();
    const productsById = new Map(products.map((p) => [p._id.toString(), p]));

    const unavailable = lines.filter((line) => {
      const product = productsById.get(line.windowItem.productId.toString());
      return !product?.variants.some((v) => v._id.equals(line.windowItem.variantId));
    });
    if (unavailable.length > 0) {
      throw itemError(
        BadRequestException,
        'ITEM_UNAVAILABLE',
        'Prekė nebeparduodama',
        unavailable.map((l) => ({ variantId: l.variantId, requested: l.quantity, allowed: 0 })),
      );
    }

    return lines.map((line) => {
      const product = productsById.get(line.windowItem.productId.toString())!;
      const variant = product.variants.find((v) => v._id.equals(line.windowItem.variantId))!;
      const giftWrapUnitPriceCents = line.giftWrapQuantity > 0 ? giftWrapPriceCents : 0;
      return {
        productId: product._id,
        variantId: variant._id,
        productName: product.name,
        variantName: variant.name,
        unitPriceCents: line.windowItem.priceCents, // window price, not the base price
        quantity: line.quantity,
        lineTotalCents: line.windowItem.priceCents * line.quantity,
        giftWrapQuantity: line.giftWrapQuantity,
        giftWrapUnitPriceCents,
        giftWrapTotalCents: giftWrapUnitPriceCents * line.giftWrapQuantity,
      };
    });
  }

  /**
   * A single atomic updateOne: the window is still open and every item's
   * quantityAvailable >= quantity. If at least one condition is not met, nothing changes.
   */
  private async reserveStock(
    saleWindowId: Types.ObjectId,
    lines: OrderLine[],
    now: Date,
    session: ClientSession,
  ): Promise<void> {
    const result = await this.saleWindowModel
      .updateOne(
        {
          _id: saleWindowId,
          status: 'published',
          opensAt: { $lte: now },
          closesAt: { $gt: now },
          $and: lines.map((l) => ({
            items: {
              $elemMatch: {
                variantId: l.windowItem.variantId,
                quantityAvailable: { $gte: l.quantity },
              },
            },
          })),
        },
        {
          $inc: Object.fromEntries(
            lines.map((l, i) => [`items.$[i${i}].quantityAvailable`, -l.quantity]),
          ),
        },
        {
          arrayFilters: lines.map((l, i) => ({ [`i${i}.variantId`]: l.windowItem.variantId })),
          session,
        },
      )
      .exec();

    if (result.modifiedCount !== 1) {
      // Should not happen after assertStock, but this is the last protection against overselling.
      // So the client knows what to change, we read the current quantities.
      const fresh = await this.saleWindowModel
        .findById(saleWindowId, { items: 1 })
        .session(session)
        .lean<Pick<SaleWindow, 'items'>>()
        .exec();
      const short = lines
        .map((l) => ({
          variantId: l.variantId,
          requested: l.quantity,
          available:
            fresh?.items.find((i) => i.variantId.equals(l.windowItem.variantId))
              ?.quantityAvailable ?? 0,
        }))
        .filter((l) => l.available < l.requested);
      throw itemError(
        ConflictException,
        'INSUFFICIENT_STOCK',
        'Kai kurių prekių nebeužtenka',
        short.map((l) => ({
          variantId: l.variantId,
          requested: l.requested,
          allowed: l.available,
        })),
        { items: short },
      );
    }
  }
}
