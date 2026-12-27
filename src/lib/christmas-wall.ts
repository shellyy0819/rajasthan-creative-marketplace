// Client-safe (no db imports): which of the shop's paintings hang on the Christmas tree and which only on the wall.
import type { PaintingPhoto } from './christmas-paintings';

/** How many named products the wall frames and the half-open gift boxes hold (the table holds one): the room's own numbers, see scene.ts. */
export const WALL_SHOW_COUNT = 5, GIFT_SHOW_COUNT = 4;

/** Which product a gift box shows as a 3D model (see giftModel in scene.ts) instead of its photo. */
export type GiftModel = 'candle' | 'rose' | 'hat';

/** A painting whose name matches is kept off the tree and shown on the wall frames only (the biggest frames first). */
export const WALL_ONLY = /krishna/i;

/**
 * Splits the paintings into the tree's and the wall's. The order inside each list is kept. When every painting is wall-only the tree keeps them all,
 * so it is never bare, and the wall then shows the same ones.
 */
export function splitPaintings<T extends Pick<PaintingPhoto, 'name'>>(all: readonly T[]): { tree: T[]; wall: T[] } {
  const wall = all.filter(p => WALL_ONLY.test(p.name));
  const tree = all.filter(p => !WALL_ONLY.test(p.name));
  return tree.length ? { tree, wall } : { tree: [...all], wall };
}
