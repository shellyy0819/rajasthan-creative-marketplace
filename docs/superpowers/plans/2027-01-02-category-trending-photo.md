# Category Trending Photo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each "Shop by category" tile shows the photo of its category's top trending product instead of the drawn icon.

**Architecture:** A new `categoryPhotos()` in `src/lib/trending.ts` reuses the existing trending score to pick one photo per category name; `home-cache.ts` caches it; `ShopByCategory` renders it with the existing `ProductImage`, falling back to `CategoryIcon`.

**Tech Stack:** Next.js server components, Drizzle, Vitest. Run everything on Node 22.

**Spec:** `docs/superpowers/specs/2027-01-02-category-trending-photo-design.md`

## Global Constraints

- Only APPROVED products with a photo are considered; no one-product-per-artist rule.
- Order within a category: trending rank (7-day score), then all-time likes, then newest.
- Tile size, name, count and click target unchanged; thumbnail is square, cropped to fill, 44px (the most that fits the 78px tile).
- Photo has empty alt. Cached 5 minutes. No change to /categories or "Trending now".

## Review Focus

- Top trending product has no photo: the next product with one is used (Task 1 test).
- Archived or draft product with old activity: never shown (Task 1 test).
- Photo URL is broken: tile falls back to the icon (`ProductImage` fallback; Task 2 passes the icon).
- Large original upload: a 44px tile must request the smallest copy (`sizes="44px"`, Task 2).
- No product in a category has a photo: icon stays (Task 2 test).

---

### Task 1: Pick one photo per category

**Files:**
- Modify: `src/lib/trending.ts`, `src/lib/home-cache.ts`
- Test: `tests/category-photos.test.ts`

**Interfaces:**
- Produces: `categoryPhotos({ now?: Date }): Promise<Record<string, string>>` (category name to image URL); `getHomeCategoryPhotos()` with the same result, cached.

- [ ] **Step 1:** Write tests: trending beats likes-only and newer; falls back to most liked, then newest; skips a photo-less trending product; skips unpublished; category with no photo is absent.
- [ ] **Step 2:** `npx vitest run tests/category-photos.test.ts`, expect FAIL (`categoryPhotos` not exported).
- [ ] **Step 3:** Implement `categoryPhotos` from `scoreSignals(await loadSignals(now))` and `productsQuery` filtered to APPROVED; add `getHomeCategoryPhotos` (`revalidate: HOME_TRENDING_TTL`, tag `home-trending`).
- [ ] **Step 4:** Run again, expect PASS.
- [ ] **Step 5:** Commit `feat: pick the top trending product photo per category`.

### Task 2: Show it on the tile

**Files:**
- Modify: `src/components/ShopByCategory.tsx`, `src/app/categories/categories.css`
- Test: `tests/category-links.test.tsx`

**Interfaces:**
- Consumes: `getHomeCategoryPhotos()`.

- [ ] **Step 1:** Add tests: a tile with a photo renders `<img ... alt="">` with that URL and no `cat-ic`; a tile without one renders the `cat-ic` icon.
- [ ] **Step 2:** `npx vitest run tests/category-links.test.tsx`, expect the photo test to FAIL.
- [ ] **Step 3:** Render `<span className="cat-thumb"><ProductImage src alt="" sizes="44px" fallback={<CategoryIcon/>}/></span>` when a photo exists. CSS: `.cat-thumb` relative, 44px square, `flex: none`, radius 6px, overflow hidden, icon centred; `.cat-thumb .product-photo { object-fit: cover }`.
- [ ] **Step 4:** Run tests, full suite, `npx tsc --noEmit`, expect PASS.
- [ ] **Step 5:** Commit `feat: show trending product photos on Shop by category`.
