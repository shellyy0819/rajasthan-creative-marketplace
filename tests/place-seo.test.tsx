import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; process.env.NEXT_PUBLIC_SITE_URL = 'https://craftofy.test'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); }, useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/request-origin', () => ({ requestOrigin: async () => 'https://craftofy.test' }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => null }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: () => null }));
vi.mock('@/components/TrackedLink', () => ({ TrackedLink: () => null }));

import CityPage, { generateMetadata as cityMeta } from '@/app/cities/[city]/page';
import StatePage, { generateMetadata as stateMeta } from '@/app/states/[state]/page';
import sitemap from '@/app/sitemap';
import { getDb } from '@/db/client';
import { workshops } from '@/db/schema';
import { groupCitiesByState, statesOf, upsertCity } from '@/lib/cities';
import { placeMeta } from '@/lib/place-seo';
import { resetTestDb } from './helpers/testdb';

const empty = { products: [], workshops: [], orders: [], bookings: [], counters: {} } as never;
beforeEach(async () => { await resetTestDb(empty); });

let n = 0;
async function workshop(cityId: number, title: string, startsAt: string) {
  await getDb().insert(workshops).values({ id: `w${++n}`, title, type: 'PAID', pricePaise: 99900, cityId, venue: 'Roxanne\'s, Andheri', startsAt: new Date(startsAt), seats: 10, booked: 0, hostName: 'Tinkerly', description: 'd', status: 'APPROVED' });
}
const mumbai = () => upsertCity(getDb(), { osmType: 'N', osmId: 1, name: 'Mumbai', state: 'Maharashtra', lat: 19.07, lng: 72.87 });
const pune = () => upsertCity(getDb(), { osmType: 'N', osmId: 2, name: 'Pune', state: 'Maharashtra', lat: 18.52, lng: 73.85 });
const param = (city: string) => ({ params: Promise.resolve({ city }) });
const sparam = (state: string) => ({ params: Promise.resolve({ state }) });
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1].replace(/\\u003c/g, '<')));

describe('placeMeta writes from what the page lists', () => {
  const w = (title: string) => ({ title, date: '2099-12-01', time: '10:00', kind: 'workshop' }) as never;
  it('a place with only workshops says workshops, names the state and never promises products', () => {
    const m = placeMeta({ place: 'Mumbai', region: 'Maharashtra', products: [], workshops: [w('Bedazzling'), w('Kintsugi')] });
    expect(m.title).toBe('Workshops in Mumbai, Maharashtra');
    expect(m.description).toContain('2 upcoming workshops in Mumbai, Maharashtra');
    expect(m.description).toContain('"Bedazzling" and "Kintsugi"');
    expect(m.description).not.toMatch(/products|sellers/i);
  });
  it('does not repeat the name when the region is the place itself', () => {
    expect(placeMeta({ place: 'Delhi', region: 'Delhi', products: [], workshops: [w('X')] }).title).toBe('Workshops in Delhi');
  });
  it('a place with products and workshops says both; "handmade" is not claimed without the sourcing', () => {
    const m = placeMeta({ place: 'Jaipur', region: 'Rajasthan', products: [{ sourcing: undefined }] as never, workshops: [w('X')] });
    expect(m.title).toBe('Products & workshops in Jaipur, Rajasthan');
    expect(m.description).toContain('1 product from independent makers in Jaipur, Rajasthan');
    expect(m.description).not.toMatch(/handmade/i);
  });
});

describe('a city page', () => {
  it('Mumbai with only workshops: the title, description and JSON-LD match what the page lists, and the state is in the trail', async () => {
    const m = await mumbai();
    await workshop(m.id, 'Bedazzling', '2099-12-20T14:00:00+05:30');
    const meta = await cityMeta(param('mumbai'));
    expect(meta.title).toBe('Workshops in Mumbai, Maharashtra');
    expect(String(meta.description)).toContain('1 upcoming workshop in Mumbai, Maharashtra');
    expect(String(meta.description)).not.toMatch(/products|sellers/i);
    expect(meta.alternates?.canonical).toBe('/cities/mumbai');
    expect(meta.robots).toBeUndefined(); // indexable
    const html = renderToStaticMarkup(await CityPage(param('mumbai')));
    expect(html).toContain('<h1>Workshops in Mumbai</h1>');
    expect(html).toContain('href="/states/maharashtra"'); // Home > Maharashtra > Mumbai
    const items = ld(html);
    const crumbs = items.find(x => x['@type'] === 'BreadcrumbList');
    expect(crumbs.itemListElement.map((i: any) => i.name)).toEqual(['Home', 'Maharashtra', 'Mumbai']);
    const list = items.find(x => x['@type'] === 'CollectionPage');
    expect(list.mainEntity.itemListElement).toHaveLength(1);
    expect(list.mainEntity.itemListElement[0]).toMatchObject({ name: 'Bedazzling', position: 1 });
    expect(list.mainEntity.itemListElement[0].url).toMatch(/^https:\/\/craftofy\.test\/workshops\/bedazzling-/);
  });

  it('a city with only ended workshops stays out of the index and has no state step (the state page would not exist)', async () => {
    const m = await mumbai();
    await workshop(m.id, 'Old class', '2020-01-01T10:00:00+05:30');
    expect((await cityMeta(param('mumbai'))).robots).toEqual({ index: false, follow: true });
    const html = renderToStaticMarkup(await CityPage(param('mumbai')));
    expect(html).not.toContain('/states/maharashtra');
    const list = ld(html).find(x => x['@type'] === 'CollectionPage');
    expect(list.mainEntity.itemListElement).toHaveLength(0); // an ended workshop is not advertised
  });
});

describe('a state page', () => {
  it('lists the workshops of every active city in the state, soonest first, with links to the cities', async () => {
    const m = await mumbai(); const p = await pune();
    await workshop(m.id, 'Later in Mumbai', '2099-12-20T14:00:00+05:30');
    await workshop(p.id, 'Sooner in Pune', '2099-12-05T10:00:00+05:30');
    const meta = await stateMeta(sparam('maharashtra'));
    expect(meta.title).toBe('Workshops in Maharashtra');
    expect(String(meta.description)).toContain('2 upcoming workshops in Maharashtra');
    expect(meta.alternates?.canonical).toBe('/states/maharashtra');
    const html = renderToStaticMarkup(await StatePage(sparam('maharashtra')));
    expect(html).toContain('<h1>Workshops in Maharashtra</h1>');
    expect(html).toContain('href="/cities/mumbai"');
    expect(html).toContain('href="/cities/pune"');
    expect(html.indexOf('Sooner in Pune')).toBeLessThan(html.indexOf('Later in Mumbai'));
    expect(ld(html).find(x => x['@type'] === 'BreadcrumbList').itemListElement.map((i: any) => i.name)).toEqual(['Home', 'Maharashtra']);
  });
  it('is a 404 for an unknown state and for one whose cities have nothing current', async () => {
    const m = await mumbai();
    await workshop(m.id, 'Old class', '2020-01-01T10:00:00+05:30');
    await expect(StatePage(sparam('maharashtra'))).rejects.toThrow('NOT_FOUND');
    await expect(StatePage(sparam('narnia'))).rejects.toThrow('NOT_FOUND');
    expect((await stateMeta(sparam('narnia'))).robots).toEqual({ index: false });
  });
});

describe('the sitemap', () => {
  it('lists a state once while one of its cities is active, next to the cities', async () => {
    const m = await mumbai(); const p = await pune();
    await workshop(m.id, 'A', '2099-12-20T14:00:00+05:30');
    await workshop(p.id, 'B', '2099-12-21T14:00:00+05:30');
    const urls = (await sitemap()).map(e => e.url);
    expect(urls.filter(u => u === 'https://craftofy.test/states/maharashtra')).toHaveLength(1);
    expect(urls).toContain('https://craftofy.test/cities/mumbai');
  });
  it('leaves a state out when nothing in it is current', async () => {
    const m = await mumbai();
    await workshop(m.id, 'Old', '2020-01-01T10:00:00+05:30');
    expect((await sitemap()).map(e => e.url)).not.toContain('https://craftofy.test/states/maharashtra');
  });
});

describe('statesOf (the home page state links)', () => {
  const c = (name: string, state?: string) => ({ id: 1, name, slug: name.toLowerCase(), ...(state ? { state } : {}) });
  it('one entry per state, by name; a city with no state adds none', () => {
    expect(statesOf([c('Pune', 'Maharashtra'), c('Mumbai', 'Maharashtra'), c('Jaipur', 'Rajasthan'), c('Kochi')])).toEqual([{ name: 'Maharashtra', slug: 'maharashtra' }, { name: 'Rajasthan', slug: 'rajasthan' }]);
  });
  it('leaves out a state named like one of the cities: its page would repeat the city page', () => {
    expect(statesOf([c('Delhi', 'Delhi'), c('Jaipur', 'Rajasthan')])).toEqual([{ name: 'Rajasthan', slug: 'rajasthan' }]);
  });
});

describe('groupCitiesByState (the home page groups)', () => {
  const c = (name: string, state?: string) => ({ id: 1, name, slug: name.toLowerCase().replace(/ /g, '-'), ...(state ? { state } : {}) });
  it('states in name order, each with its cities in the order given; Mumbai under Maharashtra and Udaipur under Rajasthan', () => {
    const { groups, loose } = groupCitiesByState([c('Jaipur', 'Rajasthan'), c('Mumbai', 'Maharashtra'), c('Pune', 'Maharashtra'), c('Udaipur', 'Rajasthan')]);
    expect(groups.map(g => [g.name, g.cities.map(x => x.name)])).toEqual([['Maharashtra', ['Mumbai', 'Pune']], ['Rajasthan', ['Jaipur', 'Udaipur']]]);
    expect(loose).toEqual([]);
  });
  it('a city with no state, or in a state named like a city, is kept apart: it has no state page to sit under', () => {
    const { groups, loose } = groupCitiesByState([c('Chandigarh', 'Chandigarh'), c('Kochi'), c('Jaipur', 'Rajasthan')]);
    expect(groups.map(g => g.name)).toEqual(['Rajasthan']);
    expect(loose.map(x => x.name)).toEqual(['Chandigarh', 'Kochi']);
  });
  it('every city is in exactly one place', () => {
    const list = [c('A', 'X'), c('B', 'X'), c('C', 'Y'), c('D'), c('Z', 'Z')];
    const { groups, loose } = groupCitiesByState(list);
    expect([...groups.flatMap(g => g.cities), ...loose].map(x => x.name).sort()).toEqual(['A', 'B', 'C', 'D', 'Z']);
  });
});
