import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/client';
import { products, workshops } from '../src/db/schema';
import { sameCityIds, sameCityIdsFor, upsertCity, getCityIfListed } from '../src/lib/cities';
import { listProducts, listWorkshops } from '../src/lib/catalog';
import { loadCityPageData, loadStatePageData } from '../src/lib/place-data';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb({ products: [], workshops: [], orders: [], bookings: [], counters: {} } as never); });

const mk = (name: string, osmId: number, state = 'Maharashtra') => upsertCity(getDb(), { osmType: 'N', osmId, name, state, lat: 1, lng: 1 });
async function addProduct(cityId: number, id: string, status: 'APPROVED' | 'ARCHIVED' = 'APPROVED') {
  const { ensureUser } = await import('../src/db/people');
  const u = await ensureUser(getDb(), `s-${id}@x.invalid`, 'S');
  await getDb().insert(products).values({ id, sellerId: u.id, name: id, category: 'Pottery', cityId, pricePaise: 100, description: 'd', stock: 1, status });
}
const addWorkshop = (cityId: number, id: string, startsAt: Date) => getDb().insert(workshops).values({ id, title: id, type: 'PAID', pricePaise: 1, cityId, venue: 'Studio, Somewhere', startsAt, seats: 1, booked: 0, hostName: 'h', description: 'd', status: 'APPROVED' } as never);
const soon = () => new Date(Date.now() + 5 * 864e5);
const gone = () => new Date(Date.now() - 5 * 864e5);

describe('city and state page data', () => {
  it('a city page lists what the old per-city lists did: its products, its workshops with the ended ones last, and the rows of the same place', async () => {
    const a = await mk('Mumbai', 1); const b = await mk('Mumbai', 2); const other = await mk('Mumbai', 3, 'Elsewhere');
    await addProduct(a.id, 'm1'); await addProduct(other.id, 'm2');
    await addWorkshop(b.id, 'w-on', soon()); await addWorkshop(a.id, 'w-ended', gone());
    const page = await loadCityPageData(a.slug);
    expect(page!.products.map(p => p.id)).toEqual((await listProducts({ city: a.slug })).map(p => p.id));
    expect(page!.products.map(p => p.id)).toEqual(['m1']);
    expect(page!.workshops.map(w => w.id)).toEqual((await listWorkshops({ city: a.slug, includeEnded: true })).map(w => w.id));
    expect(page!.workshops.map(w => w.id)).toEqual(['w-on', 'w-ended']);
  });
  it('a city with nothing approved has no page data', async () => {
    const c = await mk('Pune', 4);
    await addProduct(c.id, 'p1', 'ARCHIVED');
    expect(await getCityIfListed(c.slug)).toBeUndefined();
    expect(await loadCityPageData(c.slug)).toBeUndefined();
  });
  it('a state page gathers its cities\' products and upcoming workshops (date order) in one list each, ended ones left out', async () => {
    const mumbai = await mk('Mumbai', 10); const nagpur = await mk('Nagpur', 11); const jaipur = await mk('Jaipur', 12, 'Rajasthan');
    await addProduct(mumbai.id, 'a1'); await addProduct(nagpur.id, 'a2'); await addProduct(jaipur.id, 'a3');
    await addWorkshop(nagpur.id, 'later', new Date(Date.now() + 9 * 864e5));
    await addWorkshop(mumbai.id, 'sooner', soon());
    await addWorkshop(mumbai.id, 'over', gone());
    const page = await loadStatePageData('maharashtra');
    expect(page!.name).toBe('Maharashtra');
    expect(page!.cities.map(c => c.name)).toEqual(['Mumbai', 'Nagpur']);
    expect(page!.products.map(p => p.id).sort()).toEqual(['a1', 'a2']);
    expect(page!.workshops.map(w => w.id)).toEqual(['sooner', 'later']);
    expect(await loadStatePageData('nowhere')).toBeUndefined();
  });
  it('sameCityIdsFor gives the ids of every row of each city, one query for all of them', async () => {
    const a = await mk('Mumbai', 20); const b = await mk('Mumbai', 21); const n = await mk('Nagpur', 22); const other = await mk('Mumbai', 23, 'Elsewhere');
    const ids = await sameCityIdsFor([a, n]);
    expect(ids.sort()).toEqual([a.id, b.id, n.id].sort());
    expect(ids).not.toContain(other.id);
    expect((await sameCityIds(a)).sort()).toEqual([a.id, b.id].sort());
    expect(await sameCityIdsFor([])).toEqual([]);
  });
  it('known city rows skip the city lookup: an empty list matches nothing', async () => {
    const c = await mk('Kota', 30, 'Rajasthan'); await addProduct(c.id, 'k1'); await addWorkshop(c.id, 'kw', soon());
    expect(await listProducts({ cityIds: [] })).toEqual([]);
    expect(await listWorkshops({ cityIds: [] })).toEqual([]);
    expect((await listProducts({ cityIds: [c.id] })).map(p => p.id)).toEqual(['k1']);
  });
});

describe('what keeps the cached city and state pages fresh', () => {
  it('both pages are read through the shared data cache, keyed by the place, so the workshop tag and every write\'s revalidatePath clear them', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync('src/lib/place-data.ts', 'utf8');
    expect(src).toMatch(/cachedRead\(\['places', 'city', slug\]/);
    expect(src).toMatch(/cachedRead\(\['places', 'state', slug\]/);
    const cache = fs.readFileSync('src/lib/workshop-cache.ts', 'utf8');
    expect(cache).toMatch(/tags: \[WORKSHOPS_TAG\]/);
    expect(cache).toMatch(/revalidate: MAX_AGE_SECONDS/);
  });
  it('every route that changes a product or a workshop still clears the data cache', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/app/api/products/route.ts', 'src/app/api/products/[id]/route.ts', 'src/app/api/products/[id]/stock/route.ts', 'src/app/api/workshops/route.ts', 'src/app/api/workshops/[id]/route.ts', 'src/app/api/workshops/[id]/status/route.ts', 'src/app/api/bookings/route.ts']) {
      expect(fs.readFileSync(f, 'utf8'), f).toContain("revalidatePath('/', 'layout')");
    }
    const admin = fs.readFileSync('src/lib/admin.ts', 'utf8');
    expect(admin.match(/invalidateWorkshops\(\)/g)!.length).toBeGreaterThanOrEqual(3); // create, update, delete of a workshop
  });
  it('a change shows at once when nothing is cached: the page data is the database\'s, not a stored copy', async () => {
    const c = await mk('Kota', 40, 'Rajasthan');
    await addProduct(c.id, 'k1');
    expect((await loadCityPageData(c.slug))!.products.map(p => p.id)).toEqual(['k1']);
    await getDb().update(products).set({ status: 'ARCHIVED' }).where((await import('drizzle-orm')).eq(products.id, 'k1'));
    expect(await loadCityPageData(c.slug)).toBeUndefined(); // outside a Next request there is no cache: the read follows the database
  });
});
