# Seller leads: order alerts and enquiry inbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every product enquiry and every cart order reaches the seller by email and as a row in a new Enquiries tab, a cart order no longer reduces stock, and any mail that is not delivered is flagged to admins with its recipient and full content.

**Architecture:** A new `leads` table is written in the same transaction as an order and before any enquiry mail. `src/lib/leads.ts` owns reads and writes; `src/lib/lead-notify.ts` sends best-effort emails and `src/lib/mail-failures.ts` records every undelivered one for an admin tab; two thin API routes and a new `SellerLeads` component expose the inbox on `/dashboard/posts?tab=enquiries`.

**Tech Stack:** Next.js (breaking-changes version, see constraints), TypeScript, drizzle-orm on Postgres, PGlite in tests, vitest, plain CSS.

**Spec:** `docs/superpowers/specs/2026-11-26-seller-leads-inbox-design.md` (decisions 1, 2, 4 and 5 approved; decision 3, retention, is open: this plan ships **no purge** and the privacy wording does not state a retention period).

## Global Constraints

- Run tests with Node 22: `export PATH=$HOME/.nvm/versions/node/v22.22.2/bin:$PATH`. Final gate: `npx vitest run` and `npx tsc --noEmit` both pass.
- This Next.js version has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing route or page code.
- Schema changes go through drizzle: edit `src/db/schema.ts`, run `npm run db:generate` (next migration after `0038_marvelous_stepford_cuckoos.sql`), commit the generated SQL and `drizzle/meta` files. Tests use PGlite with all migrations.
- Seller-versus-admin restrictions stay exactly as they are. Leads are scoped to the signed-in seller's own account; the Enquiries tab is never shown to admins.
- UI follows the `rang-rajasthan-design` skill: DM Sans via `var(--font-sans)` / `var(--font-display)`, tokens only (no new hex values), sizes only from its type scale, light and dark from tokens, `.admin-*` / `.button` classes reused, `Toast` / `PageLoader` patterns, controls in a row share height and border. No inline styles for theme values.
- Buyer-facing copy, verbatim: button **Send order request**; fine print **Nothing is collected on Craftofy. The maker will contact you to agree payment and delivery.**
- Seller inbox empty state, verbatim: **No enquiries yet. When a buyer writes to you or sends an order request, it appears here.**
- Order and enquiry mails: recipient is the seller's public email, else the seller's account email (`users.email`); never an address the buyer typed. Reply-To is the buyer. Strip CR and LF from anything placed in a subject. Notification sending never throws to the buyer; a mail that is not sent (provider error **or** email not configured) is always recorded with `recordMailFailure` so admins see the recipient and full content.
- Undelivered-mail rows are admin-only: the page, the route and the tab badge never reach sellers or signed-out users.
- Do not touch production data or `.env.backend`. Do not start a second dev server (the user's is on :3000).
- Git: the working tree has unrelated uncommitted changes (fair, globals.css and others). Stage **only the files each task lists** (never `git add -A`), commit as `shellyy0819`, plain one-sentence messages in the repo's style, and **no `Co-Authored-By` or other attribution lines**.

## Review Focus

- A seller whose account is deactivated, or who shared no public email: no mail goes to a deactivated seller, an active one with no public email gets the account-email alert, and the lead row exists either way (Tasks 3, 4).
- A provider outage or missing mail setup: every unsent mail leaves exactly one open row with the intended recipient and the full text, the buyer still sees success, and the team alert never loops, floods (cap 10 per hour) or records a failure of its own (Tasks 3A, 3, 4).
- An anonymous enquiry that is a bot (hidden `companyWebsite` filled), contains a link, or targets an unapproved product: creates no lead (Task 4).
- A seller opening or updating another seller's lead, a non-UUID id, or a body that is `null`, an array or empty: 404 for the first two, 400 for the rest, and nothing changes (Tasks 1, 5).
- A buyer name or message containing line breaks or 1000 characters: no header injection in any subject, and the full message is stored (Tasks 3, 4).
- An order whose typed email differs from the signed-in email: the lead is marked unverified, Reply-To uses the typed address, and the seller's mail says nothing is collected and stock was not reduced (Tasks 2, 3).

---

### Task 1: `leads` table and data layer

**Files:**
- Modify: `src/db/schema.ts` (add `leads` after `bookings`)
- Create: `drizzle/0039_*.sql` and `drizzle/meta/*` (generated)
- Modify: `src/lib/types.ts` (add `Lead`)
- Create: `src/lib/leads.ts`
- Modify: `src/lib/users.ts` (`loadUser` counts and `deleteUser` message)
- Test: `tests/leads.test.ts`; update `tests/db-schema.test.ts` only if it enumerates tables

**Interfaces:**
- Produces (types, in `src/lib/types.ts`):
  `type LeadKind = 'enquiry' | 'order'`, `type LeadStatus = 'NEW' | 'REPLIED' | 'CLOSED'`,
  `type Lead = { id: string; createdAt: string; kind: LeadKind; productId: string | null; productName: string; quantity: number | null; totalPaise: number | null; orderId: string | null; buyerName: string; buyerEmail: string; buyerVerified: boolean; message: string; status: LeadStatus; read: boolean }`
- Produces (`src/lib/leads.ts`):
  `export const LEAD_STATUSES: readonly LeadStatus[]`
  `export type NewLead = { sellerId: string; kind: LeadKind; productId: string | null; productName: string; quantity?: number; totalPaise?: number; orderId?: string; buyerName: string; buyerEmail: string; buyerVerified: boolean; message: string }`
  `export async function insertLeads(q: Q, leads: NewLead[]): Promise<string[]>` (returns new ids; `Q` from `../db/client`, so it works in a transaction)
  `export async function listLeads(sellerEmail: string, opts?: { limit?: number; offset?: number }): Promise<Lead[]>` (newest first; limit default 50, max 100)
  `export async function countUnreadLeads(sellerEmail: string): Promise<number>`
  `export async function updateLead(sellerEmail: string, id: string, input: unknown): Promise<Lead>`
  `export function orderLeadMessage(lines: { name: string; quantity: number; unitPricePaise: number; lineTotalPaise: number }[]): string`

- [ ] **Step 1: Create the branch and write the failing tests** in `tests/leads.test.ts` (use `resetTestDb`, `makeSeller`, `getTestDb` from `./helpers/testdb`):
  - `inserts leads and lists only the signed-in seller's, newest first`: two sellers, three leads; `listLeads('a@x.co')` returns only A's, ordered by `createdAt` descending; `read` is `false`, `status` is `'NEW'`.
  - `counts unread and marks read once`: `countUnreadLeads` is 2; `updateLead(email, id, { read: true })` makes it 1 and a second call keeps the first `read_at` (query the row, compare timestamps).
  - `updates status`: `{ status: 'REPLIED' }` returns `status: 'REPLIED'`.
  - `rejects another seller's lead with 404, a non-UUID id with 404, and bad bodies with 400`: bodies `null`, `[]`, `{}`, `{ status: 'DONE' }`, `{ read: false }` each reject with `status: 400` (message `Choose a valid status.` for the status case).
  - `the unique index refuses two leads for the same order and seller` (`insertLeads` twice with the same `orderId` and `sellerId` rejects).
  - `orderLeadMessage` returns lines of the exact form `2 x T-Vase: ₹850.00 each, ₹1,700.00` joined by `\n` (use `money` from `src/lib/money.ts` to build the expected text).
  - `deleteUser refuses a user who has leads` (409, message still mentions deactivating).
- [ ] **Step 2: Run** `npx vitest run tests/leads.test.ts`. Expected: FAIL (module and table missing).
- [ ] **Step 3: Add the `leads` table** to `src/db/schema.ts` with the columns, checks and indexes from spec section 1 (`seller_id` references `users.id` on delete restrict; `order_id` and `product_id` are plain text with no foreign key; checks for `kind`, `status` and `quantity`; index `(seller_id, created_at desc)`; partial index on `seller_id where read_at is null`; partial unique index on `(order_id, seller_id) where order_id is not null`). Run `npm run db:generate`.
- [ ] **Step 4: Implement `src/lib/leads.ts` and the `Lead` types.** Sellers are matched by `lower(users.email) = lower(sellerEmail)`. `updateLead` accepts only an object with `status` in `LEAD_STATUSES` and/or `read: true`; `read: true` sets `read_at` only when null. Throw `ApiError` from `./errors`.
- [ ] **Step 5: Extend `loadUser`'s counts in `src/lib/users.ts`** with a `leads` count and include it in the `deleteUser` check (message unchanged).
- [ ] **Step 6: Run** `npx vitest run tests/leads.test.ts tests/db-schema.test.ts tests/users.test.ts`. Expected: PASS.
- [ ] **Step 7: Commit**
  ```bash
  git checkout -b feat/seller-leads-inbox
  git add src/db/schema.ts drizzle src/lib/types.ts src/lib/leads.ts src/lib/users.ts tests/leads.test.ts tests/db-schema.test.ts
  git commit -m "Seller leads: a leads table and the data layer for an inbox"
  ```

### Task 2: Orders write leads and stop reducing stock

**Files:**
- Modify: `src/lib/orders.ts` (`createOrder`)
- Test: `tests/orders.test.ts`, `tests/pg-concurrency.test.ts` (its `createOrder` cases), plus any other test the full run shows breaking

**Interfaces:**
- Consumes: `insertLeads`, `orderLeadMessage`, `NewLead` from `src/lib/leads.ts` (Task 1).
- Produces: `createOrder(input: unknown, userEmail: string): Promise<Order>` (same signature and result as today); side effect: one `leads` row per seller, same transaction.

- [ ] **Step 1: Update and add failing tests** in `tests/orders.test.ts`:
  - Rename the first test to `creates order and totals, and leaves stock unchanged` and expect stock `8` (not `6`).
  - `writes one lead per seller with only that seller's lines and total`: create two sellers and one product each with `makeSeller` and `createProduct` (as in `tests/product-enquiry.test.ts`), order both in one cart; assert two leads, each `kind: 'order'`, each `orderId` equal to the order id, each `totalPaise` equal to that seller's line total, each `message` containing only its own product name.
  - `marks the lead verified only when the typed email is the signed-in email`: order with `email: 'other@b.co'` for user `a@b.co` gives `buyerVerified: false` and `buyerEmail: 'other@b.co'`; with the same email gives `true`. An invalid typed email falls back to the signed-in email, verified.
  - `a rejected order writes no lead` (over-stock request, then `listLeads` for the seller is empty).
  - Keep the over-stock, quantity and duplicate-line tests as they are (validation against listed stock stays).
- [ ] **Step 2: Run** `npx vitest run tests/orders.test.ts`. Expected: FAIL (stock still reduced, no leads).
- [ ] **Step 3: In `createOrder`:** delete the `UPDATE products SET stock = stock - qty` loop and the row locks that only protected it (`.for('update', ...)`); keep all validation. After the `order_items` insert, group the validated items by `r.p.sellerId` and call `insertLeads(tx, ...)` with one `NewLead` per seller (`kind: 'order'`, `productName` is the first product's name plus ` and N more` when the seller has several, `quantity` is the seller's total units, `totalPaise` the seller's subtotal, `message: orderLeadMessage(lines)`, buyer fields per the verified rule above).
- [ ] **Step 4: Update `tests/pg-concurrency.test.ts`:** its concurrent-order case no longer asserts over-sell protection; assert both concurrent requests succeed and stock is unchanged. Run `npx vitest run tests/orders.test.ts tests/pg-concurrency.test.ts tests/admin.test.ts tests/users.test.ts tests/no-dummy-data.test.ts`. Expected: PASS (fix any other test that assumed stock drops).
- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/orders.ts tests/orders.test.ts tests/pg-concurrency.test.ts
  git commit -m "Seller leads: an order request saves a lead per seller and no longer reduces stock"
  ```

### Task 3A: Undelivered-mail log

**Files:**
- Modify: `src/db/schema.ts` (add `mailFailures` after `leads`), `src/lib/engagement-limits.ts`
- Create: `drizzle/0040_*.sql` and `drizzle/meta/*` (generated by `npm run db:generate`), `src/lib/mail-failures.ts`
- Test: `tests/mail-failures.test.ts`

**Interfaces:**
- Consumes: `sendMail`, `mailConfigured` (`src/lib/mailer.ts`), `teamRecipients` (`src/lib/workshop-notify.ts`), `createLimiter` (`src/lib/rate-limit.ts`).
- Produces (`src/lib/mail-failures.ts`):
  `export const NOT_CONFIGURED_REASON = 'Email is not configured.'`
  `export type MailFailureKind = 'order_alert' | 'enquiry_mail' | 'enquiry_alert'`
  `export type MailFailure = { id: string; createdAt: string; kind: MailFailureKind; leadId: string | null; to: string; replyTo: string | null; subject: string; body: string; reason: string; resolvedAt: string | null }`
  `export async function recordMailFailure(input: { kind: MailFailureKind; leadId?: string; to: string; replyTo?: string; subject: string; body: string; reason: string }): Promise<void>` (never throws: inserts the row first, then makes the capped best-effort team alert)
  `export async function listMailFailures(opts?: { resolved?: boolean; limit?: number }): Promise<MailFailure[]>` (newest first; `resolved` false by default; limit default 100)
  `export async function countOpenMailFailures(): Promise<number>`
  `export async function resolveMailFailure(id: string, adminEmail: string): Promise<MailFailure>` (idempotent; `ApiError` 404 for an unknown or non-UUID id)
  In `engagement-limits.ts`: `export let mailFailureAlertLimiter = createLimiter(10, 3_600_000)` and reset it inside `resetLimitersForTests`.

- [ ] **Step 1: Write failing tests** in `tests/mail-failures.test.ts` (`setMailSenderForTests`, `resetLimitersForTests`):
  - `records recipient, reply-to, subject, full body and reason; listMailFailures and countOpenMailFailures return it`.
  - `a reason over 500 characters is cut to 500 and the body is stored in full`.
  - `resolving sets resolvedAt, is idempotent, hides the row from the open list and count, and shows it with resolved: true`; unknown and non-UUID ids reject with 404.
  - `the team alert goes to teamRecipients with subject "Undelivered mail to <to>" and a body containing the recipient, reason and original body`.
  - `no team alert when mail is not configured (the row is still recorded)`.
  - `a team alert that fails does not throw and records no extra row`.
  - `at most 10 team alerts per hour: the 11th failure is recorded but sends no alert`.
- [ ] **Step 2: Run** `npx vitest run tests/mail-failures.test.ts`. Expected: FAIL.
- [ ] **Step 3: Add the `mail_failures` table** to `src/db/schema.ts` per spec section 8 (check on `kind`; partial index on `created_at where resolved_at is null`; `resolved_by` references `users.id` on delete set null), run `npm run db:generate`, then implement `src/lib/mail-failures.ts` and the limiter. The team alert uses the same wording style as `src/lib/workshop-notify.ts`; it is not recorded as a failure when it fails.
- [ ] **Step 4: Run** `npx vitest run tests/mail-failures.test.ts tests/db-schema.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add src/db/schema.ts drizzle src/lib/mail-failures.ts src/lib/engagement-limits.ts tests/mail-failures.test.ts tests/db-schema.test.ts
  git commit -m "Seller leads: a log of undelivered mail that also tells the team"
  ```

### Task 3: Notification emails and the orders route

**Files:**
- Create: `src/lib/lead-notify.ts`
- Modify: `src/app/api/orders/route.ts`
- Test: `tests/lead-notify.test.ts`

**Interfaces:**
- Consumes: leads rows (Task 1), orders (Task 2), `recordMailFailure` and `NOT_CONFIGURED_REASON` (Task 3A); `sendMail`, `mailConfigured` from `src/lib/mailer.ts`; `hostConfig` from `src/lib/hosts.ts`; `requestOrigin` from `src/lib/public-origin.ts`; `money` from `src/lib/money.ts`.
- Produces:
  `export async function notifyOrderLeads(orderId: string, origin?: string): Promise<{ sent: number }>`
  `export async function notifyEnquiryLead(leadId: string, origin?: string): Promise<boolean>`
  `export function orderLeadMail(lead: Lead, origin: string): { subject: string; text: string }`
  `export function enquiryLeadMail(lead: Lead, origin: string): { subject: string; text: string }`
  Both notify functions never throw, and every mail they cannot send (email not configured, or `sendMail` throws) is recorded with `recordMailFailure` (`kind` `'order_alert'` or `'enquiry_alert'`, `to` the intended recipient, `replyTo` the buyer, `subject` and `body` exactly as they would have been sent, `reason` the error message or `NOT_CONFIGURED_REASON`). Recipient: seller's `seller_profiles.public_email`, else `users.email`; skip sellers with `users.active = false`.

- [ ] **Step 1: Write failing tests** in `tests/lead-notify.test.ts` (use `setMailSenderForTests` as in `tests/product-enquiry.test.ts`):
  - `order mail goes to the public email with Reply-To the buyer`: subject exactly `New order request: Asha (2 items)` for 2 units; body contains the lead's message lines, `Nothing is collected on Craftofy.`, `Your stock has not been reduced`, and a link ending in `/dashboard/posts?tab=enquiries`.
  - `falls back to the seller's account email when there is no public email`.
  - `a two-seller order sends each seller a mail with only their own product names`.
  - `a deactivated seller gets no mail but the lead row remains`.
  - `does not throw when mail is not configured or the sender fails; resolves with sent: 0`.
  - `a failed send records one failure per mail with the intended recipient, subject, full body and the provider's message; with mail not configured it records one per mail with the not-configured reason; a deactivated seller records none (nothing was attempted)`.
  - `strips line breaks from the buyer name in the subject` (buyer name `"Asha\r\nBcc: x@y.co"` yields a one-line subject).
  - `enquiryLeadMail` subject is `New enquiry about T-Vase on Craftofy` and `notifyEnquiryLead` sends to the account email with Reply-To the buyer.
- [ ] **Step 2: Run** `npx vitest run tests/lead-notify.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `src/lib/lead-notify.ts`** following the structure of `src/lib/booking-notify.ts` (`oneLine`, `mailConfigured()` guard, try/catch around everything, `Promise.all` per seller). Dashboard link: `${hostConfig().dashboardOrigin ?? origin}/dashboard/posts?tab=enquiries`. Mail wording per spec section 3.
- [ ] **Step 4: In `POST /api/orders`,** after `createOrder`, `await notifyOrderLeads(order.id, requestOrigin(req.headers) ?? undefined)` before `revalidatePath`. Order response and status are unchanged.
- [ ] **Step 5: Run** `npx vitest run tests/lead-notify.test.ts tests/orders.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit**
  ```bash
  git add src/lib/lead-notify.ts src/app/api/orders/route.ts tests/lead-notify.test.ts
  git commit -m "Seller leads: sellers are emailed when a buyer sends an order request"
  ```

### Task 4: Enquiries save a lead and no longer need a public email

**Files:**
- Modify: `src/lib/product-enquiry.ts` (`sendProductEnquiry`)
- Test: `tests/product-enquiry.test.ts`, `tests/product-enquiry-route.test.ts`

**Interfaces:**
- Consumes: `insertLeads` (Task 1), `notifyEnquiryLead` (Task 3), `recordMailFailure` and `NOT_CONFIGURED_REASON` (Task 3A).
- Produces: `sendProductEnquiry(productId, raw, opts)` keeps its signature and `SentEnquiry` shape. New order of work: validate, load the approved product (404 otherwise), block links for anonymous visitors, return early for the bot field (no lead), call `opts.beforeSend?.()`, insert the lead (`kind: 'enquiry'`, seller from the product row, `buyerVerified: Boolean(opts.signedInEmail)`), then send mail only when the product has a public email and mail is configured. A send failure (or mail not configured) is swallowed for the buyer and recorded with `recordMailFailure` (`kind: 'enquiry_mail'`, `to` the public email, `replyTo` the buyer, `subject` and `body` as composed, without photos). With no public email, call `notifyEnquiryLead`. `SentEnquiry.to` is the public email, or `the maker's Craftofy inbox` when there is none.

- [ ] **Step 1: Update and add failing tests.** In `tests/product-enquiry.test.ts`:
  - Replace `409s when the seller shares no email, and sends nothing` with `saves the lead and alerts the seller's account email when there is no public email` (no throw; one lead; one mail to the account email with `replyTo` the buyer; result `to` is `the maker's Craftofy inbox`).
  - Add `saves a lead before mailing, verified only for a signed-in buyer` (anonymous gives `buyerVerified: false`, `signedInEmail` gives `true`; the message is stored in full).
  - Add `a failed send keeps the lead, the buyer still gets a result, and one failure is recorded with the public email as recipient and the full composed text`.
  - Add `with mail not configured the lead is saved, nothing is sent, no error is thrown, and one failure is recorded with the not-configured reason`.
  - Add `bots, anonymous links and unapproved products create no lead`.
  - Update any test that expected 502 or 503 from `sendProductEnquiry` to the new rules above.
  In `tests/product-enquiry-route.test.ts`, remove the failed-sends clause from `junk requests do not use the quota up` (a failed send now saves the lead and counts); keep the invalid, unknown-product and bot clauses and every other limiter test.
- [ ] **Step 2: Run** `npx vitest run tests/product-enquiry.test.ts tests/product-enquiry-route.test.ts`. Expected: FAIL on the new and changed cases.
- [ ] **Step 3: Restructure `sendProductEnquiry`** as described under Produces. Keep `hasLink`, rate-limit hooks, photo attachments and the mail text exactly as they are for the public-email path.
- [ ] **Step 4: Run the same files.** Expected: PASS. Also run `npx vitest run tests/email-maker-dialog.test.tsx` (the buyer-side dialog must still pass unchanged).
- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/product-enquiry.ts tests/product-enquiry.test.ts tests/product-enquiry-route.test.ts
  git commit -m "Seller leads: a product enquiry is saved for the seller, and works without a public email"
  ```

### Task 5: Leads API for sellers

**Files:**
- Create: `src/app/api/leads/route.ts`, `src/app/api/leads/[id]/route.ts`
- Test: `tests/leads-routes.test.ts`

**Interfaces:**
- Consumes: `listLeads`, `countUnreadLeads`, `updateLead` (Task 1); `requireStaff` from `src/lib/authz.ts`; `handle`, `json`, `readJson` from `src/lib/api.ts`.
- Produces: `GET /api/leads?limit&offset` returns `Lead[]`; `GET /api/leads?unread=1` returns `{ unread: number }`; `PATCH /api/leads/[id]` with `{ status?, read? }` returns the updated `Lead`. All responses carry `cache-control: no-store`; all are scoped to the signed-in user's own email.

- [ ] **Step 1: Write failing tests** in `tests/leads-routes.test.ts` (mock `@/auth` as `tests/product-enquiry-route.test.ts` does):
  - `a seller lists only their own leads`; `?unread=1` returns `{ unread: 2 }`.
  - `signed out gets 401 on both routes`.
  - `an admin gets none of a seller's leads from GET` (admin session, empty array).
  - `PATCH on another seller's lead returns 404 and changes nothing`.
  - `PATCH with an invalid status or a null body returns 400`.
  - `PATCH read:true sets read once` (a second call leaves the stored `read_at` unchanged).
- [ ] **Step 2: Run** `npx vitest run tests/leads-routes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement both routes** in the style of `src/app/api/products/[id]/stock/route.ts` (`export const dynamic = 'force-dynamic'`, `handle(...)`, `requireStaff(await auth())`).
- [ ] **Step 4: Run** `npx vitest run tests/leads-routes.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add src/app/api/leads tests/leads-routes.test.ts
  git commit -m "Seller leads: API for a seller to list, read and update their leads"
  ```

### Task 6: Enquiries tab in the seller dashboard

**Files:**
- Modify: `src/lib/new-post-param.ts` (`sellerTab`), `src/components/SellerTabs.tsx`, `src/app/dashboard/posts/page.tsx`, `src/app/globals.css` (badge rule next to the existing `.seller-tabs` rules)
- Create: `src/components/SellerLeads.tsx`, `src/components/SellerLeads.css`
- Test: `tests/seller-leads.test.tsx`, `tests/seller-leads-type-scale.test.ts`, plus any existing test of `sellerTab` or `SellerTabs`

**Interfaces:**
- Consumes: `Lead`, `LeadStatus` (Task 1), `listLeads`, `countUnreadLeads`, the Task 5 routes.
- Produces:
  `sellerTab(searchParams): 'products' | 'workshops' | 'enquiries'` (`?tab=enquiries` gives `'enquiries'`, anything unknown gives `'products'`)
  `SellerTabs({ current, unread }: { current: 'products' | 'workshops' | 'enquiries'; unread?: number })`
  `SellerLeads({ initial }: { initial: Lead[] })`

- [ ] **Step 1: Write failing tests.** `tests/seller-leads.test.tsx` (jsdom; follow the dialog handling in `tests/dialogs-loading.test.tsx` and the fetch stubbing in `tests/seller-onboarding-notice.test.tsx`):
  - `sellerTab('enquiries')` is `'enquiries'`; unknown values stay `'products'`.
  - `SellerTabs` shows an Enquiries link with `aria-current="page"` when current, and a badge with the count only when `unread > 0`.
  - `SellerLeads` with no leads shows the empty-state sentence from Global Constraints exactly.
  - Rows show kind chip (`Enquiry` / `Order request`), product name, buyer name and a status chip; an unread row is marked.
  - Clicking a row's title (a real `<button>`) opens a dialog showing the buyer's email, the message, and for an order the total; a `PATCH /api/leads/<id>` with `{ read: true }` fires once for an unread lead and not for a read one.
  - The status select (`aria-label="Status"`) sends `{ status: 'REPLIED' }`; when the request fails the select returns to its previous value and `role="alert"` text appears.
  - The reply link is `mailto:` the buyer's address with `subject=Re%3A%20<product name>` (URL-encoded); Escape closes the dialog and focus returns to the title button.
  `tests/seller-leads-type-scale.test.ts`: follow `tests/class-page-type-scale.test.ts`; pin `SellerLeads.css` to row title `500 18px var(--font-display)`, body and meta `12px`, chips `11px` / `700`, and assert it contains no hex colours.
- [ ] **Step 2: Run** `npx vitest run tests/seller-leads.test.tsx tests/seller-leads-type-scale.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Widen `sellerTab` and `SellerTabs` (plain links, badge `<span aria-label="N unread">` styled with `--orange` fill and white text, rule in `globals.css`). In `page.tsx`, for non-admins load `countUnreadLeads(user.email)` always and `listLeads(user.email)` only when `tab === 'enquiries'`, render `<SellerLeads initial={leads} />` for that tab, pass `unread` to `SellerTabs`, and add the breadcrumb `My enquiries` (path `/dashboard/posts?tab=enquiries`). Admins keep `tab = 'products'` and no tabs. Build `SellerLeads` on the patterns in `SellerWorkshops.tsx` and `ProductDetail` (real button title, Escape and ✕ close, Tab trapped, focus returns, `—` for empty values); buttons use `disabled` and `aria-busy`; status select uses `admin-status-select`.
- [ ] **Step 4: Run** `npx vitest run tests/seller-leads.test.tsx tests/seller-leads-type-scale.test.ts tests/admin-gate.test.tsx tests/craft-tabs-focus-css.test.ts`. Expected: PASS.
- [ ] **Step 5: Look at it.** Ask the user to open `/dashboard/posts?tab=enquiries` as a seller on their running dev server at 390px, about 700px and 1280px, light and dark (do not start a second server). Fix anything they report before committing.
- [ ] **Step 6: Commit**
  ```bash
  git add src/lib/new-post-param.ts src/components/SellerTabs.tsx src/components/SellerLeads.tsx src/components/SellerLeads.css src/app/dashboard/posts/page.tsx src/app/globals.css tests/seller-leads.test.tsx tests/seller-leads-type-scale.test.ts
  git commit -m "Seller leads: an Enquiries tab with an unread count, a detail view and status"
  ```
  (`globals.css` already has unrelated uncommitted edits: stage only your hunk with `git add -p src/app/globals.css`.)

### Task 6A: Undelivered mail tab for admins

**Files:**
- Create: `src/app/dashboard/mail-problems/page.tsx`, `src/components/MailFailures.tsx`, `src/components/MailFailures.css`, `src/app/api/mail-failures/[id]/route.ts`
- Modify: `src/components/AdminTabs.tsx` (new tab and optional badge), `src/app/dashboard/layout.tsx` (pass the open count for admins)
- Test: `tests/mail-failures-ui.test.tsx`, `tests/mail-failures-route.test.ts`, `tests/mail-failures-type-scale.test.ts`

**Interfaces:**
- Consumes: `listMailFailures`, `countOpenMailFailures`, `resolveMailFailure`, `MailFailure` (Task 3A); `requireAdminPage` from `src/lib/admin-page.ts`; `requireAdmin` from `src/lib/authz.ts`.
- Produces:
  `AdminTabs({ mailProblems }: { mailProblems?: number })` (new tab `{ href: '/dashboard/mail-problems', label: 'Undelivered mail' }`; a badge with the count only when above zero)
  `MailFailures({ initial, showing }: { initial: MailFailure[]; showing: 'open' | 'resolved' })`
  `PATCH /api/mail-failures/[id]` with `{ resolved: true }` returns the updated `MailFailure`; admin only (403/401 otherwise), 404 for an unknown id, 400 for any other body.

- [ ] **Step 1: Write failing tests.**
  `tests/mail-failures-route.test.ts` (mock `@/auth`): a seller and a signed-out user are refused; an admin resolves a row and a second call still succeeds; unknown id 404; body `null`, `[]`, `{}` or `{ resolved: false }` returns 400.
  `tests/mail-failures-ui.test.tsx` (jsdom): `AdminTabs` shows the Undelivered mail link, with the badge only when `mailProblems > 0`; `MailFailures` with no rows shows `No undelivered mail.`; a row shows the kind chip, `To:` address, subject, reason and the full body with line breaks kept; **Send it yourself** is a `mailto:` link to the recipient with `subject` and `body` URL-encoded; **Mark resolved** sends `PATCH` with `{ resolved: true }`, removes the row from the open list and shows an inline `role="alert"` message when it fails.
  `tests/mail-failures-type-scale.test.ts`: pin `MailFailures.css` to the site type scale as in Task 6 and assert it contains no hex colours.
- [ ] **Step 2: Run** the three files with `npx vitest run`. Expected: FAIL.
- [ ] **Step 3: Implement.** Page: `await requireAdminPage()`, breadcrumbs Home › Dashboard › Undelivered mail, `?show=resolved` switches the list (links for Open and Resolved), body text in a block with `white-space: pre-wrap`. Route in the style of `src/app/api/products/[id]/stock/route.ts` using `requireAdmin`. Layout: when the user is an admin, `AdminTabs` gets `mailProblems={await countOpenMailFailures()}`.
- [ ] **Step 4: Run** the three files plus `npx vitest run tests/admin-gate.test.tsx`. Expected: PASS.
- [ ] **Step 5: Look at it.** Ask the user to open `/dashboard/mail-problems` as an admin on their running dev server (add a failure by sending an enquiry with mail unconfigured), at 390px, about 700px and 1280px, light and dark. Fix anything they report.
- [ ] **Step 6: Commit**
  ```bash
  git add src/app/dashboard/mail-problems src/components/MailFailures.tsx src/components/MailFailures.css "src/app/api/mail-failures" src/components/AdminTabs.tsx src/app/dashboard/layout.tsx tests/mail-failures-ui.test.tsx tests/mail-failures-route.test.ts tests/mail-failures-type-scale.test.ts
  git commit -m "Seller leads: admins see undelivered mail with the recipient and full content"
  ```

### Task 7: Buyer copy, privacy and seller welcome

**Files:**
- Modify: `src/components/CartDialog.tsx`, `src/components/StoreProvider.tsx`, `src/app/privacy/page.tsx`, `src/components/SellerWelcome.tsx`
- Test: any test the full run shows referencing the old copy; add assertions to the nearest existing tests for the cart, privacy page and seller welcome

**Interfaces:** none new.

- [ ] **Step 1: Write failing assertions.** Cart dialog shows the button **Send order request** (signed in), **Sign in with Google to send an order request** (signed out) and the fine print from Global Constraints, and no longer contains `Place order` or `No payment is collected.`. The checkout notice in `StoreProvider` reads `Order request sent! Total <money>. Nothing is collected on Craftofy; the maker will contact you.`. The privacy page contains a paragraph stating that when you write to a maker or send an order request, Craftofy saves your name, email and message so the maker can reply, emails them to the maker, and shows them only to that maker and the Craftofy team (including when the email to the maker could not be delivered, so the team can pass it on), with no retention period stated, and tells people to write to the contact address the page already shows to ask for their messages to be deleted. The seller welcome page contains the sentence `Buyer messages and order requests reach you by email and in your Enquiries tab.`
- [ ] **Step 2: Run** `npx vitest run` for the files that match (`grep -rl "Place order\|Order created\|No payment is collected" tests src`). Expected: FAIL on the new assertions.
- [ ] **Step 3: Make the copy changes** in the four files, matching neighbouring markup and type sizes.
- [ ] **Step 4: Full gate:** `npx vitest run` and `npx tsc --noEmit`. Expected: both pass.
- [ ] **Step 5: Commit**
  ```bash
  git add src/components/CartDialog.tsx src/components/StoreProvider.tsx src/app/privacy/page.tsx src/components/SellerWelcome.tsx tests
  git commit -m "Seller leads: the cart says order request, and the privacy and welcome pages say how leads work"
  ```
  (Stage only the test files you changed.)

## Self-review

- **Spec coverage:** data model (Task 1), order write path and stock (Task 2), undelivered-mail log and team alert (Task 3A), notification emails (Task 3), enquiry write path and no-public-email alert (Task 4), API (Task 5), Enquiries tab and empty state (Task 6), admin Undelivered mail tab (Task 6A), buyer copy, privacy, welcome and deleteUser guard (Tasks 7 and 1), testing section covered across tasks, rollout items 3 and 4 are for the user. **Gap by decision:** retention purge is deliberately not built (spec decision 3 open); privacy wording states no period.
- **Behavior changes the spec implies, to confirm at review:** a failed enquiry send is swallowed for the buyer (who sees success) but always flagged to admins in the new tab and by one capped team email; it counts against the anonymous quotas; and the 503 for unconfigured mail is gone because the lead is saved either way. When the mail provider is down, a buyer's request can wait for the 10-second send timeout once; the team alert is skipped when mail is not configured.
- **Type consistency:** `Lead`, `LeadStatus`, `NewLead`, `insertLeads`, `listLeads`, `countUnreadLeads`, `updateLead`, `notifyOrderLeads`, `notifyEnquiryLead`, `recordMailFailure`, `listMailFailures`, `countOpenMailFailures`, `resolveMailFailure`, `NOT_CONFIGURED_REASON` are named identically wherever used.
