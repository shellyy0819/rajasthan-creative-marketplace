# Christmas Finds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the Christmas theme is on, the home page's "Trending now" block and the `/trending` page show an admin-picked "Christmas Finds" list, with Christmas SEO on `/trending`.

**Architecture:** The picks are an ordered list of product ids in one `app_settings` row (no migration). A small lib reads them (published products only, admin's order) and a Settings card edits them through an admin route that reuses the public product search and categories routes for its picker. The theme gate is `getRenderTheme().preset === 'christmas'` with a non-empty list; anything else renders exactly as today.

**Tech Stack:** Next.js (App Router, this repo's version: read `node_modules/next/dist/docs/` before page or cache code), Drizzle on Postgres (PGlite in tests), React client component for the picker, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-christmas-finds-design.md`

## Global Constraints

- Run every command on Node 22 (`source ~/.nvm/nvm.sh && nvm use 22`); the shell default is 18.
- Work in the worktree `../rcm-christmas-finds` (branch `feat/christmas-finds`). Its `node_modules` is a copy-on-write clone: `cp -Rc ../rajasthan-creative-marketplace/node_modules node_modules` (a symlink breaks Turbopack). Tests use PGlite and need no `.env.local`.
- Limits: at most **24** picks (`MAX_CHRISTMAS_FINDS`), the home block shows the first **6** (`HOME_CHRISTMAS_FINDS`).
- Settings row: `app_settings` key `christmas-finds`, value `{ ids: string[] }`. Cache tag: `christmas-finds`.
- Admin only: `requireAdmin(await auth())` from `@/lib/authz`, as the other settings routes.
- Theme gate: `getRenderTheme().preset === 'christmas'` (from `@/lib/themes/render`; it never throws and honours an admin's preview cookie).
- Exact copy: eyebrow `PICKED FOR CHRISTMAS`, heading `Christmas Finds`, SEO title `Christmas gifts India online | Buy in <cities>` (cities: the picks' cities, unique, admin order, at most three joined `A, B & C`, then `& more`: `A, B, C & more`; two: `A & B`; one: `A`). The site adds ` | Craftofy` to every title through the layout template; leave that.
- No migration. No change to the market-trends or Trending workshops blocks of `/trending`.
- Plain commit messages, no `Co-Authored-By` or other attribution lines. GitHub actions use account `shellyy0819`: prefix `gh` with `GH_TOKEN=$(gh auth token --user shellyy0819)` and check `gh api user -q .login`.
- When running many test files at once use `--maxWorkers=4` (PGlite hook timeouts otherwise). `tests/venue-city-once.test.ts` fails on `production` already; ignore it.

## Review Focus

- A pick that was published and later archived, unapproved or deleted: skipped everywhere, never linked (Task 1, Task 3).
- The same id twice, an unknown id, more than 24 ids, or a non-array body on save: refused with a 400 and nothing saved (Task 3).
- Christmas theme on but zero published picks: the page and block are exactly today's Trending (Task 5, Task 6).
- Picks from one city, from more than three cities, or products with no city name: the title stays grammatical (Task 2).
- Order is the admin's, not id order: `p10` before `p9` stays that way (Task 1).

---

## File Structure

- Create `src/lib/christmas-finds.ts`: the picks (read, save, list) and the cached home list.
- Create `src/lib/christmas-finds-copy.ts`: pure SEO and heading copy from a list of products.
- Create `src/app/api/admin/settings/christmas-finds/route.ts`: GET and PUT for the picks.
- Create `src/components/ChristmasFindsForm.tsx`: the Settings card (picker, chosen list).
- Modify `src/app/dashboard/settings/page.tsx`: render the card.
- Modify `src/components/TrendingSection.tsx`: the Christmas variant of the home block.
- Modify `src/app/trending/page.tsx`: the Christmas variant of the page and its metadata.
- Tests, one file per task: `tests/christmas-finds.test.ts`, `tests/christmas-finds-copy.test.ts`, `tests/christmas-finds-api.test.ts`, `tests/christmas-finds-form.test.tsx`, `tests/christmas-finds-home.test.tsx`, `tests/christmas-finds-trending-page.test.tsx`.

---

### Task 1: The picks (storage and listing)

**Files:**
- Create: `src/lib/christmas-finds.ts`
- Test: `tests/christmas-finds.test.ts`

**Interfaces:**
- Produces:
  - `export const MAX_CHRISTMAS_FINDS = 24; export const HOME_CHRISTMAS_FINDS = 6; export const CHRISTMAS_FINDS_TAG = 'christmas-finds';`
  - `getChristmasFindIds(): Promise<string[]>` (the stored ids, `[]` when never saved or malformed)
  - `saveChristmasFindIds(input: unknown, actorEmail: string): Promise<string[]>` (validates, stores, returns the stored ids)
  - `listChristmasFinds(limit?: number): Promise<Product[]>` (published products only, in the stored order, at most `limit`, default `MAX_CHRISTMAS_FINDS`)
  - `getHomeChristmasFinds: () => Promise<Product[]>` (`unstable_cache` of `listChristmasFinds(HOME_CHRISTMAS_FINDS)`, key `['home-christmas-finds']`, `revalidate: 300`, `tags: [CHRISTMAS_FINDS_TAG]`)

- [ ] **Step 1: Write the failing tests** in `tests/christmas-finds.test.ts` (mock `next/cache` as `{ unstable_cache: (fn: unknown) => fn }`; fixtures are the products `resetTestDb()` seeds, `p1`, `p2`, `p3`, … and `updateProduct(id, { status: 'ARCHIVED' }, admin)` from `@/lib/admin` / `./helpers/actors`, as in `tests/trending.test.ts`):
  - `getChristmasFindIds()` is `[]` before anything is saved.
  - `saveChristmasFindIds(['p3','p1'], 'a@x.co')` returns `['p3','p1']`; `listChristmasFinds()` returns products with ids `['p3','p1']` (admin order, not id order).
  - Order is kept when ids sort differently: save `['p10','p9']` (use the seeded ids that exist; if fewer than 10 are seeded create them with `createProduct`) and the list is `['p10','p9']`.
  - `listChristmasFinds(1)` returns one product.
  - After `updateProduct('p1', { status: 'ARCHIVED' }, admin)` the list no longer contains `p1`, and `getChristmasFindIds()` still contains it (skipped at read time only).
  - `saveChristmasFindIds` rejects with `ApiError` status 400 for: a non-array, a non-string entry, a duplicate id, 25 ids, an id that is not a published product (`'p999'`, and an archived one). After each rejection `getChristmasFindIds()` is unchanged.
  - Saving `[]` is allowed and empties the list.
- [ ] **Step 2: Run them, expect FAIL** (`Cannot find module '@/lib/christmas-finds'`): `npx vitest run tests/christmas-finds.test.ts`
- [ ] **Step 3: Implement `src/lib/christmas-finds.ts`.** Follow `src/lib/home-settings.ts` for the `app_settings` read and upsert (`onConflictDoUpdate`, `updatedBy`, `updatedAt`). Validate with the helpers in `src/lib/validate.ts` (`bad`, `obj`) or plain checks throwing `ApiError(400, ...)` with a message that names the problem. Check publishedness in one query: `select id from products where id in (...) and status = 'APPROVED'`. Load products for `listChristmasFinds` the way `trending()` does (`productsQuery(db).where(inArray(products.id, ids))` then `toProduct`), then order by the stored ids and drop missing ones. Wrap `getHomeChristmasFinds` the way `getPaintingPhotos` is wrapped in `src/lib/christmas-paintings.ts`.
- [ ] **Step 4: Run them, expect PASS.**
- [ ] **Step 5: Commit** `git add src/lib/christmas-finds.ts tests/christmas-finds.test.ts && git commit -m "Christmas Finds: a saved, ordered list of picked products"`

### Task 2: The copy (heading, lead and SEO text)

**Files:**
- Create: `src/lib/christmas-finds-copy.ts`
- Test: `tests/christmas-finds-copy.test.ts`

**Interfaces:**
- Produces: `christmasFindsCopy(products: readonly { city: string }[]): { cities: string; title: string; description: string; lead: string }` where `cities` is the joined phrase (`''` when there are none), `title` is the SEO title, `description` the meta description, `lead` the one-line text under the page heading.

- [ ] **Step 1: Write the failing tests** (pure, no database):
  - one city `Jaipur` gives `title` `Christmas gifts India online | Buy in Jaipur`.
  - `[Jaipur, Udaipur, Mumbai]` gives `Christmas gifts India online | Buy in Jaipur, Udaipur & Mumbai`.
  - two cities gives `... Buy in Jaipur & Udaipur`.
  - four cities `[Jaipur, Udaipur, Mumbai, Pune]` gives `... Buy in Jaipur, Udaipur, Mumbai & more`.
  - repeated cities and different spelling case count once, first appearance order kept (`[Jaipur, Udaipur, Jaipur, jaipur]` gives `Jaipur & Udaipur`).
  - an empty city string is ignored; with no cities at all the title is `Christmas gifts India online | Buy handmade gifts from makers across India`.
  - `description` mentions `Christmas gifts`, `India` and the cities phrase when there is one, and is at most 160 characters for the three-city case.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `christmasFindsCopy`** with the exact title format from Global Constraints; the description is one sentence you write (handmade Christmas gifts from independent makers in <cities>, buy online across India).
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `git add src/lib/christmas-finds-copy.ts tests/christmas-finds-copy.test.ts && git commit -m "Christmas Finds: heading and SEO copy from the picks' cities"`

### Task 3: The admin route

**Files:**
- Create: `src/app/api/admin/settings/christmas-finds/route.ts`
- Test: `tests/christmas-finds-api.test.ts`

**Interfaces:**
- Consumes: `getChristmasFindIds`, `saveChristmasFindIds`, `listChristmasFinds`, `CHRISTMAS_FINDS_TAG`, `MAX_CHRISTMAS_FINDS` (Task 1).
- Produces: `GET` returns `200 { products: { id: string; name: string; category: string; pricePaise: number | null }[], max: 24 }` (the published picks, in order); `PUT` with JSON `{ ids: string[] }` returns the same shape after saving, calls `revalidateTag(CHRISTMAS_FINDS_TAG, { expire: 0 })` (in a try/catch like `src/lib/workshop-cache.ts`) and `revalidatePath('/', 'layout')`; headers `cache-control: no-store`; `export const dynamic = 'force-dynamic'`.

- [ ] **Step 1: Write the failing tests**, following `tests/christmas-cache-api.test.ts` / `tests/trend-settings-api.test.ts` (mock `@/auth`, mock `next/cache` with `revalidatePath`, `revalidateTag`, `unstable_cache`):
  - unauthenticated gives 401 and customer/seller give 403 for GET and PUT; nothing is saved by a refused PUT.
  - admin `GET` is `{ products: [], max: 24 }` at first; after `PUT { ids: ['p2','p1'] }` it is those two products in that order with `id`, `name`, `category`, `pricePaise` only.
  - PUT answers 400 for: body not JSON, `ids` missing, `ids` not an array, a duplicate, 25 ids, `'p999'`; each leaves the stored list unchanged and does not call `revalidateTag`.
  - a successful PUT calls `revalidateTag('christmas-finds', { expire: 0 })` and `revalidatePath('/', 'layout')`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the route** with `handle`, `json`, `readJson` from `@/lib/api` as `src/app/api/admin/settings/christmas-paintings/route.ts` (on the `fix/christmas-cards-on-tree` branch, or `home` route) does.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `git add src/app/api/admin/settings/christmas-finds tests/christmas-finds-api.test.ts && git commit -m "Christmas Finds: admin route to read and save the picks"`

### Task 4: The Settings card

**Files:**
- Create: `src/components/ChristmasFindsForm.tsx`
- Modify: `src/app/dashboard/settings/page.tsx` (add the card after `HomeSettingsForm`; pass `initial={await listChristmasFinds()}` mapped to `{ id, name, category, pricePaise }` and `categories={await listCategories()}` from `@/lib/categories`)
- Test: `tests/christmas-finds-form.test.tsx` (`// @vitest-environment jsdom`)

**Interfaces:**
- Consumes: `GET/PUT /api/admin/settings/christmas-finds` (Task 3), the public `GET /api/products?q=&category=&limit=20` (returns published products), `Toast`.
- Produces: `export function ChristmasFindsForm(props: { initial: Pick..[]; categories: string[] }): JSX.Element` where the pick type is `{ id: string; name: string; category: string; pricePaise: number | null }`.

- [ ] **Step 1: Write the failing tests** (mock `next/navigation` `useRouter: () => ({ refresh })`, stub `fetch`; style of `tests/home-settings-form.test.tsx`):
  - renders the heading `Christmas Finds`, a title search box (label `Find a product`), a `Category` select with `All categories` plus the given categories, and the chosen list in the given order.
  - typing in the search box (after a 250 ms debounce, use fake timers) fetches `/api/products?q=<text>&limit=20` and shows result rows with name, category and an `Add` button; choosing a category adds `&category=<name>`.
  - `Add` moves a result to the end of the chosen list and the button for it is then disabled; at 24 chosen every `Add` is disabled and a note says `You can pick up to 24.`
  - `↑` / `↓` reorder (first `↑` and last `↓` disabled), `Remove` removes.
  - `Save` sends `PUT /api/admin/settings/christmas-finds` with body `{"ids":[...]}` in the shown order, then `router.refresh()` and the toast `Christmas Finds saved.`; a non-OK reply shows its `error` text in an `alert` and does not refresh.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the component** in the pattern of `src/components/HomeSettingsForm.tsx` (same card wrapper classes `admin-grid admin-grid-solo` / `settings-card`, `Toast`, busy and error state) and the settings page wiring. Search is client side against the public products route; results already chosen show a disabled `Add`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `git add src/components/ChristmasFindsForm.tsx src/app/dashboard/settings/page.tsx tests/christmas-finds-form.test.tsx && git commit -m "Christmas Finds: Settings card to pick, order and save the products"`

### Task 5: The home block

**Files:**
- Modify: `src/components/TrendingSection.tsx`
- Test: `tests/christmas-finds-home.test.tsx`

**Interfaces:**
- Consumes: `getHomeChristmasFinds` (Task 1), `getRenderTheme` from `@/lib/themes/render`.
- Produces: `TrendingSection()` renders, when the theme preset is `christmas` and `getHomeChristmasFinds()` is non-empty: `<section className="section" id="trending" aria-labelledby="trending-h">` with eyebrow `PICKED FOR CHRISTMAS`, `<h2 id="trending-h">Christmas Finds</h2>`, the link `Show all →` to `/trending`, and `<ProductGrid products={finds} />`. In every other case it renders exactly what it renders today.

- [ ] **Step 1: Write the failing tests** (mock `@/lib/themes/render` as `{ getRenderTheme: async () => ({ preset }) }` with a mutable `preset`; mock `@/lib/home-cache` `getHomeTrending` and `@/lib/christmas-finds` `getHomeChristmasFinds`; render with `renderToStaticMarkup(<>{await TrendingSection()}</>)`, as `tests/trending-pages.test.tsx` does):
  - christmas + picks: markup contains `Christmas Finds` and `PICKED FOR CHRISTMAS`, the picks' names in order, `href="/trending"`, and does not contain `Trending now`; `getHomeTrending` is not called.
  - christmas + no picks: markup is today's (`Trending now`, `LOVED THIS WEEK`) from `getHomeTrending`.
  - everyday theme: today's markup even though picks exist; `getHomeChristmasFinds` is not called.
  - christmas + no picks + nothing trending: returns `null`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** in `TrendingSection.tsx`: read the theme, fetch picks only for `christmas`, fall back to the existing code path when the list is empty.
- [ ] **Step 4: Run, expect PASS**, and also `npx vitest run tests/trending-pages.test.tsx` (the existing test must still pass).
- [ ] **Step 5: Commit** `git add src/components/TrendingSection.tsx tests/christmas-finds-home.test.tsx && git commit -m "Home page: the Trending block becomes Christmas Finds while the Christmas theme is on and products are picked"`

### Task 6: The `/trending` page and its SEO

**Files:**
- Modify: `src/app/trending/page.tsx`
- Test: `tests/christmas-finds-trending-page.test.tsx`

**Interfaces:**
- Consumes: `listChristmasFinds` (Task 1), `christmasFindsCopy` (Task 2), `getRenderTheme`, `pageMetadata` (`@/lib/meta`).
- Produces: with the christmas preset and a non-empty `listChristmasFinds()`: `generateMetadata()` returns `pageMetadata({ title: copy.title, description: copy.description, path: '/trending' })`; the page head shows eyebrow `PICKED FOR CHRISTMAS`, `<h1>Christmas Finds</h1>`, `copy.lead`; the product grid shows all picks; the breadcrumb (UI and JSON-LD) says `Christmas Finds`. The market-trends block and the Trending workshops block are unchanged. Otherwise the page and metadata are today's.

- [ ] **Step 1: Write the failing tests** (`tests/trending-pages.test.tsx` shows how `TrendingPage` and `generateMetadata` are rendered and which modules it mocks; mock the theme as in Task 5):
  - christmas + picks in two cities: `generateMetadata()` title is `Christmas gifts India online | Buy in <city1> & <city2>` and `alternates.canonical` is `/trending`; the page markup has `Christmas Finds` as `h1`, `PICKED FOR CHRISTMAS`, every pick's name in order, and does not contain `Trending` as the heading.
  - the breadcrumb JSON-LD item name is `Christmas Finds`.
  - the Trending workshops section still renders when there are workshops.
  - christmas + no picks, and everyday + picks: title is `Trending <finds word>` as today and the grid is the automatic trending.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the variant in `page.tsx` (`generateMetadata` and `TrendingPage` both read the theme and `listChristmasFinds()`); keep all other markup.
- [ ] **Step 4: Run, expect PASS**, plus `npx vitest run tests/trending-pages.test.tsx tests/trending-workshops-pages.test.tsx tests/christmas-finds*.test.ts*` and `npx tsc --noEmit` (no output).
- [ ] **Step 5: Commit** `git add src/app/trending/page.tsx tests/christmas-finds-trending-page.test.tsx && git commit -m "Trending page: Christmas Finds heading, picks and Christmas gifts SEO while the Christmas theme is on"`

### Task 7: Check in a browser and open the PR

**Files:** none (verification, then the PR).

- [ ] **Step 1: Copy `.env.local` into the worktree** (`cp ../rajasthan-creative-marketplace/.env.local .`), start `npx next dev -p 3001`, and make the Christmas theme active locally: the row `site_themes` id 4 ended on 2026-12-11. Note its `ends_at`, set it to `now() + interval '3 days'` for the check, and put the original back afterwards.
- [ ] **Step 2: Save two or three picks** from the Settings card (sign in as an admin from `ADMIN_EMAILS`), then confirm in a browser: the home page block reads `Christmas Finds` with the picks in order, `/trending` has the Christmas heading, title and description (`curl -s localhost:3001/trending | grep -o '<title>[^<]*'`), and with the picks emptied both are the normal Trending again.
- [ ] **Step 3: Restore the theme row's `ends_at`, stop the dev server, delete the copied `.env.local`.**
- [ ] **Step 4: Open the PR** against `production` with account `shellyy0819`: `git push -u origin feat/christmas-finds`, then `gh pr create --base production` with a description of the problem, change, tests and the note that no migration is needed. No attribution lines.
