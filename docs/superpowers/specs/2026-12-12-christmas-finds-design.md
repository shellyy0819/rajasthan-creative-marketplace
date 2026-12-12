# Christmas Finds: the Trending block, hand-picked, while the Christmas theme is on

## Intent and why
During the Christmas theme the home page's "Trending now" block becomes **"Christmas Finds"**, and an admin chooses which products are in it. The existing `/trending` page is the "show all" page, so there is no new URL. Its SEO text is rewritten for the season ("Christmas gifts India online | Buy in <cities>"). The owner wants a seasonal, hand-curated gift shelf without building a new section.

## Goals
- An admin can choose, order and change the products of Christmas Finds from Settings, finding them by title and category.
- Home block and `/trending` show exactly the chosen products while the Christmas theme is on.
- `/trending` title, description and breadcrumb are rewritten for Christmas gifts and name the cities the picks come from.
- Nothing else changes when the theme is off or nothing is picked.

## Non-goals
- No rule-based selection (every Painting with "Christmas" in the title). Picks are individual products.
- No new public page or URL. No "Show all" page of its own.
- No change to the "Craftofy picks" market-trends block or the Trending workshops block on `/trending`.
- No database migration.

## Anti-goals
- An empty "Christmas Finds" block. With no published pick, or with the theme off, the site behaves exactly as Trending does today.
- A pick that is no longer published showing (archived, deleted, unapproved): it is skipped, never shown or linked.

## Constraints
- Only the Christmas theme (`getRenderTheme().preset === 'christmas'`) switches it on; it reverts by itself when the theme window ends.
- Admin only (same `requireAdmin` gate as the other settings routes).
- Home block data is cached like the other home blocks (`unstable_cache`); saving the picks must clear it so the change shows straight away.
- Next.js in this repo has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing page or cache code (AGENTS.md).
- Production deploys must not need a migration; the picks live in an `app_settings` row.

## Approaches considered
- **A. A saved list of product ids in `app_settings`** (chosen). Picker card in Settings, no migration, whole list visible and reorderable on one screen. Trade-off: the database does not enforce the ids; a deleted product is skipped at read time.
- **B. A "Christmas pick" column on each product.** Needs a migration, picks are made one product at a time, no order, hard to see the whole list.
- **C. A `christmas_finds` table (product id, position).** Same screen as A with a foreign key; a migration and more code than a list of at most 24 items needs.

How the picks relate to automatic trending was settled with the owner: **picks only** (no top-up from trending, no score boost).

## Design
**Storage.** `app_settings` key `christmas-finds`, value `{ ids: string[] }`, at most 24 ids, no duplicates, order is the display order. `src/lib/christmas-finds.ts`: `getChristmasFindIds()`, `saveChristmasFindIds(ids, actorEmail)` (validates: array of strings, de-duplicated, max 24, each id must be an existing published product), and `listChristmasFinds(limit?)` which reads the ids, loads the published products, keeps the admin's order, and skips unpublished or missing ones.

**Admin API.** `GET/PUT /api/admin/settings/christmas-finds` (admin only): GET returns the picked ids with enough product info (name, category, price, image) to show the chosen list; PUT saves and clears the cache (`revalidateTag` plus `revalidatePath('/', 'layout')`). A search route for the picker, or reuse of an existing admin product search, takes `q` (title) and `category` and returns published products only (a short list, paged).

**Settings card "Christmas Finds"** (client component next to the other settings forms): title search box, Category dropdown, results with Add; the chosen list with up, down and Remove; Save. Up to 24; Add is disabled at the limit and for products already chosen.

**Home block.** `TrendingSection` gets the theme. With the Christmas theme and at least one published pick: eyebrow "PICKED FOR CHRISTMAS", heading "Christmas Finds", the first 6 picks in the admin's order, "Show all →" to `/trending`. Otherwise unchanged.

**`/trending` page.** With the Christmas theme and at least one published pick: heading "Christmas Finds", the page-head text rewritten, and the product grid shows all picks (up to 24); the market-trends and workshops blocks are unchanged. Otherwise unchanged.

**SEO on `/trending` (Christmas and picks only).** Title "Christmas gifts India online | Buy in <cities>", the cities being those of the picked products in the admin's order, at most three, then "& more" (for example "Buy in Jaipur, Udaipur & Mumbai"). Description names the gifts, India and the cities. Breadcrumb name "Christmas Finds". The canonical path stays `/trending`.

**Caching.** `getChristmasFinds` is wrapped in `unstable_cache` with tag `christmas-finds` (and a short revalidate); Save clears the tag. In tests `next/cache` is mocked as in the existing home-cache tests.

## Left to the builder
- Whether the picker search reuses `listProducts` (it already filters by text and category) behind a small admin route, or gets its own query.
- Exact copy for the `/trending` description and the page-head text, within the title format above.
- Layout details of the card (spacing, button style), following the existing settings cards and the site's design tokens.
