import { and, eq, inArray } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getDb } from '../db/client';
import { productsQuery, toProduct } from '../db/mappers';
import { products } from '../db/schema';
import { getCategoryEntry } from './category-pages';
import { listProducts } from './catalog';
import { PAINTINGS_TAG } from './christmas-cache';
import { toPhoto, type PaintingPhoto } from './christmas-paintings';
import type { CutoutName } from '../components/christmas/gift-cutouts';
import type { Product } from './types';

/**
 * The products the Christmas room shows besides the tree's cards, chosen by hand (the ids are the last part of each product's page address):
 * on the wall frames, half out of the gift boxes under the tree, and beside the cake on the table. `image` is which of the product's photos to use (0 is the first).
 * A product that is no longer published is skipped, and the next one moves up.
 */
export const SHOWCASE_WALL: readonly ({ id: string; image?: number } | { category: string })[] = [
  { id: 'p48' },                          // christmas-special
  { category: 'home-decor-products' },    // the Home Decor Products page, shown with its first product's photo
  { id: 'p56' },                          // wall-plate
  { id: 'p64' },                          // zenitsu-in-infinity-castle
  { id: 'p35' },                          // chandrika
];
/** `cutout`: the gift box shows the product itself, cut out of its photo (see gift-cutouts.ts), instead of the photo on a card. */
export const SHOWCASE_GIFTS: readonly { id: string; image?: number; cutout?: CutoutName }[] = [
  { id: 'p68', cutout: 'candle' },         // bridal-gown-candle
  { id: 'p30', cutout: 'rose' },           // handmade-crocheted-wine-rose
  { id: 'p54', cutout: 'bloom' },          // bloom (a painting)
  { id: 'p44', image: 1, cutout: 'hat' },  // cutest-animal-s-cap, its second photo (the cap)
];
export const SHOWCASE_TABLE: { id: string; image?: number } = { id: 'p61' };   // vanilla-pineapple-cake-1-2-kg

export type ShowPhoto = PaintingPhoto & { cutout?: CutoutName };
export type Showcase = { wall: PaintingPhoto[]; gifts: ShowPhoto[]; table: PaintingPhoto | null };

const photoOf = (p: Product, image = 0): string | undefined => p.images?.[image] ?? p.images?.[0] ?? p.imageUrl;

/** The named products that are still published, by id. */
async function byId(ids: string[]): Promise<Map<string, Product>> {
  const rows = await productsQuery(getDb()).where(and(inArray(products.id, ids), eq(products.status, 'APPROVED')));
  return new Map(rows.map(r => [r.p.id, toProduct(r)]));
}

/** A category's page as one wall picture: the first photo of its first products, a tap opening the category. */
async function categoryPhoto(slug: string): Promise<PaintingPhoto | undefined> {
  const entry = await getCategoryEntry(slug);
  if (!entry) return undefined;
  for (const p of await listProducts({ category: entry.name, limit: 6 })) {
    const src = photoOf(p);
    if (src) return { ...toPhoto(p, src), name: entry.name, href: `/categories/${entry.slug}`, seller: '', pricePaise: null };
  }
  return undefined;
}

/**
 * Looks up the named products. Never throws: with none found the room is drawn with its paintings on the wall, tied gifts and no table.
 */
export async function listShowcase(): Promise<Showcase> {
  try {
    const found = await byId([...SHOWCASE_WALL.flatMap(w => ('id' in w ? [w.id] : [])), ...SHOWCASE_GIFTS.map(g => g.id), SHOWCASE_TABLE.id]);
    const one = (w: { id: string; image?: number }): PaintingPhoto | undefined => {
      const p = found.get(w.id), src = p && photoOf(p, w.image);
      return p && src ? toPhoto(p, src) : undefined;
    };
    const wall = (await Promise.all(SHOWCASE_WALL.map(async w => ('id' in w ? one(w) : await categoryPhoto(w.category).catch(() => undefined))))).filter((x): x is PaintingPhoto => !!x);
    return { wall, gifts: SHOWCASE_GIFTS.flatMap(g => { const x = one(g); return x ? [{ ...x, ...(g.cutout ? { cutout: g.cutout } : {}) }] : []; }), table: one(SHOWCASE_TABLE) ?? null };
  } catch {
    return { wall: [], gifts: [], table: null };
  }
}

/** The same, kept for a few minutes and shared by every visitor; the admin's "Refresh paintings" clears it by the paintings' tag. */
export const getShowcase = unstable_cache(() => listShowcase(), [`${PAINTINGS_TAG}-showcase`], { revalidate: 300, tags: [PAINTINGS_TAG] });
