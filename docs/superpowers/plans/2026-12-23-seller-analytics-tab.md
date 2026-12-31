# Seller Analysis Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Analysis tab to the seller dashboard that an admin switches on per seller (off by default), showing visitors, contact clicks, contact rate and likes with period-over-period change.

**Architecture:** A boolean `analytics_enabled` on `seller_profiles` gates access. One server module (`seller-analytics.ts`) computes the whole report for one seller id from `product_events`, `workshop_events`, `product_likes`, `product_dwell`; a pure module (`analytics-coverage.ts`) decides which periods are offered. A server-rendered page `/dashboard/analysis` shows it (period in `?period=`), with small client islands for the period select and the trend chart. Admins switch it on from the Users page and may open any seller's view read-only.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before writing page code: AGENTS.md says this version differs from older Next), React 19, drizzle-orm + Postgres, vitest + PGlite for unit and integration tests, Playwright for e2e. Plain CSS in a feature stylesheet, no chart library.

**Spec:** `docs/superpowers/specs/2026-12-23-seller-analytics-tab-design.md`

## Global Constraints

- Base branch `production`; work on `feat/seller-analytics` in the worktree `/Users/shellyagarwal/Downloads/rcm-seller-analytics`. Node 22 for every command (`nvm use 22`; the shell default is 18).
- No purchase, order or revenue figures anywhere.
- All visitor figures are visitor-days (distinct `actor|day`); likes and time on page are products only.
- Periods: week 7, month 30, quarter 90, year 365 days; windows are the last N UTC days, today included (same as `seller-engagement.ts`).
- A period is offered only if `ageDays >= P`; the change against the previous period is shown only if `ageDays >= 2P`.
- Seller id always comes from the session. `?seller=` is honoured for admins only.
- Design: tokens and type scale from the rang-rajasthan-design skill (sizes only 9, 10, 11, 12, 13, 14, 18, 22px and the title clamps; radius 3/6/30px; no new hex; light and dark from tokens; DM Sans only). Check 390, 700 and 1280px.
- Migration is `drizzle/0049_seller_analytics.sql`, generated with `npm run db:generate`; migrate locally only (`.env.local`, port 5434). Never touch the production database (`.env.backend`).
- The user's dev server on :3000 is theirs: e2e uses port 3100.
- Commit messages plain, conventional prefix, **no Co-Authored-By line** (the user's standing rule).
- Do not push or open a PR until asked.

## Review Focus

1. Flag on but every listing is a draft or archived: tab hidden, `/dashboard/analysis` is a 404 (Task 5).
2. Seller with a listing and the flag but zero events: zeros and a quiet state, not an error or a NaN contact rate (Task 4).
3. Boundary days: weekly offered at age 7 but not 6; change shown at 14 but not 13 (Task 1).
4. Admin opens `?seller=` with a missing, malformed or non-seller id: 404, never another seller's data and never a crash (Task 5).
5. A seller passes `?seller=<other id>`: ignored, they still get their own numbers (Task 5).
6. Workshop-only seller: best item is a workshop, likes and time on page show "—", not 0 (Tasks 4 and 6).
7. Listing is a year old but tracking began three months ago: yearly and quarterly honour the tracking start (Task 1).
8. Deactivated or deleted seller with the flag on: no access (Task 2).

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/analytics-coverage.ts` (new) | Pure: periods, age, which periods are offered, when change shows, unlock dates |
| `src/db/schema.ts`, `drizzle/0049_*.sql` (modify, new) | `sellerProfiles.analyticsEnabled` |
| `src/lib/seller-analytics-access.ts` (new) | `analyticsAccessFor(userId)`: flag + live listing + active account |
| `src/lib/users.ts`, `src/lib/types.ts` (modify) | `AdminUser.analyticsAccess`; `updateUser` accepts `analyticsAccess` |
| `src/components/UsersAdmin.tsx` (modify) | Switch and "View analytics" link on seller rows |
| `src/lib/seller-analytics.ts` (new) | `sellerAnalytics()`: the report for one seller |
| `src/app/dashboard/analysis/page.tsx` (new) | Gate, resolve seller (session or admin `?seller=`), render |
| `src/components/SellerTabs.tsx`, `src/app/dashboard/posts/page.tsx` (modify) | Analysis link when allowed |
| `src/components/SellerAnalytics.tsx`, `AnalyticsTrend.tsx`, `AnalyticsPeriodSelect.tsx`, `SellerAnalytics.css` (new) | The view |
| `playwright.e2e.config.ts`, `tests-e2e/**` (new) | Browser tests against a real server and local DB |

## Test case catalogue

Written one by one inside the tasks. IDs: **U** unit (pure), **I** integration (PGlite DB, API and page gates), **C** component (render and source contract), **E** end-to-end (browser).

U1-U9 Task 1 · I1-I5 Task 2 · I6-I10 and C1-C3 Task 3 · I11-I26 Task 4 · I27-I33 and C4-C5 Task 5 · C6-C14 Task 6 · E1-E8 Task 7.

---

### Task 1: Period coverage rules (pure)

**Files:**
- Create: `src/lib/analytics-coverage.ts`
- Test: `tests/analytics-coverage.test.ts`

**Interfaces:**
- Produces:
  - `type PeriodKey = 'week' | 'month' | 'quarter' | 'year'`
  - `const PERIODS: readonly { key: PeriodKey; days: number; label: string }[]` (labels "Weekly", "Monthly", "Quarterly", "Yearly")
  - `type PeriodStatus = { key: PeriodKey; days: number; label: string; offered: boolean; showChange: boolean; unlocksOn?: string; changeFrom?: string }` (ISO dates `YYYY-MM-DD`)
  - `ageDays(coverageStart: string | null, today: string): number` (0 when `coverageStart` is null)
  - `coverageStartOf(firstListed: string | null, trackingStart: string | null): string | null` (the later date; null if either is null)
  - `periodStatuses(coverageStart: string | null, today: string): PeriodStatus[]`
  - `periodFrom(v: unknown, statuses: PeriodStatus[]): PeriodKey | null` (a valid offered key, else the first offered, else null; arrays take the first element)

- [ ] **Step 1: Write the failing tests** (all with `today = '2026-12-23'`):
  - U1 `ageDays counts whole UTC days between two dates`: start `2026-12-16` gives 7; same day gives 0; null gives 0.
  - U2 `weekly is offered at age 7 and not at age 6`: start `2026-12-16` offers week; `2026-12-17` does not and has `unlocksOn: '2026-12-24'`.
  - U3 `change shows at 2P and not before`: start `2026-12-09` (age 14) has week `showChange: true`; `2026-12-10` (age 13) has `offered: true, showChange: false, changeFrom: '2026-12-24'`.
  - U4 `each period uses its own length`: start 2026-11-23 (age 30) offers week and month, not quarter; quarter `unlocksOn` is `2027-02-21`.
  - U5 `yearly needs 365 days`: age 365 offers all four; age 364 does not offer year.
  - U6 `coverage starts at the later of first listing and tracking start`: `coverageStartOf('2025-01-01', '2026-09-24')` is `'2026-09-24'`; reversed args give `'2026-09-24'` as well; either null gives null.
  - U7 `no coverage offers nothing`: `periodStatuses(null, today)` has every `offered: false` and no `unlocksOn`.
  - U8 `periodFrom takes only an offered key`: with week and month offered, `'month'` gives month, `'year'` gives week, `'x'` gives week, `['month']` gives month.
  - U9 `periodFrom is null when nothing is offered`.
- [ ] **Step 2: Run** `npx vitest run tests/analytics-coverage.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the module above. Dates are compared as UTC midnights; `unlocksOn = coverageStart + P days`, `changeFrom = coverageStart + 2P days`.
- [ ] **Step 4: Run** the same command. Expected: PASS (9 tests).
- [ ] **Step 5: Commit** `feat: seller analytics period coverage rules`.

---

### Task 2: The flag and the access check

**Files:**
- Modify: `src/db/schema.ts` (the `sellerProfiles` table, add `analyticsEnabled: boolean('analytics_enabled').notNull().default(false)`)
- Create: `drizzle/0049_*.sql` and meta (generated), `src/lib/seller-analytics-access.ts`
- Test: `tests/seller-analytics-access.test.ts`

**Interfaces:**
- Consumes: `makeSeller`, `resetTestDb` from `tests/helpers/testdb`; `createProduct`, `createWorkshop` from `@/lib/admin`.
- Produces: `analyticsAccessFor(userId: string): Promise<{ enabled: boolean; hasListing: boolean; allowed: boolean }>`. `allowed` is true only when the account is active and not deleted, has a seller profile with `analyticsEnabled`, and has at least one APPROVED or ARCHIVED product or workshop (not DRAFT-only). Also `setAnalyticsEnabled(userId: string, on: boolean): Promise<void>`.

- [ ] **Step 1: Generate the migration.** Edit the schema, run `npm run db:generate`; check the SQL is only `ALTER TABLE "seller_profiles" ADD COLUMN "analytics_enabled" boolean DEFAULT false NOT NULL`. Apply to the local DB with `npm run db:migrate` (`.env.local`).
- [ ] **Step 2: Write the failing tests.**
  - I1 `a new seller has no analytics access`: `makeSeller` then `analyticsAccessFor` gives `{ enabled: false, ..., allowed: false }`.
  - I2 `flag on and a live product allows access`: enable, create an APPROVED product, `allowed` is true.
  - I3 `flag on with only a draft product does not allow access` (`hasListing: false`).
  - I4 `a workshop alone is enough` (a hosted APPROVED workshop, no products).
  - I5 `a deactivated seller with the flag on is not allowed`; and an unknown user id gives all false.
- [ ] **Step 3: Run** `npx vitest run tests/seller-analytics-access.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** both functions in `seller-analytics-access.ts` with one query joining `users`, `seller_profiles` and existence subqueries on `products.seller_id` and `workshops.host_id` (same shape as the `listed` column in `seller-engagement.ts`, but counting ARCHIVED too).
- [ ] **Step 5: Run** the test file and `npx vitest run tests/users.test.ts`. Expected: PASS (the migration must not break existing tests).
- [ ] **Step 6: Commit** `feat: analytics_enabled flag on seller profiles with an access check`.

---

### Task 3: Admin switch (API and Users page)

**Files:**
- Modify: `src/lib/users.ts` (`cols` and `toAdminUser` gain `analyticsAccess`; `updateUser` accepts it), `src/lib/types.ts` (`AdminUser.analyticsAccess: boolean`), `src/components/UsersAdmin.tsx`
- Test: `tests/users-api.test.ts` (add a `describe('analytics access')`), `tests/users-admin.test.tsx` (add cases)

**Interfaces:**
- Consumes: `setAnalyticsEnabled` from Task 2.
- Produces: `PATCH /api/admin/users/[id]` body `{ analyticsAccess: boolean }`; `listUsers()` rows carry `analyticsAccess`.

- [ ] **Step 1: Write the failing tests.**
  - I6 `PATCH analyticsAccess:true turns the flag on for a seller and returns it` (admin session; response `analyticsAccess` true; `analyticsAccessFor(...).enabled` true).
  - I7 `PATCH analyticsAccess:false turns it off again`.
  - I8 `a seller cannot PATCH it, not even their own` (403, flag unchanged).
  - I9 `analyticsAccess must be true or false` (400 for `"yes"`, `1`, `null`); and `422/400 for a user without the seller role` (a customer or admin-only account: 400 "Only sellers can have analytics access.").
  - I10 `listUsers shows analyticsAccess false by default and does not change it when other fields are patched`.
  - C1 `UsersAdmin shows an Analytics switch on seller rows only`: render with a seller and an admin-only user; the seller row has `role="switch"` labelled `Analytics for <email>`, the admin row has none.
  - C2 `the switch reflects analyticsAccess and a View analytics link points to /dashboard/analysis?seller=<id>`.
  - C3 `toggling the switch sends PATCH {analyticsAccess}` (mock `fetch`; the switch is disabled while the request runs and rolls back with an error message when the response is not ok).
- [ ] **Step 2: Run** the two files. Expected: FAIL.
- [ ] **Step 3: Implement.** `updateUser`: `pick` adds `analyticsAccess`; validate boolean; require the target to hold the seller role (look at `userRoles`), then `setAnalyticsEnabled`. Switch markup uses existing admin control classes; no new colours.
- [ ] **Step 4: Run** `npx vitest run tests/users-api.test.ts tests/users-admin.test.tsx tests/users.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: admin switch for seller analytics access`.

---

### Task 4: The report (queries)

**Files:**
- Create: `src/lib/seller-analytics.ts`
- Test: `tests/seller-analytics.test.ts`

**Interfaces:**
- Consumes: `periodStatuses`, `periodFrom`, `coverageStartOf`, `PeriodKey` (Task 1); `ContactMethod`, `CONTACT_METHODS` from `seller-engagement.ts`.
- Produces:

```ts
export type Totals = { visitors: number; contacts: number; likes: number; contactRate: number };
export type ListingStat = { id: string; kind: 'product' | 'workshop'; name: string; visitors: number; visitorsPrev: number | null; contacts: number; likes: number | null; avgSeconds: number | null };
export type SellerAnalytics = {
  sellerId: string; today: string; coverageStart: string | null; ageDays: number;
  periods: PeriodStatus[]; period: PeriodKey | null;
  current: Totals | null; previous: Totals | null;           // previous only when showChange
  series: { day: string; visitors: number; contacts: number; likes: number }[]; // the last 2 x period days when change shows, else the last period days
  channels: { method: ContactMethod; clicks: number }[];
  best: (ListingStat & { windowDays: 7 }) | null;           // last 7 days, products first
  listings: ListingStat[];                                   // current period, most contacts then most visitors first
};
export function sellerAnalytics(o: { sellerId: string; period?: unknown; now?: Date }): Promise<SellerAnalytics>
```

- [ ] **Step 1: Write the failing tests** using `recordEvent`, `recordWorkshopEvent`, `likeProduct`, `recordDwell`, with `now = 2026-12-23T12:00Z`. A helper seeds a seller whose first listing and first event are far enough back unless the test says otherwise. For each test below the assertion is on the named field.
  - I11 `visitors are distinct visitor-days across all the seller's listings` (one actor viewing two products on one day counts 1; same actor next day counts 2).
  - I12 `contacts count any contact_* type once per visitor-day, not the bare 'contact' (opened options)`.
  - I13 `contactRate is contacts divided by visitors, and 0 when there are no visitors` (no NaN).
  - I14 `likes count product_likes created in the window, products only`.
  - I15 `current covers the last N UTC days including today; an event N days ago is excluded` (week boundary both sides).
  - I16 `previous is the N days before current, and only present when showChange` (age 14 vs 13).
  - I17 `no events but an old listing gives zero totals and a series of zeros`, not an error.
  - I18 `coverage start is the later of first listing and tracking start` (listing 2025-01-01, earliest event 2026-09-24, so yearly is not offered).
  - I19 `period falls back to the first offered; null when none offered` (`period: 'year'` asked but only week offered gives week).
  - I20 `series has one entry per day with zeros filled in, oldest first`, length N (or 2N with change).
  - I21 `channels count per contact method, descending, zero methods omitted`.
  - I22 `best is the product with most contact clicks in the last 7 days, then most visitors`; a tie goes to the more visited.
  - I23 `best falls back to the best workshop when the seller has no products`; and is null with no activity at all in the last 7 days.
  - I24 `listings list every non-draft listing with zeros and are ordered by contacts then visitors`; products carry `likes` and `avgSeconds`, workshops carry `null` for both.
  - I25 `visitorsPrev per listing is null when showChange is false`, a number otherwise.
  - I26 `another seller's events never leak in` (two sellers, assert each total only reflects their own).
- [ ] **Step 2: Run** `npx vitest run tests/seller-analytics.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `sellerAnalytics`. Reuse the visitor-day union idea from `seller-engagement.ts`, scoped to one seller; one query per block (totals, series, channels, listings, best); `today` is `now` as a UTC date; `tracking start` is `min(day)` over both event tables; first listing is `min(created_at)` of the seller's non-draft products and workshops.
- [ ] **Step 4: Run** the test file. Expected: PASS (16 tests).
- [ ] **Step 5: Commit** `feat: per-seller analytics report`.

---

### Task 5: Page, gate and tab link

**Files:**
- Create: `src/app/dashboard/analysis/page.tsx`
- Modify: `src/components/SellerTabs.tsx` (props `current: 'products' | 'workshops' | 'analysis'`, `analysis?: boolean`), `src/app/dashboard/posts/page.tsx` (pass `analysis={allowed}`), `src/lib/new-post-param.ts` only if `sellerTab` needs no change (it does not)
- Test: `tests/seller-analytics-page.test.tsx`, `tests/seller-tabs.test.tsx` (extend)

**Interfaces:**
- Consumes: `analyticsAccessFor` (Task 2), `sellerAnalytics` (Task 4), `requireStaffPage`, `getProfileByEmail`.
- Produces: `resolveAnalyticsTarget(user: StaffUser, sellerParam: unknown): Promise<{ sellerId: string; preview: boolean } | null>` in `src/lib/seller-analytics-access.ts`: seller gets their own id when allowed, else null; admin gets the `?seller=` id (must be a valid UUID of an existing, non-deleted seller) with `preview: true`, else null. Page calls `notFound()` on null.

- [ ] **Step 1: Write the failing tests** (mock `@/auth` like `users-api.test.ts`; call `resolveAnalyticsTarget` directly and render the page function for the gate cases).
  - I27 `seller with access gets their own target, preview false`.
  - I28 `seller without the flag gets null` and `seller with the flag but only drafts gets null`.
  - I29 `a seller's ?seller=<other id> is ignored`: still their own id.
  - I30 `admin with ?seller=<seller id> gets that seller, preview true, even with the flag off`.
  - I31 `admin with no, malformed, unknown or non-seller ?seller= gets null`.
  - I32 `signed-out and customer sessions never reach the report` (page redirects as `requireStaffPage` does; no query runs).
  - I33 `the posts page tells SellerTabs whether to show Analysis` (allowed seller yes, flag off no, admin no).
  - C4 `SellerTabs shows Analysis only when analysis is true, marked current on the analysis page`, link `/dashboard/analysis`, and My Products and My Workshops unchanged when it is false (the existing test stays green).
  - C5 `the analysis page is dynamic and sets noindex like the other dashboard pages` (follow whatever the posts page does; assert the same export).
- [ ] **Step 2: Run** the two files. Expected: FAIL.
- [ ] **Step 3: Implement.** The page: `requireStaffPage()`, `resolveAnalyticsTarget`, `notFound()` on null, `sellerAnalytics({ sellerId, period: sp.period })`, render `<SellerAnalytics data preview />` (Task 6) under breadcrumbs `Home > My analysis` (seller) or `Home > Dashboard > Users > Analytics` (admin).
- [ ] **Step 4: Run** `npx vitest run tests/seller-analytics-page.test.tsx tests/seller-tabs.test.tsx tests/admin-page.test.ts tests/breadcrumbs.test.tsx`. Expected: PASS (`breadcrumbs.test.tsx` requires breadcrumbs on the new page).
- [ ] **Step 5: Commit** `feat: Analysis tab and gated analytics page`.

---

### Task 6: The view

**Files:**
- Create: `src/components/SellerAnalytics.tsx` (server component), `AnalyticsTrend.tsx` (client: metric buttons Visitors / Contacts / Likes and the SVG line with split marker), `AnalyticsPeriodSelect.tsx` (client: `router.replace` with `?period=`), `SellerAnalytics.css`
- Test: `tests/seller-analytics-view.test.tsx`, `tests/seller-analytics-css.test.ts`

**Interfaces:**
- Consumes: `SellerAnalytics` type (Task 4), `PeriodStatus` (Task 1).
- Produces: `<SellerAnalytics data={SellerAnalytics} preview={boolean} />`. The Compare select sits on the tab row, right-aligned (render it inside the `SellerTabs` row via a slot or a sibling wrapper; reuse `.admin-tabs` classes). Copy follows the prototype: "Visitors", "Contact clicks", "Contact rate", "Likes", "Best product this week", "How buyers get in touch", "Listing performance".

- [ ] **Step 1: Write the failing tests** (`renderToStaticMarkup` with hand-built `SellerAnalytics` objects).
  - C6 `shows the four figures and each change with its sign, up in the green class and down in the danger class`.
  - C7 `when showChange is false it shows the totals and "Comparison from <date>" instead of a percentage`.
  - C8 `only offered periods appear as options; with none offered it says when weekly unlocks and renders no figures`.
  - C9 `previous total of zero shows "new" instead of Infinity or NaN`.
  - C10 `best product card shows name, price context, visitors, contacts, likes, change vs the 7 days before; a workshop best says "Best workshop this week"`.
  - C11 `workshop rows show "—" for likes and time on page`.
  - C12 `the "How the numbers are worked out" notes render only when preview is true`.
  - C13 `a zero-activity seller renders without NaN, undefined or empty headings`.
  - C14 (CSS contract, `seller-analytics-css.test.ts`) `SellerAnalytics.css uses only type-scale sizes, no hex colours, no font-family names, radius 3/6/30px` (pattern: `tests/class-page-type-scale.test.ts`, and the existing `css-font-sizes` and `typography` tests must stay green).
- [ ] **Step 2: Run** the two files. Expected: FAIL.
- [ ] **Step 3: Implement** the components. The trend chart is an `<svg role="img" aria-label>` sized by `viewBox`, a tooltip inside its relative box, buttons that are real `<button aria-pressed>`; dwell and likes shown only where the data exists. Study `src/components/TrendingSection.tsx` and `WorkshopListings.css` first for class and size conventions.
- [ ] **Step 4: Run** `npx vitest run tests/seller-analytics-view.test.tsx tests/seller-analytics-css.test.ts tests/css-font-sizes.test.ts tests/typography.test.ts tests/dark-token-parity.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: seller analytics view`.

---

### Task 7: End-to-end (browser, real server, local DB)

**Files:**
- Create: `playwright.e2e.config.ts`, `tests-e2e/support/session.ts` (forge a next-auth session cookie with `next-auth/jwt` `encode`), `tests-e2e/support/db.ts` (seed and clean through the `postgres` client on the local DB), `tests-e2e/seller-analytics.spec.ts`
- Modify: `package.json` (`"test:e2e": "playwright test -c playwright.e2e.config.ts"`)

**Interfaces:**
- The config starts `next dev -p 3100` with `.env.local` (local DB, port 5434) via `webServer`, `reuseExistingServer: false`; never port 3000. Test users use emails `e2e-*@example.test`; `afterAll` deletes everything created.

- [ ] **Step 1: Spike (verify before writing specs).** Read `src/auth.ts` and confirm which token fields the session and jwt callbacks need so that a forged cookie `next-auth.session-token` with `{ email, name }` yields the right role from the database. Write `session.ts` and a one-line spec that loads `/dashboard/posts` as a seeded seller and sees "My Products". If the callbacks need more, extend the token in `session.ts`; if cookie forging cannot work, stop and report.
- [ ] **Step 2: Write the failing specs** (each a `test()`; seeding creates sellers, listings, events dated relative to today, and the flag as needed):
  - E1 `a seller without access sees no Analysis tab and /dashboard/analysis is a 404`.
  - E2 `admin switches Analytics on for a seller on the Users page; the seller then sees the tab and the page` (two browser contexts: admin and seller).
  - E3 `admin switches it off; the tab disappears and the page is a 404 again`.
  - E4 `seller with the flag and 20 days of history: Weekly is offered with a change, Quarterly and Yearly are not in the Compare list`.
  - E5 `choosing Monthly shows totals and "Comparison from <date>" in place of a percentage when history is 35 days`.
  - E6 `the trend chart switches between Visitors, Contacts and Likes and its tooltip shows a value on hover`.
  - E7 `seller cannot read another seller's numbers via ?seller=`; admin preview via the "View analytics" link shows the worked-out notes and a seller never does.
  - E8 `phone width (390px): no horizontal scroll, Compare select reachable under the tabs, tabs scrollable` (assert `document.documentElement.scrollWidth <= innerWidth`).
- [ ] **Step 3: Run** `npm run test:e2e`. Expected: FAIL until Tasks 1-6 are in place; with them, PASS. (`npx playwright install chromium` once.)
- [ ] **Step 4: Commit** `test: end-to-end specs for seller analytics`.

---

### Task 8: Whole-branch checks

- [ ] **Step 1:** `npx tsc --noEmit` clean.
- [ ] **Step 2:** `npm test` all green (expect the existing count plus the new files); `npm run test:layout` green.
- [ ] **Step 3:** Look at `/dashboard/analysis` in a browser against the local DB at 1280, 700 and 390px, light and dark, as a seller and as an admin preview; compare with the artifact prototype.
- [ ] **Step 4:** Report what ran and what did not. Do not push or open a PR until asked.
