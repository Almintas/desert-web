# Desert Web: instructions for agents

A dessert shop where orders can only be placed during a sales window opened by the admin. Special orders (large quantities) go through as a request that the admin approves.

## Stack

- pnpm workspaces + Turborepo. Node 24, pnpm 10.
- `apps/api`: NestJS 11, Mongoose 8, MongoDB Atlas. Deployed to Railway.
- `apps/web`, `apps/admin`: Next.js (App Router), React 19. Deployed to Vercel.
- `packages/shared`: Zod 4 schemas, DTO types, enums, helpers. Compiled to CJS `dist/`.

## Rules

- Money is stored only in cents (`*Cents`, integer). No float amounts.
- Dates are stored in the DB as UTC and shown in `Europe/Vilnius` time (`SHOP_TIMEZONE`).
- Input validation: a Zod schema in the `shared` package, used by the API through `ZodValidationPipe`. No `class-validator`.
- API responses are `*Dto` types from `shared` (IDs as strings, dates as ISO strings). Never return Mongoose documents directly.
- The backend checks whether the window is open on every order. Quantity is reserved with a single atomic `updateOne` with the condition `quantityAvailable >= qty` and `$inc` via `arrayFilters`, in a transaction together with creating the order.
- Orders store copies of the product name and price.
- UI texts are written in Lithuanian (see Language).

## Language

The codebase is in English. Lithuanian stays only where the shop's users see it.

English: identifiers, file and folder names (except the public URL segments below), comments and JSDoc, test titles (describe/it/test), log and console output, script output, developer-only error messages (env validation, startup checks, asserts), CI config, README, CLAUDE.md, commit messages and PR descriptions.

Lithuanian (keep as is):

- UI texts in web and admin, email templates, aria-labels, page titles and meta descriptions.
- API error `message` texts that web or admin can show to a user. Error `code` values stay English.
- Public URL segments and query params: `/uzsakymas`, `/specialus-uzsakymas`, `/privatumas`, `/taisykles`, `?preke=`. In the App Router the folder name is the URL, and these links were already sent to customers in emails.
- Shop data: `seed.ts`, `extra-products.ts`, allergen labels, Lithuanian synonyms in `migrate-allergens`.
- Strings in tests that must match the UI (getByRole/getByText names, expected email text, expected error messages). Only the test title is English.
- An English comment may quote a UI label in Lithuanian when that is what the user sees, e.g. `// The "Atšaukti užsakymą" button calls cancel, not changeStatus.`

## Commands

- `pnpm dev`, `pnpm build`, `pnpm typecheck`
- For one app: `pnpm turbo run <task> --filter=@desert-web/<api|web|admin|shared>`

## Git

- Commit with `--author="Almintas <107874379+Almintas@users.noreply.github.com>"`; do not change git config.
- Do not add `Co-Authored-By: Claude`, `Claude-Session` or `Generated with Claude Code` lines to commit messages or PR descriptions.
