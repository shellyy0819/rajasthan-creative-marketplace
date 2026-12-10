import { getCategoryEntry } from './category-pages';
import { listProducts } from './catalog';

/** How many paintings hang on the Christmas tree and the room's walls. */
export const PAINTING_COUNT = 9;

export type PaintingPhoto = { name: string; src: string };

/** The Paintings category has been both "Painting" and "Paintings"; its page address says which one this database has. */
const CATEGORY_SLUGS = ['painting', 'paintings'];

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
      out.push({ name: p.name, src });
      if (out.length === limit) break;
    }
    return out;
  } catch {
    return [];
  }
}
