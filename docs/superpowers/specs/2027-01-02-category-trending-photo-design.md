# Top trending product photo on "Shop by category"

## Intent
Each tile in the home page's "Shop by category" block shows a real product from that category (the one trending most) in place of the drawn icon, so visitors see what the category actually holds.

## Goals
- Each tile shows a small photo of its category's top trending product.
- Tile size, name, count and click target (the category page) stay as they are.
- Designed at 390px first, then wider screens.

## Non-goals
- No product name, price or product link on the tile.
- No change to the /categories page or to the "Trending now" row.
- No admin setting to pick the photo by hand.

## Approaches
1. **Photo replaces the icon (chosen).** Smallest change, same layout. The photo is small and unnamed.
2. **Big photo card.** More visual, but the section gets much taller.
3. **Photo card with a product link.** Most information, but busy, with two tap targets per tile.

## Which product
- Same signals, weights and 7-day window as "Trending now" (`src/lib/trending.ts`); the best-scoring approved product in each category.
- If nothing in a category qualifies as trending: its most-liked product (all time), then its newest (my call, so no tile is left without a product).
- Only products with a photo are considered. The one-product-per-artist rule does not apply here.
- If a category has no product with a photo, the tile keeps its current icon.

## Details left to the builder
- Photo is the product's first image, square, cropped to fill, about the size of the icon's space or slightly larger (48px) without making tiles taller.
- The photo is decorative for screen readers (empty alt); the category name already labels the link.
- The picks are cached like the other home trending data (5 minutes).
- Christmas theme ornaments on the tiles stay unchanged.
