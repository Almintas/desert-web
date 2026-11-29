# Desert Web

[![CI](https://github.com/Almintas/desert-web/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/Almintas/desert-web/actions/workflows/ci.yml)

A shop for macarons and other desserts. Orders can be placed **only during an open sales window**, which the admin opens. For larger quantities there are **special orders** (a request that the admin approves).

## Structure

```
apps/
  web/      Next.js: public site for customers         → Vercel
  admin/    Next.js: admin panel                       → Vercel (separate project)
  api/      NestJS + MongoDB: backend                  → Railway
packages/
  shared/   shared TS types, Zod schemas, helper functions
  eslint-config/  shared ESLint config (base, nest, next)
e2e/        Playwright e2e tests
```

The monorepo is managed with **pnpm workspaces** and **Turborepo**. `shared` is compiled automatically before the other apps.

## Requirements

- Node.js 24 (`.nvmrc`)
- pnpm 10: `corepack enable` (the version is taken from `package.json` → `packageManager`)
- A MongoDB Atlas cluster (the free plan is enough)

## First run

```bash
corepack enable
pnpm install

# environment variables
cp apps/api/.env.example apps/api/.env          # fill in MONGODB_URI
cp apps/web/.env.example apps/web/.env.local
cp apps/admin/.env.example apps/admin/.env.local

# (optional) sample data: 7 products, 1 open and 1 upcoming window
pnpm turbo run build --filter=@desert-web/api
pnpm --filter @desert-web/api seed

# everything together
pnpm dev
```

### First admin

There is no public registration. The first admin is created by `admin:create` (password at least 12 characters, typed hidden). Later the owner (`owner`) can create new admins on the admin home page, in the "Administratoriai" section:

```bash
pnpm turbo run build --filter=@desert-web/api
pnpm --filter @desert-web/api admin:create --email you@example.com --role owner

# non-interactively (e.g. Railway shell)
ADMIN_PASSWORD='...' pnpm --filter @desert-web/api admin:create --email you@example.com --role owner

# forgotten password: replaces the hash and deletes all of that admin's sessions
pnpm --filter @desert-web/api admin:create --email you@example.com --reset-password
```

### Extra desserts in an existing DB

`products:add` adds the sample desserts from `apps/api/src/scripts/extra-products.ts` (for development). It deletes nothing; existing ones (by slug) are skipped. With `NODE_ENV=production` it (like `seed`) does not run unless you deliberately pass `--allow-production`. Never put it in the pre-deploy command:

```bash
pnpm turbo run build --filter=@desert-web/api
pnpm --filter @desert-web/api products:add
```

### Allergens

Allergens are stored as the EU 14 allergen codes (`ALLERGENS` in `packages/shared/src/allergens.ts`: `gluten`, `eggs`, `milk`, `nuts` …), and the site shows them in Lithuanian. In the admin form they are picked with checkboxes. Old free-text entries ("Pieno produktai", "milk") break nothing: the site shows them as they are, and the admin form shows "Senas įrašas …".

`allergens:migrate` converts old entries to codes (not part of pre-deploy, run manually; in production via `railway ssh`):

```bash
pnpm --filter @desert-web/api allergens:migrate            # dry run: a report for each product
pnpm --filter @desert-web/api allergens:migrate --apply    # writes; unrecognized entries are kept
```

| App   | Address                                                                 |
| ----- | ----------------------------------------------------------------------- |
| web   | http://localhost:3000                                                   |
| admin | http://localhost:3001                                                   |
| api   | http://localhost:4000 (`/health`, `/products`, `/sale-windows/current`) |

After the first `pnpm install` **commit `pnpm-lock.yaml`**: Railway and Vercel need it.

Useful commands: `pnpm dev:web`, `pnpm dev:admin`, `pnpm dev:api`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (API Jest and web Vitest), `pnpm e2e` (see [E2E tests](#e2e-tests)), `pnpm format`.

## E2E tests

`pnpm e2e` starts the whole system **in production mode** and runs the Playwright tests (`e2e/`). It is not part of `pnpm test`. Works on Linux, macOS and Windows (Node scripts only, no bash).

```bash
# once: the Playwright browser (Chromium)
pnpm --filter @desert-web/e2e exec playwright install chromium

pnpm e2e                             # everything
pnpm e2e -- --grep "double click"    # only some tests (arguments are passed to Playwright)
```

What `e2e/scripts/run.mjs` does:

1. Builds api, web and admin (`turbo build`).
2. Starts a temporary MongoDB replica set (`mongodb-memory-server`, like the API Jest tests; downloads mongod the first time).
3. Creates the indexes (`db:indexes`) and the admin (`admin:create`).
4. Starts the API, web and admin (`NODE_ENV=production`) on free ports.
5. Tests: login, a product with images, special orders (enabling in settings, request, confirmation, completion), publishing a window (no pickup fields in the window), pickup in settings, the cart after a reload, an order and the confirmation page, order statuses in the admin panel (completing marks it "Apmokėtas"), quantity races, double click, closing a window, cancelling an order (quantities are returned), cancelling a window with an order, horizontal scrolling at 390 px width on all pages.
6. The API is restarted with the Turnstile "always fails" secret and the `turnstile-fail` test runs (the message to the customer).
7. Stops everything, even if the tests failed or you pressed Ctrl+C. Server logs: `e2e/.logs/`.

Duration: about 30–40 s with the build (when it is not in the turbo cache) and about 25 s with `E2E_SKIP_BUILD=1` (in a Linux container; on a slower computer or Windows it can take up to a few minutes). The first run is longer: mongod is downloaded. Every run starts from an empty DB.

- Cloudinary uploads and images are intercepted in the browser (the response is signed with the e2e Cloudinary secret, and the API checks it as in production).
- Turnstile: the [Cloudflare test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) are used (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`, for failure `2x0000000000000000000000000000000AA`). If `challenges.cloudflare.com` is unreachable (a closed CI environment), a local stand-in that behaves like these keys is used. To force it: `E2E_TURNSTILE=real` or `E2E_TURNSTILE=fake`.
- `E2E_SKIP_BUILD=1`: do not build (use the existing `dist/` and `.next/`). `E2E_HEADED=1`: visible browser.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `dev` and `main` and on every PR to them. A new push to the same branch cancels a run still in progress. One job, steps in order:

1. `pnpm format:check`: Prettier.
2. `pnpm lint`: ESLint 9 (flat config) in all workspaces. Shared config `packages/eslint-config`: `base` (typescript-eslint recommended, eslint-config-prettier), `nest` (api), `next` (web, admin: eslint-config-next with react-hooks, jsx-a11y). Warnings count as errors too (`--max-warnings=0`).
3. `pnpm typecheck`.
4. `pnpm test`: API Jest (with `mongodb-memory-server`, mongod cached in `~/.cache/mongodb-binaries`) and web Vitest.
5. `pnpm build`: all apps, without any secrets (the API is unreachable during the web build, so the default shop info is used).

E2E (`pnpm e2e`) is not part of CI yet. Lint is not part of the Vercel and Railway builds (they only run `turbo run build`).

The same checks locally:

```bash
pnpm install --frozen-lockfile
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

For one workspace: `pnpm turbo run lint --filter=@desert-web/web`. Lint errors that can be fixed automatically: `pnpm --filter @desert-web/web exec eslint . --fix`.

## Deployment

### API → Railway

The source of the Railway settings is **`railway.json`** in the repo root (config as code): the build and start commands, watch paths, the pre-deploy command (only `db:indexes`), healthcheck `/health`, restart policy (`ON_FAILURE`, 5 times) and `sleepApplication: false`. Railway applies the values set in code with priority over the dashboard, so **change the settings in `railway.json`, not in the dashboard** (they are not updated in the dashboard and may show old values).

- Serverless / App Sleeping must be **disabled** (`sleepApplication: false`): a sleeping API would mean a cold start for the first visitor, and the home page does not open without the API. If the dashboard still shows it as enabled, disable it there too.
- Railway "Config as Code" is marked as deprecated (works for existing services until 2027-01-01, Infrastructure as Code is recommended). These settings will have to be moved before then.

1. New Project → Deploy from GitHub → `desert-web`.
2. Service Settings: leave **Root Directory** empty (the repo root, so the workspace works and `railway.json` is found). The other build / deploy fields in the dashboard do not need to be filled in. If a Pre-deploy Command with `products:add` was set earlier, delete it (the code overrides it anyway).
3. Variables: `NODE_ENV=production`, `MONGODB_URI`, `CORS_ORIGIN` (web and admin addresses, comma-separated), for emails `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL`, `ADMIN_URL` etc. (see [Order emails](#order-emails-resend)), `INTERNAL_API_SECRET` (see [Admin login](#admin-login)), `TURNSTILE_SECRET_KEY` (see [Bot protection](#bot-protection-for-orders)), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (see [Product images](#product-images-cloudinary)). Railway sets `PORT` itself. Optional: `ADMIN_SESSION_TTL_DAYS`, `ADMIN_LOGIN_RATE_LIMIT`, `ADMIN_LOGIN_RATE_WINDOW_SECONDS`, `CLOUDINARY_FOLDER`, `ORDER_RATE_*`, `ORDER_ACCESS_RATE_*`, `TRUST_X_REAL_IP`.
4. Settings → Networking → Generate Domain (or connect `api.yourdomain.lt`).

#### Admin login

The browser does not call the API directly for admin actions: the admin Next.js server calls the API and keeps the session token in its own `httpOnly` cookie `dw_admin_session`. So the admin app uses only the server variable `API_URL` (not `NEXT_PUBLIC_`).

Since all logins reach the API from the admin server's IP, **in production you must** set `INTERNAL_API_SECRET` (at least 32 characters, `openssl rand -base64 32`) with **the same value** in both places:

- Railway → api service → Variables
- Vercel → admin project → Settings → Environment Variables (Production)

With it the admin app passes the real browser IP, and the login limit (`ADMIN_LOGIN_RATE_LIMIT` per `ADMIN_LOGIN_RATE_WINDOW_SECONDS`) is counted separately for each visitor. Without it the limit would be shared by all admins, and anyone could block them all, so:

- The API with `NODE_ENV=production` **does not start** without `INTERNAL_API_SECRET` (an error in the Railway deploy logs).
- The admin app in production **rejects login** without it with a clear message (and an error in the Vercel runtime logs). It is checked at login, not at build time, because Vercel may not provide runtime variables to the build.
- If the values differ, the API does not accept the secret and silently falls back to the shared limit, so when changing it update it in both places.

#### Product images (Cloudinary)

Files are not uploaded to our servers: the admin browser gets signed parameters from the API (via the admin Next.js server) and sends the image straight to `api.cloudinary.com`, and then passes the Cloudinary response to the API, which checks the Cloudinary signature, the folder and the URL, and only then adds the image to the product. Signed: the folder, the allowed formats (`jpg, jpeg, png, webp, heic, heif`) and the upload transformation (longest side up to 2000 px). At most 8 images per product, the first one is the main one.

Railway → api service → Variables (values from Cloudinary Console → Settings → API Keys):

| Variable                | Value                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| `CLOUDINARY_CLOUD_NAME` | Cloud name (e.g. `dxxxxxxxx`)                                            |
| `CLOUDINARY_API_KEY`    | API Key                                                                  |
| `CLOUDINARY_API_SECRET` | API Secret                                                               |
| `CLOUDINARY_FOLDER`     | optional; default `desert-web/production/products` (based on `NODE_ENV`) |

- The API with `NODE_ENV=production` **does not start** without the first three (an error in the Railway deploy logs). In development the API works without them, and the image routes return 503 `IMAGES_NOT_CONFIGURED`.
- The admin app (Vercel) **does not need** the Cloudinary variables: it gets `cloudName` and `apiKey` from the API together with the signature, and the secret stays only on Railway.
- When an image is removed, it is also deleted from Cloudinary (after the DB change; if Cloudinary is unreachable, the error is only written to the API log).
- New unique index `products.images.publicId`: after this change run `db:indexes` (the Railway Pre-deploy Command does it itself).
- New partial unique index `orders.clientRequestId` (order idempotency): also created by `db:indexes`.

##### Cleaning up unused images (`images:cleanup`)

If an upload is interrupted or the form is closed without attaching the image, the file stays in Cloudinary. `images:cleanup` finds files in the products folder (`CLOUDINARY_FOLDER`, only its prefix; the folder must be under `desert-web/`) that no product uses (**images of archived products also count as used**) and that are older than 24 h (`--older-than-hours=N`, at least 1: protection for uploads in progress). The default is a **dry run**: it lists the files (publicId, creation time, size) and the totals, and deletes nothing. It deletes only with `--apply`, in batches of 100; it logs failed batches and continues, and at the end returns exit code 1. It is not run automatically.

Locally (`.env` with the same `MONGODB_URI` and `CLOUDINARY_*` as the environment being cleaned):

```bash
pnpm turbo run build --filter=@desert-web/api
pnpm --filter @desert-web/api images:cleanup            # dry run: review the list
pnpm --filter @desert-web/api images:cleanup --apply    # then delete
pnpm --filter @desert-web/api images:cleanup --older-than-hours=72 --apply
```

Railway (a one-off command in the running api service container: `dist` is already built, the variables are set), from a repo directory linked to the project (`railway link`, choose the api service):

```bash
railway ssh -- pnpm --filter @desert-web/api images:cleanup            # dry run
railway ssh -- pnpm --filter @desert-web/api images:cleanup --apply    # after reviewing the list
```

Safeguards: the script aborts if the folder is empty or not under `desert-web/`, or if the DB returned zero used images although there are products with images (a broken query or connection). Before each batch the DB is checked again, so an image that was just attached is not deleted. The Cloudinary Admin API limit (~500 calls per hour on the free plan) is no problem at this scale: the list is fetched 500 files per call, deletion goes 100 at a time.

#### Order emails (Resend)

The API sends emails via [Resend](https://resend.com) (`apps/api/src/notifications/`):

- **To the seller** (`ORDER_NOTIFY_EMAIL`): a new order with the customer's name, phone, email, notes and a link to the admin panel. Replies to the email go to the customer.
- **To the customer** (disabled for now): order received; status changed to confirmed, ready for pickup, cancelled (with the reason). Replies go to the seller (the email from admin "Nustatymai" → "Parduotuvės informacija").

Emails are sent only after a successful DB transaction and in the background: a failed email does not undo the order or the status change, it is only written to the API log (`Email failed (order …, template …)`). A repeated order (same `clientRequestId`) and a rejected status change (e.g. a second cancellation) send no emails.

There is no domain yet, so emails are sent from `onboarding@resend.dev`: Resend delivers those **only to the Resend account owner's address** (403 for others). So `ORDER_NOTIFY_EMAIL` must be the Resend account's email, and customer emails are disabled.

Railway → api service → Variables:

| Variable                  | Value                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `RESEND_API_KEY`          | Resend → API Keys ("Sending access" is enough). Without it no emails are sent (a warning in the logs at startup) |
| `ORDER_NOTIFY_EMAIL`      | the seller's address; while the sender is `resend.dev`, only the Resend account owner's email                    |
| `ADMIN_URL`               | the admin address, e.g. `https://admin.desertai.lt` (required when the two above are set)                        |
| `RESEND_FROM_EMAIL`       | optional; default `Vincento Macarons <onboarding@resend.dev>`                                                    |
| `CUSTOMER_EMAILS_ENABLED` | optional; default `false`                                                                                        |
| `WEB_URL`                 | the shop address, e.g. `https://desertai.lt` (required when `CUSTOMER_EMAILS_ENABLED=true`)                      |

`FRONTEND_URL`, `JWT_SECRET` and `JWT_EXPIRES_IN` are no longer used by the API: if they are still on Railway, they can be deleted.

Email preview in the browser (sample data, no DB or Resend):

```bash
pnpm --filter @desert-web/api email:preview   # → apps/api/tmp/email-preview/index.html
```

In development without `RESEND_API_KEY` every email is only written to the API log (to, subject, text). To see the customer emails too, set `CUSTOMER_EMAILS_ENABLED=true` in `.env`.

##### How to enable customer emails

1. Resend → Domains → Add domain (e.g. `desertai.lt`), add the DNS records and wait until the domain is "Verified".
2. Railway: set `RESEND_FROM_EMAIL` to an address on that domain, e.g. `Vincento Macarons <uzsakymai@desertai.lt>`, and `WEB_URL` (e.g. `https://desertai.lt`).
3. Railway: `CUSTOMER_EMAILS_ENABLED=true`. With the `resend.dev` sender the API will not start in production (a clear error in the deploy logs).
4. Then the "save the link" text on the confirmation page and in the order form can be changed (right now the customer gets no email).

#### Bot protection for orders

The API on Railway is publicly reachable, so all protections are applied in the API (not only in web):

- **The same principles for special orders** (`POST /special-orders`): the secret, rate limiting (the same limits, separate counters), Turnstile and `clientRequestId` idempotency; `GET /special-orders/access/:token` is rate-limited like `/orders/access`. `GET /special-orders/config` is public (like `/sale-windows/current`).
- **Only our web server.** In production `POST /orders` is accepted only with a correct `X-Internal-Secret` (`INTERNAL_API_SECRET`), otherwise 403 `FORBIDDEN_CLIENT`. So `INTERNAL_API_SECRET` is required in the web project too (Vercel): without it the site works, but orders are not submitted (the customer sees "Užsakymo pateikti nepavyko. Bandykite vėliau.", a clear error in the Vercel logs). Otherwise the API would rate-limit all customers as one Vercel IP.
- **Rate limiting by customer IP** (in memory, a single API instance): `POST /orders` 5 per 10 min and 20 per day, `GET /orders/access/:token` 60 per min, admin login `ADMIN_LOGIN_RATE_LIMIT` per `ADMIN_LOGIN_RATE_WINDOW_SECONDS`. Every attempt counts; when exceeded, 429 `TOO_MANY_REQUESTS` with `Retry-After`. All limits are in `apps/api/src/rate-limit/rate-limits.ts`.
- **Customer IP.** The web and admin servers pass the browser IP (`X-Client-IP`, accepted only with the secret). For direct requests in Railway production `X-Real-IP` is used, which the Railway edge sets itself ([Railway: Public Networking specs](https://docs.railway.com/networking/public-networking/specs-and-limits)); the last `X-Forwarded-For` hop may be an internal Railway proxy. Elsewhere (in development) `req.ip`.
- **Cloudflare Turnstile.** A widget in the order form (`interaction-only`, in Lithuanian); the API verifies the token via `siteverify` (5 s timeout) before reserving quantities. Invalid: 403 `TURNSTILE_FAILED`; Cloudflare unreachable: 503 `TURNSTILE_UNAVAILABLE` (the order is not accepted, the error is in the logs). A retry of an already created order (same `clientRequestId`) does not need a token.

Turnstile setup: Cloudflare → Turnstile → Add widget, **Widget Mode: Managed**, hostnames: the shop domain. Site key → Vercel web `NEXT_TURNSTILE_SITE_KEY` (read on the server, no redeploy needed), Secret key → Railway `TURNSTILE_SECRET_KEY`. In production (`NODE_ENV=production`, also Vercel Preview) both are required: the API does not start without `TURNSTILE_SECRET_KEY` (an error in the Railway deploy logs), and web without `NEXT_TURNSTILE_SITE_KEY` works but does not submit orders (an error in the Vercel logs). In development and tests without them the Cloudflare test "always passes" keys are used. Set both together.

#### DB indexes

In production (`NODE_ENV=production`) Mongoose does not create indexes automatically, and the unique indexes (`orders.orderNumber`, `orders.accessToken`, `specialOrders.requestNumber`, `specialOrders.accessToken`, `products.slug` etc.) are required. They are created by `db:indexes`:

```bash
pnpm turbo run build --filter=@desert-web/api
pnpm --filter @desert-web/api db:indexes
```

Run it **before the first production start and after every schema change**. Railway runs it itself before every deploy (`preDeployCommand` in `railway.json`). The script uses `createIndexes`: it creates the missing indexes and does not drop existing ones.

MongoDB Atlas → Network Access: allow connections from Railway (the simplest is `0.0.0.0/0` with a strong password).

### Web and Admin → Vercel

Two separate Vercel projects from the same repo:

| Setting        | web                                                                                                                                                | admin                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Root Directory | `apps/web`                                                                                                                                         | `apps/admin`                                                                             |
| Framework      | Next.js                                                                                                                                            | Next.js                                                                                  |
| Build Command  | `cd ../.. && pnpm turbo run build --filter=@desert-web/web`                                                                                        | `cd ../.. && pnpm turbo run build --filter=@desert-web/admin`                            |
| Env            | `API_URL=https://<api domain>`, `INTERNAL_API_SECRET` (the same as on Railway), `NEXT_TURNSTILE_SITE_KEY`; all three required, `SITE_URL` optional | `API_URL=https://<api domain>`, `INTERNAL_API_SECRET` (required, the same as on Railway) |

The web browser does not call the API: the pages and the order submission (Server Action) are handled by the web Next.js server. `NEXT_PUBLIC_API_URL` is no longer used (if it is still on Vercel, delete it). In production web **does not start** without `API_URL` (a clear error in the Vercel runtime logs, `src/instrumentation.ts`). Without `INTERNAL_API_SECRET` or `NEXT_TURNSTILE_SITE_KEY` the site works, but the order form returns "Užsakymo pateikti nepavyko. Bandykite vėliau.", and the Vercel logs show an error with the list of missing variables every time (like the admin login without the secret). With `INTERNAL_API_SECRET` the web server passes the real customer IP to the API (`X-Client-IP`), and in production the API accepts orders only with it. `SITE_URL` (e.g. `https://desertai.lt`) is used for absolute OG, `sitemap.xml`, `robots.txt` and JSON-LD addresses.

#### Web cache and revalidation

- The home page takes the windows (`GET /sale-windows/current`) from the Next cache (15 s, tag `sale-windows`), the shop info (`shop-info`) and the special order config (`special-order-config`) – 60 s. If the API is briefly unreachable, the last good data is shown. If the cached view already contradicts the clock (a window has already closed or should already have opened), the data is fetched again. The order page (`/uzsakymas`) is always fresh, and the API checks stock when ordering.
- After a successful order the Server Action clears `sale-windows`. After admin changes (windows, products and images, settings, order cancellation) the API calls web `POST /api/revalidate` with `X-Internal-Secret` (`INTERNAL_API_SECRET`) at `WEB_URL`: no new variables are needed, but **the API on Railway must have `WEB_URL`**, otherwise the changes show on the site only after 15–60 s. A web error or no response (up to 2 s) does not stop the admin action, it is only written to the API log.
- In production `WEB_URL` and `ADMIN_URL` must be `https://`; `http://localhost` is allowed only for a local run in production mode (e2e).

### Shop info

The seller details (name or company name, sole trader certificate No. or company code, address, email, phone), social network links (Facebook, Instagram, TikTok) and the home page texts (tagline and second line) are changed in **admin "Nustatymai" → "Parduotuvės informacija"** (only `owner` can change them, `staff` can see them), without a deploy. Stored in the settings document (`settings.shop`).

- An empty field means "not shown" (instead of an empty seller name the shop name is shown). Until the info is saved, the default values apply (`DEFAULT_SHOP_INFO`, `packages/shared/src/shop.ts`): they are changed in settings, not in the code.
- Validation: email format, phone (digits, spaces, "+"; shown on the site as "+370 612 34567"), social links only as a profile address (`https://` on the matching domain with a path, e.g. `instagram.com/vincentomacarons`; a bare platform home page is not shown).
- Web reads `GET /shop-info` (public, only public fields) with `revalidate: 60`; after the settings are saved the API clears the web cache, so the changes show right away (without `WEB_URL` – in about a minute). API unreachable (also at build time): the default values, the footer and the home page do not break.
- Customer emails (Reply-To and the footer) take the seller details from settings; while the email is empty, no Reply-To is set.
- Empty seller fields are shown as a warning on the admin overview (they do not block the build or publishing windows).

### Pickup

Pickup happens in one place and at the same time for all sale windows, so there are no pickup fields in the window. The location and time (free text) are changed in **admin "Nustatymai" → "Atsiėmimas"** (only `owner`) and stored as `settings.pickup = { location, hours }`.

- Until saved: the location is the seller's address (`settings.shop.seller.address`, empty: "Kovo 11-osios g. 33, Kaunas"), the time is "17:00–20:00" (`defaultPickupInfo`, `packages/shared/src/shop.ts`).
- Publicly: the `pickup` field of `GET /shop-info`. Customers (home page, `/uzsakymas`, the order page, emails) see "Atsiėmimas: {location}, {hours}".
- The old window fields `fulfillment.pickupLocation`, `pickupFrom`, `pickupTo` may stay in the DB, but are no longer read or written.
- On the admin overview the "Atsiėmimo sąrašas" button is shown for every published window that has already opened and has orders that are neither picked up nor cancelled.

## Main rules

- Money is in **cents** everywhere (integer), currency EUR.
- Times are stored in the DB in **UTC** and shown in `Europe/Vilnius` time (`formatShopDateTime` from `shared`).
- The **backend checks** whether the window is open on every order. Quantities are decreased atomically.
- Orders store copies of the product name and price.
- Validation: Zod schemas from `@desert-web/shared` (the API uses `ZodValidationPipe`, the frontends use the same schemas for forms).

The data model and decisions are described in the Claude project "Desert Web" (`duomenu-modelis.md`, `sprendimai-stekas.md`).

## Special orders

A request for a large quantity at any time (without a sale window), when it is enabled in settings. The admin confirms it with a final price and pickup, or rejects it. It does not touch sale window quantities. Pickup only, paid on pickup.

- **Settings** (admin "Nustatymai", `GET/PUT /admin/settings`, only `owner` can change them): `specialOrders.enabled` (disabled by default), `leadTimeDays` (0–60, default 7), `maxDaysAhead` (1–365, default 90). A single `settings` document `_id: 'global'`, created lazily.
- **Products:** "Specialūs užsakymai" and the minimum quantity in the product form. Only active products can be ordered; the minimum is checked for each line separately. Price in the request: a copy of the variant's base price (`estimatedUnitPriceCents`).
- **The desired date** is a calendar day `YYYY-MM-DD` (Vilnius calendar), stored as a string, so it does not shift because of the time zone or daylight saving time. Allowed from `today + leadTimeDays` to `today + maxDaysAhead` (inclusive, "today" in Vilnius time).
- **Statuses:** `requested` → `confirmed` → `completed`; `requested` → `rejected`; `requested | confirmed` → `cancelled`. Final: `completed`, `rejected`, `cancelled`. An invalid transition: 409 `INVALID_STATUS_TRANSITION`. Every change is a single conditional update (two admins at the same time: one wins). `completed` sets `payment.status = 'paid'`.
- **API:** public `GET /special-orders/config`, `POST /special-orders`, `GET /special-orders/access/:token`; admin `GET /admin/special-orders` (filters `status`, `desiredFrom`, `desiredTo`, `q`), `GET /admin/special-orders/stats`, `GET /admin/special-orders/:id`, `POST /admin/special-orders/:id/{confirm,reject,cancel,complete}`. Error codes: `SPECIAL_ORDER_ERROR_CODES` (`packages/shared`).
- The customer form and emails: part 2 (the place for the emails is marked `TODO(special-orders, 2 dalis)` in the API services).

## What's next

- [x] Admin login (API + admin app)
- [x] Admin product management (`/admin/products`; archived via `isActive: false`, no deletion)
- [x] Product images (Cloudinary: direct signed upload, up to 8, ordering, removal)
- [x] Admin sale window management (`/admin/sale-windows`: creation, quantities, publishing, open / close now, cancellation)
- [x] Order management (`/admin/orders`: list with filters, statuses forward, cancellation with quantities returned, bulk "Patvirtinti" / "Paruošta" via `POST /admin/orders/bulk-status`)
- [x] Admin overview (current window, stock, counters) and the pickup list (`/sale-windows/[id]/pickup`, `GET /admin/orders/pickup-list`, A4 printing)
- [x] Shop info and pickup in admin settings (`GET /shop-info`)
- [x] Emails via Resend: to the seller about a new order; to the customer (received, statuses) ready but disabled until the domain is verified
- [x] Order creation with atomic quantity reservation (idempotent by `clientRequestId`; no per-customer limits, only the window quantity limits it)
- [x] Customer shop: cart, order (pickup only, paid on pickup), order page, `/privatumas`
- [x] Order protection: only via the web server, rate limiting by customer IP, Cloudflare Turnstile
- [x] E2E tests (`pnpm e2e`)
- [ ] Verify the domain in Resend and enable customer emails
- [x] Special orders: API and admin (settings, requests, confirmation with price and pickup, rejection, cancellation, completion)
- [ ] Special orders: the customer form in `apps/web` and emails
- [ ] Payments (provider not chosen yet)
- [x] ESLint, CI
