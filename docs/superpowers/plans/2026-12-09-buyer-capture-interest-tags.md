# Buyer capture form and interest tags Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A double opt-in "get notified" form that stores consenting visitors as subscribers with craft interest tags, plus an admin list with CSV export and unsubscribe.

**Architecture:** One `subscribers` table (tags as `text[]` of category slugs). Confirmation reuses the site's shared emailed 6-digit code flow (`src/lib/email-code.ts`, same as `repeat-requests`), not a link. Unsubscribe is a signed link to a confirm page. Likes become tags only when the visitor ticks the box, and only the server reads likes.

**Tech Stack:** Next.js (newer version, see constraint), Drizzle + Postgres, nodemailer via `src/lib/mailer.ts`, Vitest with the test DB helpers in `tests/helpers/`.

**Spec:** `docs/superpowers/specs/2026-12-09-buyer-capture-interest-tags-design.md`

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing any route, page or caching code (AGENTS.md: this Next.js has breaking changes).
- Every command runs on Node 22 (shell default is 18). Local DB is :5434 from `.env.local`; never touch `.env.backend` (production).
- Migrations live in `drizzle/` (latest `0042`); generate with `npm run db:generate`, apply locally with `npm run db:migrate`.
- Work on a new branch `feat/buyer-capture` off `main`, never on `production`.
- Likes link to an email only when the visitor ticks an unticked-by-default checkbox. Browsing events (`product_events`, `workshop_events`) are never read.
- No discount or prize copy. No pre-ticked consent. No marketing consent bundled with any other form.
- Consent wording is a server-side constant stored on the row; the client never supplies it.
- Design rules for UI: use the `rang-rajasthan-design` skill (type scale, control sizes, light and dark).
- Commit messages are plain, with no Co-Authored-By line (user rule for this repo). Git account is `shellyy0819`.
- **Admin only for now (paid feature).** Every part except unsubscribe is limited to a signed-in, active admin: the form is not rendered for anyone else, and the subscribe, verify and resend APIs, the dashboard page and the export all refuse everyone else on the server (hiding the form is never the protection). One function, `subscribersEnabled`, is the single switch so a paid-plan check can replace it later. Sellers and customers keep their existing restrictions.
- Unsubscribe stays open to the holder of a valid signed link, with no login: a person must always be able to leave, even while the feature is admin only.

## Review Focus

- Signed out, a customer, a seller, a deactivated admin and a revoked session each call the subscribe, verify and resend APIs: all refused (401 or 403) with no row written and no mail sent, and the footer shows no form for them.
- A confirmed address submits the form again: the response has the same shape as for a new address, no second row appears, and the form cannot reveal who is subscribed.
- The same mailbox typed as `Maya@Example.com`, `maya+x@example.com` or (Gmail) `m.aya@gmail.com`: one subscriber, and code emails to one mailbox are capped like `repeat-requests`.
- An unsubscribed person subscribes again: needs a fresh code. Opening the unsubscribe link twice is harmless; a forged or altered token is refused; a mail scanner opening the link (GET) does not unsubscribe anyone.
- Likes box unticked while `rr_vid` has likes: zero likes-derived tags. No `rr_vid` cookie at all: no crash.
- A forged tag not in `categories`, a category later renamed or removed, and a CSV cell that starts with `=`, `+`, `-` or `@` (formula injection in the export).

---

### Task 0: Branch

- [ ] **Step 1:** `git switch -c feat/buyer-capture main` (untracked docs carry over). Run `node -v` and confirm v22; if not, `nvm use 22`.

### Task 1: Table, migration and shared constants

**Files:**
- Modify: `src/db/schema.ts` (add `subscribers` after `workshopRepeatRequests`)
- Create: `drizzle/0043_subscribers.sql` (generated), `src/lib/subscribers-shared.ts`
- Test: `tests/subscribers-shared.test.ts`

**Interfaces:**
- Produces, in `subscribers-shared.ts` (no server imports, used by client and server):
  - `CONSENT_TEXT: string`, `LIKES_TEXT: string` (wording shown next to the checkboxes; the consent line says what they will get (new makers and workshops by email), that mail only goes to confirmed addresses, and that they can leave any time)
  - `MAX_TAGS = 12`, `MAX_EMAIL = 254`, `MAX_PHONE_DIGITS`: reuse `optionalPhone` from `validate.ts` instead of a new limit
  - `type SubscriberStatus = 'pending' | 'confirmed' | 'unsubscribed'`
  - `type AdminSubscriber = { id: string; email: string; phone: string | null; city: string | null; tags: string[]; source: string; likesLinked: boolean; consentAt: Date; status: SubscriberStatus; confirmedAt: Date | null }`
  - `subscriberStatus(r: { confirmedAt: Date | null; unsubscribedAt: Date | null }): SubscriberStatus`
- Produces: Drizzle table `subscribers` with columns `id` uuid pk default random, `email` text not null, `phone` text, `cityId` integer references `cities` on delete set null, `tags` text[] not null default `{}`, `source` text not null default `''`, `consentText` text not null, `consentAt` timestamptz not null, `likesLinked` boolean not null default false, `codeHash` text, `codeSentAt`, `codeSends` int default 0, `codeTries` int default 0 (same meaning as in `workshopRepeatRequests`), `confirmedAt`, `unsubscribedAt`, `createdAt` timestamptz default now. Unique index on `lower(email)`. Index on `(confirmedAt)`.

- [ ] **Step 1: Write failing test** `subscriberStatus` returns `'pending'` for `{confirmedAt:null, unsubscribedAt:null}`, `'confirmed'` for a date and null, `'unsubscribed'` when `unsubscribedAt` is set whatever `confirmedAt` is.
- [ ] **Step 2:** Run `npx vitest run tests/subscribers-shared.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Create `subscribers-shared.ts` with the exports above. Add the table to `schema.ts`, run `npm run db:generate`, check the generated SQL is only the new table, then `npm run db:migrate` locally.
- [ ] **Step 4:** Run the test again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: subscribers table and shared constants`.

### Task 2: Interest tags

**Files:**
- Create: `src/lib/subscriber-tags.ts`
- Test: `tests/subscriber-tags.test.ts` (uses `resetTestDb`, seeds a seller, products in two categories, and likes)

**Interfaces:**
- Consumes: `categories` (slug, name), `products` (category name, id), `productLikes` (actor), `getProductBySlug` and `productSlug` from `src/lib/catalog.ts`.
- Produces:
  - `listTagChoices(): Promise<{ slug: string; name: string }[]>` ordered by name
  - `validatePicked(raw: unknown): Promise<string[]>` throws `bad('...')` (400) for a non-array, more than `MAX_TAGS`, or any slug not in `categories`; returns deduped slugs
  - `sourceTag(path: string): Promise<string | null>` for `/categories/<slug>` returns that slug if the category exists; for `/products/<slug>` returns the category slug of that product; anything else, null
  - `likedTags(actors: string[]): Promise<string[]>` category slugs of all products liked by any of the actors
  - `mergeTags(...lists: string[][]): string[]` deduped, sorted, capped at 20

- [ ] **Step 1: Write failing tests.**
  - `validatePicked(['blue-pottery'])` returns it; `validatePicked(['nope'])` rejects with status 400; 13 slugs rejects; `'x'` (not an array) rejects.
  - `sourceTag('/categories/blue-pottery')` equals `'blue-pottery'`; `sourceTag('/products/<real product slug>')` equals that product's category slug; `sourceTag('/about')` and `sourceTag('/products/garbage')` equal null.
  - `likedTags(['v:<uuid>'])` returns exactly the categories of that visitor's liked products; `likedTags([])` returns `[]`; another visitor's likes are not included.
  - `mergeTags(['b','a'],['a','c'])` equals `['a','b','c']`.
- [ ] **Step 2:** Run `npx vitest run tests/subscriber-tags.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the five functions. One query per function; `likedTags` joins likes to products to categories in a single query.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat: subscriber interest tags`.

### Task 3: Subscribers library (request, confirm, resend, unsubscribe, purge)

**Files:**
- Create: `src/lib/subscribers.ts`
- Test: `tests/subscribers.test.ts` (mirror the structure of `tests/repeat-requests.test.ts`: `setMailSenderForTests`, `lastCode()`, `resetTestDb`)

**Interfaces:**
- Consumes: `email-code.ts` (`newCode`, `hashCode`, `codeMatches`, `CODE_TTL_MS`, `MAX_CODE_TRIES`, `MAX_CODE_SENDS`, `RESEND_AFTER_MS`, `UNVERIFIED_KEEP_MS`), `canonicalAddress` and the per-mailbox code cap pattern from `src/lib/repeat-requests.ts`, `mailer.ts`, `otpSender` from `settings.ts`, `subscriber-tags.ts`, `CONSENT_TEXT` and `LIKES_TEXT`.
- Produces:
  - `requestSubscription(raw: unknown, ctx: { visitorId?: string }): Promise<{ id: string }>`. Body fields: `email`, `phone?`, `cityId?`, `tags` (array), `consent: true` (required, else 400), `likes?: boolean`, `source?: string` (a path, trimmed to 200 chars, must start with `/`), `companyWebsite?` (honeypot: if non-empty, return a random uuid and do nothing). Stores `CONSENT_TEXT` server-side. Tags stored = `mergeTags(validatePicked(tags), sourceTag(source), likes ? likedTags([v:visitorId]) : [])`; `likesLinked` is `likes === true`. New address: row inserted, code mailed. Pending address: row's tags and code refreshed, code mailed (within the cap). Confirmed address: no change to the row, mail "You are already on the list" containing the unsubscribe link, return a random uuid. Unsubscribed address: treated as new (reset `unsubscribedAt` only after the code is confirmed). The returned shape is always `{ id }`.
  - `confirmSubscription(id: string, code: string): Promise<{ ok: true }>` throws 400 "That code is not right" style errors the same way `verifyRepeatRequestCode` does, including for unknown ids, expired codes and tries over the limit. On success sets `confirmedAt = now`, clears `unsubscribedAt` and `codeHash`.
  - `resendSubscriptionCode(id: string): Promise<void>` same limits as `resendRepeatRequestCode`.
  - `unsubscribeToken(id: string): string` HMAC-SHA256 of `unsub:${id}` with `NEXTAUTH_SECRET`; `unsubscribeUrl(id: string): string` is `${siteUrl()}/unsubscribe?id=${id}&t=${token}`.
  - `unsubscribe(id: string, token: string): Promise<boolean>`: constant-time token check; false on mismatch or unknown id; true (idempotent) otherwise, sets `unsubscribedAt` when null.
  - `purgeStaleSubscribers(now?: Date): Promise<number>` deletes rows never confirmed and older than `UNVERIFIED_KEEP_MS`. Call it from the same place `purgeOldRepeatRequests` is called.
  - `listSubscribersAdmin(): Promise<AdminSubscriber[]>` newest first, with city name.
  - `subscribersCsv(rows: AdminSubscriber[]): string` columns: email, phone, city, tags (joined with `;`), source, status, confirmed at, consent at. Any cell that starts with `=`, `+`, `-` or `@` gets a leading `'`; cells with comma, quote or newline are quoted with doubled quotes.

- [ ] **Step 1: Write failing tests**, each with the exact assertion:
  - Subscribing a new address sends one mail whose subject is `Your Craftofy verification code`, creates one row with `confirmedAt` null, `consentText` equal to `CONSENT_TEXT`, and `likesLinked` false; `confirmSubscription(id, lastCode())` then sets `confirmedAt`.
  - `consent: false` or missing rejects with status 400 and sends no mail.
  - With likes in `product_likes` for `v:<visitorId>`: `likes: false` gives no likes-derived tags; `likes: true` adds those categories and `likesLinked` is true; with no `visitorId` and `likes: true` it still succeeds with only picked and source tags.
  - Confirmed address submitting again: result has the shape `{ id: string }`, the table still has one row, the row's `confirmedAt` is unchanged, and the mail sent is the "already on the list" one; `confirmSubscription` on the returned id rejects.
  - `Maya@Example.com`, `maya+x@example.com` after `maya@example.com`: one row. Fourth code email to one canonical mailbox in a day rejects with 429 (same cap number as repeat-requests).
  - Wrong code six times rejects and locks; expired code (move `codeSentAt` back past `CODE_TTL_MS`) rejects.
  - `unsubscribe(id, unsubscribeToken(id))` returns true twice and the status is `unsubscribed`; a token for another id returns false; tampered token returns false. After unsubscribe, a new `requestSubscription` plus `confirmSubscription` makes the status `confirmed` again.
  - `purgeStaleSubscribers` removes a pending row older than a day and keeps a confirmed one and a fresh pending one.
  - `subscribersCsv` for a row with email `=cmd@x.com` and a tag containing a comma: the first cell begins with `'=` and the tags cell is quoted.
  - Honeypot: `companyWebsite: 'x'` returns `{ id }`, inserts no row, sends no mail.
- [ ] **Step 2:** Run `npx vitest run tests/subscribers.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `src/lib/subscribers.ts`, reusing the repeat-requests code-send and cap logic rather than copying it: if the shared parts (canonicalAddress, per-mailbox cap) are not exported, export them from where they live instead of duplicating.
- [ ] **Step 4:** Run the tests. Expected: PASS. Also run `npx vitest run tests/repeat-requests.test.ts` to confirm nothing there broke.
- [ ] **Step 5:** Commit `feat: subscribers library`.

### Task 4: Admin-only access, API routes and unsubscribe page

**Files:**
- Create: `src/lib/subscribers-access.ts`
- Modify: `src/lib/engagement-limits.ts` (add `subscribeLimiter = createLimiter(5, 3_600_000)` per network address, `subscribeAnonLimiter = createLimiter(100, 3_600_000)` site-wide, `subscribeVerifyLimiter = createLimiter(30, 3_600_000)`; add all three to `resetLimitersForTests`)
- Create: `src/app/api/subscribers/route.ts` (POST), `src/app/api/subscribers/verify/route.ts` (POST `{ id, code }`), `src/app/api/subscribers/resend/route.ts` (POST `{ id }`), `src/app/api/subscribers/unsubscribe/route.ts` (POST `{ id, token }`), `src/app/unsubscribe/page.tsx`, `src/components/UnsubscribeButton.tsx`
- Test: `tests/subscribers-api.test.ts` (mirror `tests/repeat-requests-api.test.ts`)

**Interfaces:**
- Consumes: Task 3 functions, `handle`, `json`, `readJson`, `clientIp`, `readCookie`, `VISITOR_COOKIE`, `isVisitorId`, `auth()`, `adminGate` from `src/lib/admin-gate.ts`, `requireAdmin` from `src/lib/authz.ts` (the pattern in `src/app/api/admin/settings/email/test/route.ts`).
- Produces, in `subscribers-access.ts`: `subscribersEnabled(session: AppSession): boolean` (true only when `adminGate(session) === 'ok'`) and `requireSubscribersAccess(session: AppSession): SessionUser` (calls `requireAdmin`, so it throws the same 401 or 403 as other admin routes). Every subscribe, verify and resend route calls `requireSubscribersAccess(await auth())` first, before any limiter or library call. The unsubscribe route and page do not (they are authorised by the signed token). The signed-in admin's email is no longer used as a likes actor: the visitor typed in the form is not the admin, so `requestSubscription` gets only `visitorId`; remove `signedInEmail` from its context in Task 3.
- Produces: `POST /api/subscribers` returns 201 `{ id }` with `cache-control: no-store`; verify returns `{ ok: true }`; unsubscribe returns `{ ok: true }` or 400. The page `/unsubscribe?id=&t=` is `noindex`, makes no change on GET, shows a button, and the button POSTs; it shows "You are unsubscribed" on success.

- [ ] **Step 1: Write failing tests:** for each of signed out, customer, seller, admin with `active: false`, and a revoked session: POST `/api/subscribers`, `/verify` and `/resend` return 401 or 403, no row is written and no mail is sent; `subscribersEnabled` is true for an active admin only. As an admin: POST with a valid body returns 201 and `{ id }`; sixth POST from one `x-forwarded-for` within an hour returns 429; the `rr_vid` cookie is read for likes (set it and tick `likes`, then check the stored tags); verify with the mailed code returns `{ ok: true }`; unsubscribe with a wrong token returns 400 and leaves the status; unsubscribe with a valid token works with no session at all; a `GET` of the `/unsubscribe` page renders without changing the row.
- [ ] **Step 2:** Run `npx vitest run tests/subscribers-api.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement routes following `src/app/api/products/[id]/enquiry/route.ts` (limiter first, then the library) and add `export const dynamic = 'force-dynamic'`. Add `purgeStaleSubscribers` to the existing purge call site.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat: subscribers API and unsubscribe page`.

### Task 5: The form

**Files:**
- Create: `src/components/SubscribeForm.tsx`, `src/components/SubscribeForm.css`
- Modify: `src/components/Footer.tsx` (render the form only when `subscribersEnabled(await auth())` is true, wrapped in try/catch so a broken session just means no form; pass `tagChoices` from `listTagChoices()` and the `cities` it already loads; load tags inside the existing try/catch so the footer never takes a page down)
- Test: `tests/subscribe-form.test.tsx` (mirror `tests/like-button.test.tsx`)

**Interfaces:**
- Consumes: `POST /api/subscribers`, `/verify`, `/resend`; `CONSENT_TEXT`, `LIKES_TEXT`; `usePathname()` for `source`.
- Produces: `SubscribeForm({ tags: { slug: string; name: string }[]; cities: { id: number; name: string }[] })` as a client component. Two steps: details, then a 6-digit code box with a resend button. Fields: email, craft chips (toggle buttons with `aria-pressed`), city select with an empty first option, optional phone, likes checkbox (unchecked), consent checkbox (unchecked, required), a visually hidden `companyWebsite` honeypot. After the first step it shows "If we can add you, we have emailed a code to <email>" whatever the server found.

- [ ] **Step 1: Write failing tests:** `Footer` renders the form for an active admin session and not for signed-out, customer, seller or inactive-admin sessions (mock `@/auth`); the submit button is disabled until the consent checkbox is ticked; the likes checkbox starts unchecked; clicking a chip toggles `aria-pressed`; submitting posts `{ email, tags: [picked slugs], consent: true, likes: false, source: '/' }` (assert the fetch body); a 429 shows the server's message; after success the code step appears and entering a code posts to `/api/subscribers/verify` with the returned id and then shows a thank-you line.
- [ ] **Step 2:** Run `npx vitest run tests/subscribe-form.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement the component and styles per the design skill; put it in the footer above the link columns. Run `npm run dev` on a different port than :3000 (the user's dev server owns :3000), sign in as an admin, and check the form on a product page and a category page in light and dark, mobile width and desktop; confirm it is absent when signed out.
- [ ] **Step 4:** Run `npx vitest run tests/subscribe-form.test.tsx` and any existing footer tests (`grep -l Footer tests/*`). Expected: PASS.
- [ ] **Step 5:** Commit `feat: subscribe form in the footer`.

### Task 6: Admin tab, page and CSV export

**Files:**
- Modify: `src/components/AdminTabs.tsx` (add `{ href: '/dashboard/subscribers', label: 'Subscribers' }` before Settings)
- Create: `src/app/dashboard/subscribers/page.tsx` (calls `requireAdminPage()` itself), `src/components/SubscribersAdmin.tsx`, `src/app/api/admin/subscribers/export/route.ts` (GET, admin only, `text/csv`, `content-disposition: attachment; filename="subscribers.csv"`, `cache-control: no-store`; exports only confirmed rows)
- Test: `tests/subscribers-admin.test.tsx`, `tests/subscribers-export.test.ts`

**Interfaces:**
- Consumes: `listSubscribersAdmin`, `subscribersCsv`, `requireAdminPage`, the admin gate used by other `/api/admin/*` routes (read one for the pattern), `AdminTableControls` if the other admin lists use it for filter and sort.
- Produces: page lists email, city, tags, source, consent time, status; filter by status and by tag.

- [ ] **Step 1: Write failing tests:** export as a signed-out user, a seller and a buyer each returns 401 or 403 or 404 exactly as `tests/admin-api.test.ts` expects for other admin routes; as admin it returns CSV with only confirmed rows (a pending and an unsubscribed row are absent) and the header line; the admin component renders a row's tags and status and filters by status.
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement. Page calls `requireAdminPage()` itself, as every dashboard page does.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat: subscribers dashboard and export`.

### Task 7: Privacy text and final check

**Files:**
- Modify: `src/app/privacy/page.tsx` (new section in the same `[bracket]` draft style, placed with the other "what we collect" sections: the data stored, the purpose (emails about new makers and workshops), the likes link and that it only happens with the box ticked, how long it is kept ([RETENTION PERIOD] for counsel), unsubscribe and deletion by emailing the contact address), `docs/superpowers/specs/2026-12-09-buyer-capture-interest-tags-design.md` (record the two builder calls below)
- Test: existing privacy page test if any (`grep -l privacy tests/*`)

- [ ] **Step 1:** Update the privacy page and its test to expect the new heading.
- [ ] **Step 2:** In the spec, change "confirm link" to the shared emailed code, and note the form is in the footer only (it appears on every page, product and maker pages included; the stored `source` path says where it was used).
- [ ] **Step 3:** Run `npm test` and `npx tsc --noEmit` and `npm run lint` if defined. Expected: all pass. Report any failure with its output; do not claim done otherwise.
- [ ] **Step 4:** Commit `docs: privacy text for subscribers`. Do not push or open a PR until the user asks.

## Notes for the executor

- Playwright in this repo is for the layout screenshots (`playwright.layout.config.ts`), so the spec's Playwright flow is covered instead by `tests/subscribers-api.test.ts` and the form test.
- Nothing in this plan sends marketing mail. The only mails are the code and the "already on the list" notice.
