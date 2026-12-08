import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const invalidate = vi.hoisted(() => vi.fn());
vi.mock('@/lib/workshop-cache', async importOriginal => ({ ...(await importOriginal<typeof import('@/lib/workshop-cache')>()), invalidateWorkshops: invalidate }));

import { cachedRead, WORKSHOPS_TAG } from '@/lib/workshop-cache';
import { createWorkshop, deleteWorkshop, updateWorkshop } from '@/lib/admin';
import { createBooking } from '@/lib/orders';
import { listWorkshops, getWorkshopBySlug } from '@/lib/catalog';
import { resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';

beforeEach(async () => { await resetTestDb(); invalidate.mockClear(); });

const validWorkshop = { title: 'Lac Craft', type: 'PAID', pricePaise: 30000, cityRef: cityRef('Jodhpur'), venue: 'Studio 9', date: '2099-12-01', time: '16:30', seats: 8, host: 'Marwar Lac', description: 'Learn lac craft.', status: 'APPROVED' };

describe('cachedRead: the workshop list and page read through the cache, and work without one', () => {
  it('returns what the loader returns when there is no Next.js cache (scripts, tests)', async () => {
    const load = vi.fn(async () => ({ a: 1 }));
    expect(await cachedRead(['t', 'one'], load)).toEqual({ a: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('lets a real loader error through, once, instead of retrying it', async () => {
    const load = vi.fn(async () => { throw new Error('db down'); });
    await expect(cachedRead(['t', 'two'], load)).rejects.toThrow('db down');
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('keeps one tag for everything workshop-related', () => expect(WORKSHOPS_TAG).toBe('workshops'));
});

describe('the list and the page ask the cache', () => {
  it('catalog reads workshops through cachedRead', () => {
    const src = readFileSync('src/lib/catalog.ts', 'utf8');
    expect(src).toMatch(/cachedRead\(\['workshops', 'list'/);
    expect(src).toMatch(/cachedRead\(\['workshops', 'slug'/);
  });
  it('still answers the same with the cache path in place', async () => {
    const w = await createWorkshop(validWorkshop);
    expect((await listWorkshops()).map(x => x.id)).toContain(w.id);
    expect((await getWorkshopBySlug(`lac-craft-${w.id}`))?.id).toBe(w.id);
    expect(await getWorkshopBySlug('nothing-w99999')).toBeUndefined();
  });
});

describe('the cache is cleared whenever workshop data changes', () => {
  it('on create, edit and delete', async () => {
    const w = await createWorkshop(validWorkshop);
    expect(invalidate).toHaveBeenCalledTimes(1);
    await updateWorkshop(w.id, { ...validWorkshop, title: 'Lac Craft II' });
    expect(invalidate).toHaveBeenCalledTimes(2);
    await deleteWorkshop(w.id);
    expect(invalidate).toHaveBeenCalledTimes(3);
  });
  it('on a booking, which changes the seats left', async () => {
    const w = await createWorkshop(validWorkshop);
    invalidate.mockClear();
    await createBooking({ workshopId: w.id, quantity: 1, name: 'Asha', phone: '9989898999' }, 'asha@x.co');
    expect(invalidate).toHaveBeenCalled();
  });
  it('the other write paths (topics, cities, host accounts) clear it too', () => {
    for (const f of ['src/lib/topics.ts', 'src/lib/extra-areas.ts', 'src/lib/users.ts']) expect(readFileSync(f, 'utf8'), f).toMatch(/invalidateWorkshops\(\)/);
  });
});
