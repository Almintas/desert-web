import { createHash, randomUUID } from 'node:crypto';
import { test as base, type BrowserContext, expect, type Page } from '@playwright/test';
import { addCalendarDays, type AllergenCode, shopToday } from '@desert-web/shared';
import {
  DUMMY_TOKEN,
  FAKE_WIDGET_SCRIPT,
  type FakeWidgetOptions,
  fakeWidgetScript,
} from '../support/fake-turnstile.mjs';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: e2e runs via \`pnpm e2e\``);
  return value;
}

/** Environment from scripts/run.mjs. */
export const env = {
  apiUrl: required('E2E_API_URL'),
  webUrl: required('E2E_WEB_URL'),
  adminUrl: required('E2E_ADMIN_URL'),
  adminEmail: required('E2E_ADMIN_EMAIL'),
  adminPassword: required('E2E_ADMIN_PASSWORD'),
  internalSecret: required('E2E_INTERNAL_SECRET'),
  cloudinary: {
    cloudName: required('E2E_CLOUDINARY_CLOUD_NAME'),
    apiSecret: required('E2E_CLOUDINARY_API_SECRET'),
    folder: required('E2E_CLOUDINARY_FOLDER'),
  },
  turnstileMode: process.env.E2E_TURNSTILE_MODE === 'real' ? 'real' : 'fake',
} as const;

const TURNSTILE_API_JS = 'https://challenges.cloudflare.com/turnstile/v0/api.js**';

/** A 1×1 PNG instead of Cloudinary images. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Intercepting browser requests:
 * - api.cloudinary.com upload: a response like Cloudinary's, signed with the e2e API secret
 *   (the API checks the signature, folder and URL exactly as in production);
 * - res.cloudinary.com images: a 1×1 PNG;
 * - Turnstile api.js: a local stand-in if Cloudflare is unreachable (see run.mjs).
 */
async function interceptExternal(context: BrowserContext): Promise<void> {
  await context.route('https://api.cloudinary.com/**', async (route) => {
    const { cloudName, apiSecret, folder } = env.cloudinary;
    const publicId = `${folder}/e2e-${randomUUID()}`;
    const version = Math.floor(Date.now() / 1000);
    const signature = createHash('sha1')
      .update(`public_id=${publicId}&version=${version}${apiSecret}`)
      .digest('hex');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        public_id: publicId,
        version,
        signature,
        width: 800,
        height: 600,
        format: 'jpg',
        bytes: 12_345,
        secure_url: `https://res.cloudinary.com/${cloudName}/image/upload/v${version}/${publicId}.jpg`,
      }),
    });
  });
  await context.route('https://res.cloudinary.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG }),
  );
  if (env.turnstileMode === 'fake') {
    await context.route(TURNSTILE_API_JS, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: FAKE_WIDGET_SCRIPT,
      }),
    );
  }
}

/**
 * A Turnstile stand-in with the given scenario for this page (also when run.mjs uses the real
 * Cloudflare): for checking the widget states. The token is the same test one, so the API accepts it.
 */
export async function scriptTurnstile(page: Page, options: FakeWidgetOptions): Promise<void> {
  await page.route(TURNSTILE_API_JS, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: fakeWidgetScript(options),
    }),
  );
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await interceptExternal(context);
    await use(context);
  },
});
export { expect };

// --- API (for setup and checks; the UI is checked through the browser) ---

interface Variant {
  id: string;
  name: string;
  priceCents: number;
}
export interface Product {
  id: string;
  name: string;
  variants: Variant[];
}
export interface WindowItem {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  priceCents: number;
  quantityTotal: number;
  quantityAvailable: number;
}
export interface SaleWindow {
  id: string;
  title: string;
  giftWrap: GiftWrap;
  pickupDates: string[];
  phase: 'draft' | 'upcoming' | 'open' | 'closed' | 'cancelled';
  ordersCount: number;
  items: WindowItem[];
}

let cachedToken: string | null = null;

async function apiRaw(
  method: string,
  path: string,
  options: { body?: unknown; token?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${env.apiUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function adminToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  const res = await apiRaw('POST', '/admin/auth/login', {
    body: { email: env.adminEmail, password: env.adminPassword },
  });
  if (res.status !== 200) throw new Error(`API login: ${res.status} ${JSON.stringify(res.body)}`);
  cachedToken = (res.body as { token: string }).token;
  return cachedToken;
}

export async function adminApi<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await apiRaw(method, path, { body, token: await adminToken() });
  if (res.status >= 400) {
    throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body as T;
}

const unique = () => randomUUID().slice(0, 8);

export async function createProduct(
  name: string,
  variants: { name: string; priceCents: number }[] = [{ name: '1 kg', priceCents: 2500 }],
  extra: {
    description?: string;
    allergens?: AllergenCode[];
    specialOrder?: { enabled: boolean; minQuantity: number };
  } = {},
): Promise<Product> {
  return adminApi<Product>('POST', '/admin/products', {
    name,
    slug: `e2e-${unique()}`,
    category: 'tortai',
    variants,
    ...extra,
  });
}

const HOUR = 3_600_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

/**
 * Creates and immediately opens a window (open-now). Before that it closes / cancels other windows, so that
 * exactly this window is shown on the home page (`reset: false`: keeps them, e.g. for
 * several windows open at the same time).
 */
export async function openWindow(
  items: WindowInputItem[],
  title = `E2E langas ${unique()}`,
  {
    reset = true,
    giftWrap,
    pickupDates,
  }: { reset?: boolean; giftWrap?: GiftWrap; pickupDates?: string[] } = {},
): Promise<SaleWindow> {
  if (reset) await resetWindows();
  const draft = await createDraftWindow(items, title, giftWrap, pickupDates);
  return adminApi<SaleWindow>('POST', `/admin/sale-windows/${draft.id}/open-now`);
}

/** A published upcoming window (starts in an hour). Closes / cancels the other windows. */
export async function publishUpcomingWindow(
  items: WindowInputItem[],
  title = `E2E būsimas langas ${unique()}`,
): Promise<SaleWindow> {
  await resetWindows();
  const draft = await createDraftWindow(items, title);
  return adminApi<SaleWindow>('POST', `/admin/sale-windows/${draft.id}/publish`);
}

type WindowInputItem = {
  product: Product;
  variant?: number;
  quantity?: number;
  priceCents?: number;
  /** Default: true. */
  giftWrapAllowed?: boolean;
};

/** The window's gift wrapping (default: disabled). */
export type GiftWrap = { enabled: boolean; priceCents: number };

/** Pickup day: the day after closing (Vilnius calendar). */
export const dayAfterClose = (closesAt: string): string => addCalendarDays(shopToday(closesAt), 1);

export function createDraftWindow(
  items: WindowInputItem[],
  title = `E2E juodraštis ${unique()}`,
  giftWrap?: GiftWrap,
  /** Default: one day after closing (it cannot be published without a day). */
  pickupDates?: string[],
): Promise<SaleWindow> {
  const closesAt = iso(48 * HOUR);
  return adminApi<SaleWindow>('POST', '/admin/sale-windows', {
    title,
    opensAt: iso(HOUR),
    closesAt,
    pickupDates: pickupDates ?? [dayAfterClose(closesAt)],
    fulfillment: {
      pickupAvailable: true,
      deliveryAvailable: false,
    },
    items: items.map((i) => ({
      productId: i.product.id,
      variantId: i.product.variants[i.variant ?? 0]!.id,
      priceCents: i.priceCents ?? i.product.variants[i.variant ?? 0]!.priceCents,
      quantityTotal: i.quantity ?? 10,
      ...(i.giftWrapAllowed === undefined ? {} : { giftWrapAllowed: i.giftWrapAllowed }),
    })),
    ...(giftWrap ? { giftWrap } : {}),
  });
}

/** Closes open windows, cancels upcoming ones and drafts. */
export async function resetWindows(): Promise<void> {
  const windows = await adminApi<SaleWindow[]>('GET', '/admin/sale-windows');
  for (const w of windows) {
    if (w.phase === 'open') await adminApi('POST', `/admin/sale-windows/${w.id}/close-now`);
    else if (w.phase === 'upcoming' || w.phase === 'draft') {
      await adminApi('POST', `/admin/sale-windows/${w.id}/cancel`);
    }
  }
}

export function getWindow(id: string): Promise<SaleWindow> {
  return adminApi<SaleWindow>('GET', `/admin/sale-windows/${id}`);
}

let customerSeq = 0;
export function customer() {
  customerSeq += 1;
  const n = `${Date.now() % 100000}${customerSeq}`.slice(-6).padStart(6, '0');
  return { name: `Pirkėjas ${n}`, email: `pirkejas-${unique()}@example.com`, phone: `+37060${n}` };
}

/** An order as if from the web server (secret + Turnstile test token). */
export async function placeOrder(
  saleWindow: SaleWindow,
  items: { variantId: string; quantity: number }[],
  who = customer(),
): Promise<{ order: { id: string; orderNumber: string }; accessToken: string }> {
  const res = await apiRaw('POST', '/orders', {
    headers: { 'X-Internal-Secret': env.internalSecret, 'X-Client-IP': '203.0.113.200' },
    body: {
      clientRequestId: randomUUID(),
      saleWindowId: saleWindow.id,
      customer: who,
      items,
      fulfillment: { method: 'pickup' },
      turnstileToken: DUMMY_TOKEN,
    },
  });
  if (res.status !== 201)
    throw new Error(`POST /orders: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { order: { id: string; orderNumber: string }; accessToken: string };
}

/** Special order settings (PUT /admin/settings, as the owner). */
export function setSpecialOrderSettings(specialOrders: {
  enabled: boolean;
  leadTimeDays: number;
  maxDaysAhead: number;
}): Promise<unknown> {
  return adminApi('PUT', '/admin/settings', { specialOrders });
}

/** A special request as if from the web server (secret + Turnstile test token). */
export async function placeSpecialOrder(
  items: { variantId: string; quantity: number }[],
  desiredDate: string,
  who = customer(),
  customerNotes?: string,
): Promise<{ specialOrder: { id: string; requestNumber: string }; accessToken: string }> {
  const res = await apiRaw('POST', '/special-orders', {
    headers: { 'X-Internal-Secret': env.internalSecret, 'X-Client-IP': '203.0.113.201' },
    body: {
      clientRequestId: randomUUID(),
      customer: who,
      desiredDate,
      items,
      ...(customerNotes ? { customerNotes } : {}),
      turnstileToken: DUMMY_TOKEN,
    },
  });
  if (res.status !== 201) {
    throw new Error(`POST /special-orders: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body as { specialOrder: { id: string; requestNumber: string }; accessToken: string };
}

/** The customer's view by the secret link. */
export async function getSpecialOrderByToken<T = Record<string, unknown>>(
  accessToken: string,
): Promise<T> {
  const res = await apiRaw('GET', `/special-orders/access/${accessToken}`);
  if (res.status !== 200) throw new Error(`GET special order: ${res.status}`);
  return res.body as T;
}

export async function findOrders(
  q: string,
): Promise<{ id: string; orderNumber: string; status: string }[]> {
  const res = await adminApi<{ items: { id: string; orderNumber: string; status: string }[] }>(
    'GET',
    `/admin/orders?q=${encodeURIComponent(q)}`,
  );
  return res.items;
}

// --- UI ---

export async function loginAdmin(page: Page): Promise<void> {
  await page.goto(`${env.adminUrl}/login`);
  await page.getByLabel('El. paštas').fill(env.adminEmail);
  await page.getByLabel('Slaptažodis').fill(env.adminPassword);
  await page.getByRole('button', { name: 'Prisijungti' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export const itemLabel = (i: Pick<WindowItem, 'productName' | 'variantName'>) =>
  `${i.productName} ${i.variantName}`;

export async function addToCart(page: Page, item: WindowItem, quantity: number): Promise<void> {
  const plus = page.getByRole('button', { name: `Didinti kiekį: ${itemLabel(item)}` });
  for (let i = 0; i < quantity; i++) await plus.click();
}

export async function fillCheckout(page: Page, who = customer()): Promise<typeof who> {
  await page.getByLabel('Vardas', { exact: true }).fill(who.name);
  await page.getByLabel('El. paštas').fill(who.email);
  await page.getByLabel('Telefonas').fill(who.phone);
  return who;
}

/** The order button (enabled only after getting a Turnstile token and when the cart is not empty). */
export const submitButton = (page: Page) => page.getByRole('button', { name: /^Užsakyti/ });

export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, `horizontal scrolling: ${page.url()}`).toBeLessThanOrEqual(clientWidth);
}
