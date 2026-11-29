import { randomUUID } from 'node:crypto';
import type { ModuleMetadata } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import {
  addCalendarDays,
  type AdminSaleWindowDto,
  type AdminSaleWindowInputBody,
  DEFAULT_SPECIAL_ORDER_SETTINGS,
  shopToday,
  type SpecialOrderSettings,
  TURNSTILE_TEST_KEYS,
} from '@desert-web/shared';
import type { Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { AdminAccountsService } from '../src/admin-auth/admin-accounts.service';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Counter } from '../src/counters/counter.schema';
import { EMAIL_SENDER } from '../src/notifications/email-sender';
import { InMemoryEmailSender } from '../src/notifications/in-memory-email-sender';
import { OrderNotificationsService } from '../src/notifications/order-notifications.service';
import { Order } from '../src/orders/order.schema';
import { Product } from '../src/products/product.schema';
import { SaleWindow } from '../src/sale-windows/sale-window.schema';
import {
  SITEVERIFY_CLIENT,
  type SiteverifyClient,
  type SiteverifyRequest,
} from '../src/turnstile/siteverify';
import {
  WEB_REVALIDATE_CLIENT,
  type WebRevalidateClient,
  type WebRevalidateRequest,
} from '../src/web-revalidation/web-revalidation.client';

const MINUTE = 60_000;
const HOUR = 3_600_000;

export interface TestContext {
  app: NestExpressApplication;
  connection: Connection;
  productModel: Model<Product>;
  saleWindowModel: Model<SaleWindow>;
  orderModel: Model<Order>;
  counterModel: Model<Counter>;
  /** Emails are never sent to Resend: they all stay here (sent only with RESEND_API_KEY). */
  emails: InMemoryEmailSender;
  notifications: OrderNotificationsService;
  /**
   * Web cache revalidations (tests do not call web). The behaviour can be changed (e.g. to throw
   * an error) via `webRevalidate.impl`.
   */
  webRevalidate: { calls: WebRevalidateRequest[]; impl: WebRevalidateClient };
}

/**
 * Cloudflare siteverify stand-in for tests (no network requests). Behaves like the Cloudflare
 * test secret keys (https://developers.cloudflare.com/turnstile/troubleshooting/testing/):
 * "1x…" accepts only XXXX.DUMMY.TOKEN.XXXX, "2x…" always rejects, "3x…" returns timeout-or-duplicate.
 */
export const fakeSiteverify: SiteverifyClient = async ({ secret, response }: SiteverifyRequest) => {
  if (secret.startsWith('1x') && response === TURNSTILE_TEST_KEYS.dummyToken) {
    return { success: true, hostname: 'example.com', 'error-codes': [] };
  }
  if (secret.startsWith('3x')) return { success: false, 'error-codes': ['timeout-or-duplicate'] };
  return { success: false, 'error-codes': ['invalid-input-response'] };
};

/**
 * Starts the real AppModule (MONGODB_URI is set by global-setup.ts) with the same
 * settings as main.ts. `extra` allows adding test-only controllers,
 * `siteverify` replaces the Cloudflare client (default: fakeSiteverify).
 */
export async function createTestContext(
  extra: Pick<ModuleMetadata, 'imports' | 'controllers'> & { siteverify?: SiteverifyClient } = {},
): Promise<TestContext> {
  const emails = new InMemoryEmailSender();
  const webRevalidate: TestContext['webRevalidate'] = { calls: [], impl: async () => {} };
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, ...(extra.imports ?? [])],
    controllers: extra.controllers ?? [],
  })
    .overrideProvider(SITEVERIFY_CLIENT)
    .useValue(extra.siteverify ?? fakeSiteverify)
    .overrideProvider(EMAIL_SENDER)
    .useValue(emails)
    .overrideProvider(WEB_REVALIDATE_CLIENT)
    .useValue(((req) => {
      webRevalidate.calls.push(req);
      return webRevalidate.impl(req);
    }) satisfies WebRevalidateClient)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();

  const connection = app.get<Connection>(getConnectionToken());
  // Collections and indexes (especially unique ones) must exist before the first transaction,
  // as in production, where indexes are created deliberately before startup.
  await Promise.all(Object.values(connection.models).map((m) => m.init()));

  return {
    app,
    connection,
    productModel: app.get(getModelToken(Product.name)),
    saleWindowModel: app.get(getModelToken(SaleWindow.name)),
    orderModel: app.get(getModelToken(Order.name)),
    counterModel: app.get(getModelToken(Counter.name)),
    emails,
    notifications: app.get(OrderNotificationsService),
    webRevalidate,
  };
}

/** Clears the documents, but keeps the collections and indexes. */
export async function clearDatabase(connection: Connection): Promise<void> {
  const collections = await connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

export interface ProductFixture {
  productId: Types.ObjectId;
  /** Variant IDs in the same order as `variants`. */
  variantIds: Types.ObjectId[];
}

export async function createProduct(
  ctx: TestContext,
  overrides: {
    name?: string;
    variants?: { name: string; priceCents: number }[];
    description?: string;
    allergens?: string[];
    specialOrder?: { enabled: boolean; minQuantity: number };
    isActive?: boolean;
  } = {},
): Promise<ProductFixture> {
  const slugSuffix = new Types.ObjectId().toString();
  const product = await ctx.productModel.create({
    name: overrides.name ?? 'Medaus tortas',
    slug: `produktas-${slugSuffix}`,
    category: 'tortai',
    variants: overrides.variants ?? [{ name: '1 kg', priceCents: 2500 }],
    ...(overrides.description !== undefined ? { description: overrides.description } : {}),
    ...(overrides.allergens !== undefined ? { allergens: overrides.allergens } : {}),
    ...(overrides.specialOrder !== undefined ? { specialOrder: overrides.specialOrder } : {}),
    ...(overrides.isActive !== undefined ? { isActive: overrides.isActive } : {}),
  });
  return { productId: product._id, variantIds: product.variants.map((v) => v._id) };
}

export interface WindowItemFixture {
  productId: Types.ObjectId;
  variantId: Types.ObjectId;
  priceCents?: number;
  quantity?: number;
  /** Default: not written (like old windows), i.e. allowed. */
  giftWrapAllowed?: boolean;
}

/**
 * Creates a sale window. Times are given in minutes from Date.now():
 * by default the window opened 60 min ago and closes in 60 min.
 */
export async function createSaleWindow(
  ctx: TestContext,
  options: {
    items: WindowItemFixture[];
    status?: 'draft' | 'published' | 'cancelled';
    opensInMinutes?: number;
    closesInMinutes?: number;
    pickupAvailable?: boolean;
    deliveryAvailable?: boolean;
    /** Default: the field is not written (like old windows), i.e. wrapping is disabled. */
    giftWrap?: { enabled: boolean; priceCents: number };
    /** Default: the field is not written (like old windows without pickup days). */
    pickupDates?: string[];
  },
): Promise<SaleWindow> {
  const now = Date.now();
  const doc = await ctx.saleWindowModel.create({
    title: 'Savaitgalio pardavimas',
    status: options.status ?? 'published',
    opensAt: new Date(now + (options.opensInMinutes ?? -60) * MINUTE),
    closesAt: new Date(now + (options.closesInMinutes ?? 60) * MINUTE),
    fulfillment: {
      pickupAvailable: options.pickupAvailable ?? true,
      deliveryAvailable: options.deliveryAvailable ?? true,
    },
    ...(options.giftWrap ? { giftWrap: options.giftWrap } : {}),
    ...(options.pickupDates ? { pickupDates: options.pickupDates } : {}),
    items: options.items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      priceCents: i.priceCents ?? 2000,
      quantityTotal: i.quantity ?? 10,
      quantityAvailable: i.quantity ?? 10,
      ...(i.giftWrapAllowed === undefined ? {} : { giftWrapAllowed: i.giftWrapAllowed }),
    })),
  });
  return doc.toObject();
}

export async function getQuantityAvailable(
  ctx: TestContext,
  saleWindowId: Types.ObjectId,
  variantId: Types.ObjectId,
): Promise<number> {
  const w = await ctx.saleWindowModel.findById(saleWindowId).lean<SaleWindow>().exec();
  const item = w?.items.find((i) => i.variantId.equals(variantId));
  if (!item) throw new Error('Item not found in the window');
  return item.quantityAvailable;
}

let customerSeq = 0;

/** A unique customer (different email and phone). */
export function uniqueCustomer(): { name: string; email: string; phone: string } {
  customerSeq += 1;
  const n = String(customerSeq).padStart(5, '0');
  return { name: `Pirkėjas ${n}`, email: `pirkejas${n}@example.com`, phone: `+370600${n}` };
}

export function orderBody(
  saleWindowId: Types.ObjectId | string,
  items: { variantId: Types.ObjectId | string; quantity: number; giftWrapQuantity?: number }[],
  overrides: {
    customer?: { name: string; email: string; phone: string };
    fulfillment?: { method: 'pickup' | 'delivery'; address?: string; notes?: string };
    /** Default: a new UUID (each call is a separate customer attempt). */
    clientRequestId?: string;
    /** Default: the Cloudflare test token; null: no token. */
    turnstileToken?: string | null;
  } = {},
) {
  const token =
    overrides.turnstileToken === undefined
      ? TURNSTILE_TEST_KEYS.dummyToken
      : (overrides.turnstileToken ?? undefined);
  return {
    clientRequestId: overrides.clientRequestId ?? randomUUID(),
    ...(token === undefined ? {} : { turnstileToken: token }),
    saleWindowId: saleWindowId.toString(),
    customer: overrides.customer ?? uniqueCustomer(),
    items: items.map((i) => ({
      variantId: i.variantId.toString(),
      quantity: i.quantity,
      ...(i.giftWrapQuantity === undefined ? {} : { giftWrapQuantity: i.giftWrapQuantity }),
    })),
    fulfillment: overrides.fulfillment ?? { method: 'pickup' },
  };
}

let adminSeq = 0;

/** Creates an admin and logs in (each time from a different IP, so the rate limit does not interfere). */
export async function loginAdmin(
  ctx: TestContext,
  role: 'owner' | 'staff' = 'owner',
): Promise<string> {
  adminSeq += 1;
  const email = `admin${adminSeq}@example.com`;
  const password = 'teisingas-slaptazodis';
  await ctx.app.get(AdminAccountsService).create(email, role, password);
  const res = await request(ctx.app.getHttpServer())
    .post('/admin/auth/login')
    .set('X-Forwarded-For', `10.9.${Math.floor(adminSeq / 250)}.${adminSeq % 250}`)
    .send({ email, password });
  if (res.status !== 200) throw new Error(`Login failed: ${res.status}`);
  return res.body.token as string;
}

// --- Admin sale window request bodies ---

export const iso = (hoursFromNow: number) =>
  new Date(Date.now() + hoursFromNow * HOUR).toISOString();

export type ItemBody = AdminSaleWindowInputBody['items'][number];

export function item(p: ProductFixture, variant = 0, overrides: Partial<ItemBody> = {}): ItemBody {
  return {
    productId: p.productId.toString(),
    variantId: p.variantIds[variant]!.toString(),
    priceCents: 2000,
    quantityTotal: 10,
    ...overrides,
  };
}

/** Pickup day: the day after closing (Vilnius calendar). */
export const dayAfterClose = (closesAt: string | Date): string =>
  addCalendarDays(shopToday(closesAt), 1);

export function windowBody(
  items: ItemBody[],
  overrides: Partial<AdminSaleWindowInputBody> = {},
): AdminSaleWindowInputBody {
  const closesAt = overrides.closesAt ?? iso(48);
  return {
    title: 'Kalėdinis pardavimas',
    opensAt: iso(24),
    closesAt,
    fulfillment: {
      pickupAvailable: true,
      deliveryAvailable: false,
    },
    // By default one day after closing, so the window can be published.
    pickupDates: [dayAfterClose(closesAt as string | Date)],
    items,
    ...overrides,
  };
}

/** PUT body from a DTO (existing items by variantId). */
export function bodyFrom(
  w: AdminSaleWindowDto,
  overrides: Partial<AdminSaleWindowInputBody> = {},
): AdminSaleWindowInputBody {
  return {
    title: w.title,
    opensAt: w.opensAt,
    closesAt: w.closesAt,
    fulfillment: {
      pickupAvailable: w.fulfillment.pickupAvailable,
      deliveryAvailable: w.fulfillment.deliveryAvailable,
    },
    giftWrap: w.giftWrap,
    pickupDates: w.pickupDates,
    items: w.items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      priceCents: i.priceCents,
      quantityTotal: i.quantityTotal,
      giftWrapAllowed: i.giftWrapAllowed,
    })),
    ...overrides,
  };
}

// --- Special orders ---

/** Enables (or changes) the special order settings directly in the DB (like PUT /admin/settings). */
export async function setSpecialOrderSettings(
  ctx: TestContext,
  settings: Partial<SpecialOrderSettings> = {},
): Promise<void> {
  await ctx.connection.db!.collection<{ _id: string }>('settings').updateOne(
    { _id: 'global' },
    {
      $set: { specialOrders: { ...DEFAULT_SPECIAL_ORDER_SETTINGS, enabled: true, ...settings } },
    },
    { upsert: true },
  );
}

export function specialOrderBody(
  items: { variantId: Types.ObjectId | string; quantity: number }[],
  overrides: {
    customer?: { name: string; email: string; phone: string };
    /** Default: today in Vilnius + 14 days (fits the default 7 / 90). */
    desiredDate?: string;
    customerNotes?: string;
    clientRequestId?: string;
    /** Default: the Cloudflare test token; null: no token. */
    turnstileToken?: string | null;
  } = {},
) {
  const token =
    overrides.turnstileToken === undefined
      ? TURNSTILE_TEST_KEYS.dummyToken
      : (overrides.turnstileToken ?? undefined);
  return {
    clientRequestId: overrides.clientRequestId ?? randomUUID(),
    ...(token === undefined ? {} : { turnstileToken: token }),
    customer: overrides.customer ?? uniqueCustomer(),
    desiredDate: overrides.desiredDate ?? addCalendarDays(shopToday(), 14),
    items: items.map((i) => ({ variantId: i.variantId.toString(), quantity: i.quantity })),
    ...(overrides.customerNotes === undefined ? {} : { customerNotes: overrides.customerNotes }),
  };
}
