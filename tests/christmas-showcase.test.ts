import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));

import { listShowcase, SHOWCASE_GIFTS, SHOWCASE_TABLE, SHOWCASE_WALL } from '@/lib/christmas-showcase';
import fs from 'node:fs';
import { GIFT_CUTOUTS } from '@/components/christmas/gift-cutouts';
import { GIFT_SHOW_COUNT, WALL_SHOW_COUNT } from '@/lib/christmas-wall';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); });

describe('the Christmas room\'s named products', () => {
  it('names as many as the scene has places for', () => {
    expect(SHOWCASE_WALL).toHaveLength(WALL_SHOW_COUNT);
    expect(SHOWCASE_GIFTS).toHaveLength(GIFT_SHOW_COUNT);
    const ids = [...SHOWCASE_WALL.flatMap(w => ('id' in w ? [w.id] : [])), ...SHOWCASE_GIFTS.map(g => g.id), SHOWCASE_TABLE.id];
    expect(new Set(ids).size).toBe(ids.length);            // no product is shown twice
    ids.forEach(id => expect(id).toMatch(/^p\d+$/));
    expect(SHOWCASE_GIFTS.find(g => g.image === 1)?.id).toBe('p44');   // the cap: its second photo
    expect(SHOWCASE_GIFTS.map(g => g.cutout)).toEqual(['candle', 'rose', 'bloom', 'hat']);
  });

  it('gives empty lists, never an error, when none of them is published here', async () => {
    expect(await listShowcase()).toEqual({ wall: [], gifts: [], table: null });
  });

  it('has a cut-out picture and a usable outline for every product shown in a gift box', () => {
    SHOWCASE_GIFTS.forEach(g => {
      const cut = GIFT_CUTOUTS[g.cutout!];
      expect(fs.existsSync(`public${cut.src}`)).toBe(true);
      expect(cut.aspect).toBeGreaterThan(0.2);
      expect(cut.poly.length).toBeGreaterThanOrEqual(4);
      cut.poly.forEach(([x, y]) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(1); });
    });
  });
});
