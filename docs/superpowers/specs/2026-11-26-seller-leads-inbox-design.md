# Seller leads: order alerts and enquiry inbox: design

Date: 2026-11-26. Status: decisions 1, 2 and 4 approved on 2026-11-26; decision 3 (retention) still open, 12 months proposed as the default. Covers steps 1 and 2 of the plan discussed on 2026-11-26. Step 3 (seller analytics) is out of scope here.

## Intent

Craftofy takes no payment and no commission; its value to a seller is **leads**: buyers who want their work. Today a lead can be lost:

- A cart "order" is saved, its quantity is taken off the product's stock, and **the seller is never told** (`src/lib/orders.ts` has no mailer; `POST /api/orders` has no notify call).
- A product enquiry is only an email. There is no record in the seller's dashboard, and if the seller has shared no public email the buyer gets a 409 (`src/lib/product-enquiry.ts`), so that seller can never receive a lead.
- If mail is not configured, both fail silently.

This spec makes every product enquiry and every cart order reach the seller (by email, and as a row in a new inbox in their dashboard), without changing the "direct, no middleman" promise.

## Goals

- A seller is emailed when a buyer sends a cart order that includes any of their products.
- A seller sees every product enquiry and order request in a new **Enquiries** tab on `/dashboard/posts`, with an unread count, newest first.
- A lead is saved in the database before any email is attempted, so a mail failure or a missing seller email never loses it.
- A seller with no public email can still receive product enquiries.
- A cart order no longer reduces the product's stock; the seller changes stock themselves after agreeing with the buyer.
- A seller can mark a lead New, Replied or Closed, and reply by email in one click (the buyer's address is shown to the seller only).
- **Every mail that is not delivered is flagged to admins**: a seller alert, an enquiry mail or an account-email alert that fails, or that cannot be sent because email is not configured, leaves a row an admin sees in the dashboard with the recipient, subject, reason and the full content, so an admin can pass it on by hand.

## Non-goals

- No payments, payouts, shipping, invoices, reviews or buyer accounts beyond today's Google sign-in for orders.
- No in-app chat or messaging. Replies happen by email, so Craftofy stays out of the middle.
- No change to workshop bookings: they already have a host email and a per-workshop bookings table (`booking-notify.ts`, `dashboard/workshops/[id]/bookings`). They are not copied into the inbox in this version.
- No seller analytics (views, contacts); that is step 3.
- No SMS or WhatsApp notifications.
- No automatic retry and no resend button for undelivered mail in this version; an admin forwards it by hand (the dashboard row offers a prefilled `mailto:` link).
- No change to who can see what in the admin dashboard beyond adding the inbox for the seller's own leads.

## Anti-goals

- A seller seeing another seller's leads, or any buyer data not meant for them.
- A buyer's email or message reaching the public site, the sitemap, `llms.txt`, logs or analytics events.
- A lost lead: an order saved but no lead row, a lead row missing because mail failed, or a double lead from a retry.
- One slow or failing email blocking a buyer's order or enquiry (notifications are best effort and never throw to the buyer).
- A mail that fails and leaves no trace: the buyer sees success, so the failure must be visible to admins with the recipient and content, never only in a server log.
- Weakening the existing enquiry abuse protections (rate limits, link blocking for anonymous visitors, the rule that mail goes only to the seller's own address, never to one the buyer supplies).
- Any visible regression for admins, or for sellers who have no leads.

## Constraints

- Seller-versus-admin restrictions stay as they are: a seller cannot publish or delete, sees no seller picker and never sees other sellers' data. The inbox is scoped to `sellerId = the signed-in seller`; an admin may see all leads on a separate admin view only if asked later (not in this version).
- Reuse existing UI: `SellerTabs`, `.admin-*` list and form classes, `PageLoader`, `Toast`, `Breadcrumbs`. Follow the `rang-rajasthan-design` skill: DM Sans, tokens from `globals.css`, sizes from the type scale, light and dark from tokens only, no new hex values or one-off inline styles.
- This Next.js version has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing route, page or server-action code.
- Schema changes go through drizzle: edit `src/db/schema.ts`, run `npm run db:generate` (the next migration after `0038_marvelous_stepford_cuckoos.sql`), and tests use PGlite with all migrations. Run tests on Node 22.
- Mail goes through `src/lib/mailer.ts` (`sendMail`, `mailConfigured`). Use the same best-effort pattern as `notifyBooking`: never throw to the caller.
- A dev server may already be running on :3000 and `.env.local` points at a local database; do not touch production data and do not start a second server.

## Current behavior (verified in code)

| Area | Today |
|---|---|
| `createOrder` | One transaction: lock products, validate stock and price, insert `orders` (status `DEMO_ORDER_CREATED`, note "No payment has been collected.") and `order_items`, then `UPDATE products SET stock = stock - qty`. No seller is notified. `order_items` stores `productId` and a seller **name**, not a seller id. |
| `POST /api/orders` | Signed-in buyers only (`requireUser`). Returns 201 and revalidates the layout. |
| `sendProductEnquiry` | Validates name, email, message (links blocked for anonymous visitors), loads the approved product, **409 if the product has no public email**, then sends one mail to the seller's public email with Reply-To set to the buyer. Returns the mail as sent. |
| `POST /api/products/[id]/enquiry` | Anonymous or signed-in. Four rate limiters (per account or IP, per buyer and product pair, per product for anonymous, global for anonymous). |
| Seller dashboard | `/dashboard/posts` with `SellerTabs`: My Products, My Workshops. |
| Buyer cart UI | `CartDialog`: button "Place order", fine print "No payment is collected." |

## Design

### 1. Data model: one `leads` table

New table `leads` (one row per seller per event):

| Column | Type | Notes |
|---|---|---|
| `id` | text primary key | `crypto.randomUUID()` |
| `created_at` | timestamptz not null, default now | |
| `seller_id` | uuid not null, references `users.id`, on delete restrict | resolved from `products.seller_id` |
| `kind` | text not null | check in (`'enquiry'`, `'order'`) |
| `product_id` | text null | no foreign key (history survives a deleted product, same reason as `order_items`) |
| `product_name` | text not null | copied at write time |
| `quantity` | integer null | orders only; check `quantity is null or quantity >= 1` |
| `total_paise` | bigint null | orders only: the seller's own lines only, not the whole cart |
| `order_id` | text null | links to `orders.id` for orders; no foreign key |
| `buyer_name` | text not null | max 100 |
| `buyer_email` | text not null | max 254; verified when the buyer was signed in |
| `buyer_verified` | boolean not null | true when taken from the session |
| `message` | text not null | enquiry: the message (max 1000). order: a generated summary of the seller's lines |
| `status` | text not null, default `'NEW'` | check in (`'NEW'`, `'REPLIED'`, `'CLOSED'`) |
| `read_at` | timestamptz null | set the first time the seller opens it |

Indexes: `(seller_id, created_at desc)` for the inbox, and `(seller_id) where read_at is null` for the unread count. Unique `(order_id, seller_id)` where `order_id is not null`, so a retried order cannot create two leads for the same seller.

A multi-seller cart creates **one lead per seller**, each with only that seller's lines and total.

### 2. Write paths

**Orders (`createOrder`)**

1. Inside the existing transaction, after the order and items are inserted, group the validated items by `r.p.sellerId` (already loaded in `rows`) and insert one `leads` row per seller (`kind = 'order'`). The lead and the order commit together or not at all.
2. **Remove the stock decrement** (`UPDATE products SET stock = stock - qty`). Stock validation at order time stays (a buyer still cannot request more than the listed stock), but stock is not reduced; the seller adjusts it from the dashboard, which is already instant. The product row locks stay only if still needed for validation consistency; drop them if nothing else needs them.
3. After commit, call a new `notifyOrderLeads(leads, buyer)` (best effort, never throws; see section 3). `createOrder` returns the same `Order` shape as today.

**Enquiries (`sendProductEnquiry`)**

1. Keep all validation, link blocking, the product lookup and the rate-limit hooks (`beforeSend`) exactly as they are.
2. Replace the 409 for a missing public email: save the lead first, then send the existing buyer-to-seller mail **only if** the product has a public email. If it has none, send the seller an alert to their account email instead (section 3). The buyer sees success in both cases.
3. Insert the lead row before sending mail. If the insert fails, the request fails with a generic error and no mail is sent (nothing is lost silently). If the mail fails after the insert, the lead remains and the buyer is not told of the failure.
4. The `SentEnquiry` returned to the buyer keeps its shape; when no mail went to a public address, `to` shows "the maker's Craftofy inbox" and `text` is the message as saved. Check `EnquiryDialog` handles this.

### 3. Notification emails

New file `src/lib/lead-notify.ts`, modelled on `booking-notify.ts`.

- **Recipient:** the seller's public email if set (`seller_profiles.public_email`), otherwise the seller's account email (`users.email`, Google-verified). Never an address the buyer supplied.
- **Order request email** (`notifyOrderLeads`): one mail per seller. Subject `New order request: <buyer name> (<n> item(s))`. Body: buyer name and email, each line (product, quantity, unit price, line total), the seller's subtotal, then "Nothing is collected on Craftofy. Agree price, payment and delivery with the buyer directly. Reply to this email to write to <buyer name>. Your stock has not been reduced; update it in My Products once you agree." plus a link to the Enquiries tab. Reply-To is the buyer.
- **Enquiry alert** (only when the seller has no public email): subject `New enquiry about <product> on Craftofy`, the buyer's message, buyer name and email, a link to the Enquiries tab, Reply-To the buyer.
- Existing enquiry mail to the public email is unchanged.
- All sending uses `mailConfigured()`; when mail is not configured nothing is sent and the lead is still in the inbox.
- One line in each mail is stripped of CR/LF (`oneLine`) to prevent header injection, as the existing mailers do.

### 4. Seller dashboard: Enquiries tab

- `SellerTabs` gains a third tab, **Enquiries**, linking to `/dashboard/posts?tab=enquiries`, with an unread count badge when above zero. `sellerTab()` in `src/lib/new-post-param.ts` accepts the new value; the type `'products' | 'workshops'` widens to include `'enquiries'`.
- The page `src/app/dashboard/posts/page.tsx` loads the seller's leads only when `tab === 'enquiries'` (and the unread count for the badge always), scoped by the signed-in seller id. Admins do not get the tab.
- New component `SellerLeads` (list). Each row: kind chip (Enquiry / Order request), product name, buyer name, relative date, a status chip, and an unread dot. Opening a row (a real `<button>` title, Escape and ✕ close, focus returns) shows the detail dialog: buyer name, buyer email with a "verified" note when `buyer_verified`, the message or order lines, and total for orders.
- Actions on the detail view: **Reply by email** (a `mailto:` link to the buyer; subject prefilled), a status select (New, Replied, Closed) using `admin-status-select`, and nothing else. Opening a lead sets `read_at` if null (one PATCH). No delete in v1.
- Empty state: one line, "No enquiries yet. When a buyer writes to you or sends an order request, it appears here." (no invented sample data).
- Pending states follow the site rules: buttons `disabled` with `aria-busy`, `PageLoader` for list refresh, `Toast` for outcomes, errors inline.
- Mobile: the same single column the other seller lists use, checked at 390px, about 700px and 1280px.

### 5. API

- `GET /api/leads` (seller): the signed-in seller's leads, newest first, paged; `?unread=1` returns just the count.
- `PATCH /api/leads/[id]` (seller): body `{ status?, read?: true }`. 404 (not 403) when the lead is not the caller's, so ids cannot be probed. Validation on the server (status in the allowed set) mirrored in the form.
- Both use `requireStaff` plus an explicit `sellerId = session user` filter; an admin calling them sees nothing for other sellers.

### 6. Privacy and retention

- Buyer name, email and message are personal data. They are visible only to the receiving seller and to admins through the database, are never included in public pages, JSON-LD, the sitemap, `llms.txt` or GA events, and are never logged in full.
- Update `src/app/privacy/page.tsx`: leads are stored so the maker can reply, kept for **12 months**, then deleted. Implement a small scheduled or on-read purge (`created_at < now() - interval '12 months'`), or record it as a follow-up if no scheduler exists. (Decision needed, see below.)
- Undelivered-mail rows hold the same buyer data as leads and follow the same retention decision (decision 3).
- Soft-deleted or deactivated sellers: their leads stay but the inbox is unreachable; the existing soft-delete and backup rules apply. A user being deleted must not fail because of `on delete restrict` on `leads.seller_id`; add the table to whatever the user-deletion path already cleans or archives.

### 7. Buyer-facing copy

Because nothing is purchased on the site, the cart says "Place order" today, which suggests a sale. Proposed (needs approval): button **Send order request**, fine print "Nothing is collected on Craftofy. The maker will contact you to agree payment and delivery." The `orders` table, its `DEMO_ORDER_CREATED` status and the buyer's own order history are unchanged.

### 8. Undelivered mail is flagged to admins

New table `mail_failures`:

| Column | Type | Notes |
|---|---|---|
| `id` | uuid primary key | |
| `created_at` | timestamptz not null, default now | |
| `kind` | text not null | check in (`'order_alert'`, `'enquiry_mail'`, `'enquiry_alert'`) |
| `lead_id` | text null | no foreign key |
| `to_email` | text not null | the intended recipient |
| `reply_to` | text null | the buyer |
| `subject` | text not null | |
| `body` | text not null | the full text that should have been sent (product photos on an enquiry are not stored) |
| `reason` | text not null | `Email is not configured.` or the provider's message (already free of secrets, see `mailer.ts`), cut to 500 characters |
| `resolved_at` / `resolved_by` | timestamptz / uuid null | set when an admin marks it handled |

When a mail is not sent, `recordMailFailure(...)` writes a row **before anything else** (a missing mail setup and a provider error both count), then makes one best-effort email to the team (`teamRecipients()`: the contact address and every admin) with the recipient, reason and full content. That alert is skipped when mail is not configured, never records a failure of its own, and is capped at 10 per hour so a provider outage cannot flood admins. The row is the guaranteed flag; the team email is a convenience.

Admin dashboard:
- New tab **Undelivered mail** (`/dashboard/mail-problems`, admins only) with a badge showing the number of open rows, also visible on the other admin pages.
- The list shows, newest first and open by default (`?show=resolved` for the rest): kind chip, **To** address, subject, reason, time, the full content in a readable block, **Mark resolved**, and **Send it yourself** (a `mailto:` link with To, Subject and Body prefilled).
- Empty state: **No undelivered mail.**
- `PATCH /api/mail-failures/[id]` with `{ resolved: true }` (admin only; idempotent; 404 for an unknown id).

## Error handling

- Order validation errors (stock, price, bad quantity) are unchanged and write nothing, including no lead rows.
- Lead insert failure rolls back the order (same transaction); the buyer sees the existing generic error.
- Mail failure or missing mail config: lead and order are kept; the buyer sees success; the failure is recorded for admins (section 8). Server logs carry only the failure id and lead id, not the buyer's data.
- Inbox: a failed list or status update shows an inline error and keeps the previous state.

## Testing

Undelivered-mail tests: a failed or unconfigured send records a row with the recipient, subject, reason and full body; the open list and badge count exclude resolved rows; resolving is idempotent; the team alert goes to the team with the recipient, reason and content, is skipped when mail is not configured, never records a failure of its own, and stops at 10 per hour; the admin page and route reject sellers and signed-out users.


- `tests/orders.test.ts`: change the "decrements stock" test to assert stock is **unchanged** after an order; keep the over-stock, quantity and duplicate-line tests; add: one lead per seller for a two-seller cart with each seller's own lines and total; a rolled-back order writes no lead; a retried order does not duplicate leads.
- New `tests/lead-notify.test.ts` (use `setMailSenderForTests`): order mail goes to the public email, falls back to the account email, has Reply-To the buyer, contains no other seller's lines, strips line breaks; nothing is sent when mail is not configured and no error is thrown.
- `tests/product-enquiry.test.ts`: replace "409s when the seller shares no email" with "saves the lead and alerts the account email when the seller shares no email"; add "a lead exists even when sending fails"; keep link-blocking and rate-limit tests untouched.
- `tests/product-enquiry-route.test.ts`: still passes with the rate limiters unchanged.
- New API tests: a seller lists only their own leads; PATCH on another seller's lead returns 404; invalid status returns 400; admin gets nothing from another seller's leads through these routes; opening sets `read_at` once.
- Component tests: `SellerTabs` shows the badge only when unread is above zero; the Enquiries tab is absent for admins; the detail dialog traps focus and closes on Escape; the empty state renders.
- Source-contract test that the new CSS uses only tokens and sizes from the type scale (pattern: `tests/class-page-type-scale.test.ts`).
- Existing `tests/no-dummy-data.test.ts` must still pass: no sample leads in seeds.
- `npm test` (Node 22) and `npx tsc --noEmit` pass.

## Rollout

1. Migration for `leads`. Backfill is not needed: existing enquiries were never stored and old demo orders are not turned into leads.
2. Ship order alerts and stock change together with the leads writes (step 1 and the write side of step 2 in one release), then the Enquiries tab. If the tab slips, the emails already cover orders and enquiries.
3. Tell existing sellers by email once, and add one line to the seller welcome page: "Buyer messages and order requests reach you by email and in your Enquiries tab."
4. Watch: leads written vs emails sent (a gap means mail trouble), and sellers with a lead and no read.

## Decisions

1. **Stock: approved.** An order request does not reduce stock. Stock validation at request time stays.
2. **Buyer copy: approved.** The cart button becomes "Send order request", with the fine print "Nothing is collected on Craftofy. The maker will contact you to agree payment and delivery." (replacing "No payment is collected.").
3. **Retention: open.** Default used by this spec: delete leads after 12 months. Still to decide whether to purge on a schedule or on read; if the app has no scheduler, ship without the purge and track it as a follow-up, and keep the privacy page wording matching what is actually done.
4. **No public email: approved.** Alert the seller's Google account email (`users.email`).
5. **Failed mail: approved 2026-11-26.** A failure is flagged to admins with the recipient and the actual content (section 8) instead of being swallowed silently.

## Out of scope for later

Seller analytics (views, contacts, lead counts), workshop bookings in the same inbox, an admin view of all leads, WhatsApp or SMS alerts, a daily digest instead of one mail per lead.
