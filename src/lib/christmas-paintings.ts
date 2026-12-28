import { unstable_cache } from 'next/cache';
import { PAINTINGS_TAG } from './christmas-cache';
import { getCategoryEntry } from './category-pages';
import { listProducts } from './catalog';
import { productSlug } from './catalog-shared';
import { getHomeTrending } from './home-cache';
import { WALL_ONLY } from './christmas-wall';

/** How many paintings hang on the Christmas tree and the room's walls. */
export const PAINTING_COUNT = 12;

/** `href` is the product's own page: the Click To Shop pill over its card, and a tap on the card, open it. `seller` and `sellerLogo` are drawn on the card; `category`, `pricePaise` and `city` let the product page open with its real title and photo at once (see product-preview). */
export type PaintingPhoto = { name: string; src: string; href: string; seller: string; sellerLogo?: string; category: string; pricePaise: number | null; city: string };

/** The Paintings category has been both "Painting" and "Paintings"; its page address says which one this database has. */
const CATEGORY_SLUGS = ['painting', 'paintings'];

/**
 * What hangs on the tree besides paintings: each entry is one kind of product, and its slugs are the page addresses that kind has been known by (the first
 * that exists in this database is used). The tree takes one product from each kind in turn, so every kind that has a product shows.
 */
export const TREE_CATEGORIES: readonly (readonly string[])[] = [
  CATEGORY_SLUGS,
  ['scented-candles-and-soaps', 'candles', 'candle'],
  ['crochet', 'crochet-and-textiles'],
  ['resin-art'],
  ['thread-art'],
  ['pottery'],
];

export const toPhoto = (p: Awaited<ReturnType<typeof listProducts>>[number], src: string): PaintingPhoto => ({ name: p.name, src, href: `/products/${productSlug(p)}`, seller: p.seller, category: p.category, pricePaise: p.pricePaise ?? null, city: p.city, ...(p.sellerLogo ? { sellerLogo: p.sellerLogo } : {}) });

/**
 * The first photo of each approved product in the Paintings category, one per product and one per photo, in the shop's own order.
 * Never throws: with no category or no photos the Christmas room is still drawn, with empty frames.
 */
export async function listPaintingPhotos(limit = PAINTING_COUNT): Promise<PaintingPhoto[]> {
  try {
    let entry;
    for (const slug of CATEGORY_SLUGS) { entry = await getCategoryEntry(slug); if (entry) break; }
    if (!entry) return [];
    const products = await listProducts({ category: entry.name, limit: limit * 3 });
    const seen = new Set<string>();
    const out: PaintingPhoto[] = [];
    for (const p of products) {
      const src = p.images?.[0] ?? p.imageUrl;
      if (!src || seen.has(src)) continue;
      seen.add(src);
      out.push(toPhoto(p, src));
      if (out.length === limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** The first photo of each of a category's approved products (one per product and per photo), at most `limit`; the category is the first of `slugs` that exists. */
async function categoryPhotos(slugs: readonly string[], limit: number): Promise<PaintingPhoto[]> {
  let entry;
  for (const slug of slugs) { entry = await getCategoryEntry(slug); if (entry) break; }
  if (!entry) return [];
  const seen = new Set<string>();
  const out: PaintingPhoto[] = [];
  for (const p of await listProducts({ category: entry.name, limit: limit * 3 })) {
    const src = p.images?.[0] ?? p.imageUrl;
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push(toPhoto(p, src));
    if (out.length === limit) break;
  }
  return out;
}

/**
 * The products that hang on the Christmas tree: paintings, candles, crochet and the other kinds in TREE_CATEGORIES, taken one from each kind in turn
 * (a kind with no products is skipped, and the others fill its places), up to `limit`. Paintings that belong on the wall only (see WALL_ONLY) are left out.
 * Never throws: with nothing found the room falls back to its paintings.
 */
export async function listTreeProducts(limit = PAINTING_COUNT): Promise<PaintingPhoto[]> {
  try {
    const lists = (await Promise.all(TREE_CATEGORIES.map(slugs => categoryPhotos(slugs, limit).catch(() => []))))
      .map(l => l.filter(p => !WALL_ONLY.test(p.name)));
    const out: PaintingPhoto[] = [];
    const seen = new Set<string>();
    for (let i = 0; out.length < limit && lists.some(l => i < l.length); i++) {
      for (const l of lists) {
        const p = l[i];
        if (!p || seen.has(p.src)) continue;
        seen.add(p.src);
        out.push(p);
        if (out.length === limit) break;
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * The products a tap on a gift box can open: the trending ones (the same list as the home page's Trending row, cached for a few minutes), best first.
 * Never throws: with none, the room opens one of the products on the tree instead.
 */
export async function listGiftProducts(): Promise<PaintingPhoto[]> {
  try {
    const out: PaintingPhoto[] = [];
    for (const p of await getHomeTrending()) {
      const src = p.images?.[0] ?? p.imageUrl;
      if (src) out.push(toPhoto(p, src));
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * The same list, kept for a few minutes and shared by every visitor instead of queried on each request. Product writes clear it with the rest of the
 * site's cached data (revalidatePath on the layout), and the admin's "Refresh paintings" clears it by its tag.
 */
export const getPaintingPhotos = unstable_cache(() => listPaintingPhotos(), [PAINTINGS_TAG], { revalidate: 300, tags: [PAINTINGS_TAG] });
/** The tree's products, kept and cleared the same way (by the same tag). */
export const getTreeProducts = unstable_cache(() => listTreeProducts(), [`${PAINTINGS_TAG}-tree`], { revalidate: 300, tags: [PAINTINGS_TAG] });
