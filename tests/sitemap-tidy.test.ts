import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/request-origin', () => ({ requestOrigin: async () => 'https://x.test' }));

import sitemap from '@/app/sitemap';
import { createProduct, createWorkshop } from '@/lib/admin';
import { createCategory } from '@/lib/categories';
import { products as productsT } from '@/db/schema';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';
import { admin } from './helpers/actors';

let sellerId: string;
const T_OLD = new Date('2026-01-10T00:00:00Z'), T_NEW = new Date('2026-03-05T00:00:00Z');
const entry = async (path: string) => (await sitemap()).find(e => e.url === `https://x.test${path}`);

beforeEach(async () => {
  await resetTestDb({ products: [], workshops: [], orders: [], bookings: [], counters: {} } as never);   // none of the fixture listings: their dates would be "now"
  sellerId = (await makeSeller('a@x.co', 'Studio A')).id;
  await createCategory({ name: 'Brass Work' }, 'a@x.co');
  const add = (name: string, city: string) => createProduct({ name, category: 'Brass Work', cityRef: cityRef(city), pricePaise: 100, description: 'd', stock: 1, status: 'APPROVED', sellerId }, admin);
  const jaipur = await add('Lotus Diya', 'Jaipur'), udaipur = await add('Udaipur Lamp', 'Udaipur');
  const db = await getTestDb();
  await db.update(productsT).set({ updatedAt: T_OLD }).where(eq(productsT.id, jaipur.id));
  await db.update(productsT).set({ updatedAt: T_NEW }).where(eq(productsT.id, udaipur.id));
});

describe('sitemap tidy-up', () => {
  it('does not list /blogs while it only says "coming soon"', async () => {
    const urls = (await sitemap()).map(e => e.url);
    expect(urls).not.toContain('https://x.test/blogs');
    expect(urls).toContain('https://x.test/about');
  });
  it('dates the home page, the shop and the category index by the newest product', async () => {
    for (const path of ['/', '/shop', '/categories']) expect((await entry(path))?.lastModified, path).toEqual(T_NEW);
  });
  it('dates a city, and the state around it, by what is in it', async () => {
    expect((await entry('/cities/jaipur'))?.lastModified).toEqual(T_OLD);
    expect((await entry('/cities/udaipur'))?.lastModified).toEqual(T_NEW);
    expect((await entry('/states/rajasthan'))?.lastModified).toEqual(T_NEW);      // its newest city
  });
  it('follows a workshop when it is the newest change', async () => {
    const host = await makeSeller('h@x.co', 'Host');
    await createWorkshop({ title: 'Morning Flow', kind: 'class', mode: 'online', platform: 'Zoom', date: '2099-01-05', host: 'Host', description: 'Gentle yoga.', whatsapp: '9989898999', schedule: { days: ['mon'], time: '07:00', durationMin: 60 }, status: 'APPROVED', hostId: host.id });
    const home = (await entry('/'))?.lastModified as Date;
    expect(home.getTime()).toBeGreaterThan(T_NEW.getTime());
    expect((await entry('/workshops'))?.lastModified).toBeInstanceOf(Date);
    expect((await entry('/shop'))?.lastModified).toEqual(T_NEW);                  // the shop does not move for a class
  });
  it('states no date for pages that have none to state', async () => {
    for (const path of ['/about', '/contact', '/help', '/trending']) expect((await entry(path))?.lastModified, path).toBeUndefined();
  });
});
