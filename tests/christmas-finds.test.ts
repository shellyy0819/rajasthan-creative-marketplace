import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));

import { ApiError } from '@/lib/errors';
import { updateProduct } from '@/lib/admin';
import { listProducts } from '@/lib/catalog';
import { getChristmasFindIds, getHomeChristmasFinds, HOME_CHRISTMAS_FINDS, listChristmasFinds, MAX_CHRISTMAS_FINDS, saveChristmasFindIds } from '@/lib/christmas-finds';
import { admin } from './helpers/actors';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); });
const published = async () => (await listProducts()).map(p => p.id);
const ids = async (limit?: number) => (await listChristmasFinds(limit)).map(p => p.id);
const refusal = async (input: unknown) => { try { await saveChristmasFindIds(input, 'a@x.co'); } catch (e) { return e; } return undefined; };

describe('the Christmas Finds picks', () => {
  it('is empty before anything is saved', async () => {
    expect(await getChristmasFindIds()).toEqual([]);
    expect(await listChristmasFinds()).toEqual([]);
  });

  it('lists the picked products in the admin\'s order, not in id order', async () => {
    const [a, b, c] = await published();
    expect(await saveChristmasFindIds([c, a, b], 'a@x.co')).toEqual([c, a, b]);
    expect(await getChristmasFindIds()).toEqual([c, a, b]);
    expect(await ids()).toEqual([c, a, b]);
    const reversed = [...(await published())].reverse();           // p10 before p9 style: the opposite of id order
    await saveChristmasFindIds(reversed, 'a@x.co');
    expect(await ids()).toEqual(reversed);
  });

  it('returns at most `limit`, the first ones in order', async () => {
    const [a, b] = await published();
    await saveChristmasFindIds([b, a], 'a@x.co');
    expect(await ids(1)).toEqual([b]);
  });

  it('skips a pick that is no longer published, but keeps its id stored', async () => {
    const [a, b] = await published();
    await saveChristmasFindIds([a, b], 'a@x.co');
    await updateProduct(a, { status: 'ARCHIVED' }, admin);
    expect(await ids()).toEqual([b]);
    expect(await getChristmasFindIds()).toEqual([a, b]);
  });

  it('can be emptied', async () => {
    const [a] = await published();
    await saveChristmasFindIds([a], 'a@x.co');
    expect(await saveChristmasFindIds([], 'a@x.co')).toEqual([]);
    expect(await ids()).toEqual([]);
  });

  it('refuses a bad list with a 400 and leaves the saved one as it was', async () => {
    const [a, b] = await published();
    await saveChristmasFindIds([a], 'a@x.co');
    await updateProduct(b, { status: 'ARCHIVED' }, admin);
    const tooMany = Array.from({ length: MAX_CHRISTMAS_FINDS + 1 }, (_, i) => `x${i}`);
    for (const bad of ['p1', { ids: [a] }, null, [a, 7], [a, a], ['p999'], [b], tooMany]) {
      const e = await refusal(bad);
      expect(e, JSON.stringify(bad)).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(400);
      expect(await getChristmasFindIds()).toEqual([a]);
    }
  });

  it('the home list is the first six picks', async () => {
    expect(HOME_CHRISTMAS_FINDS).toBe(6);
    const all = await published();
    await saveChristmasFindIds(all.slice(0, Math.min(all.length, MAX_CHRISTMAS_FINDS)), 'a@x.co');
    expect((await getHomeChristmasFinds()).map(p => p.id)).toEqual(all.slice(0, HOME_CHRISTMAS_FINDS));
  });
});
