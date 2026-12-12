import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; process.env.NEXT_PUBLIC_SITE_URL = 'https://craftofy.test'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
  useRouter: () => ({}), usePathname: () => '/',
}));
vi.mock('@/lib/request-origin', () => ({ requestOrigin: async () => 'https://craftofy.test' }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => null }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: () => null }));
vi.mock('@/components/TrackedLink', () => ({ TrackedLink: () => null }));

import CityPage from '@/app/cities/[city]/page';
import { getDb } from '@/db/client';
import { workshops } from '@/db/schema';
import { upsertCity } from '@/lib/cities';
import { resetTestDb } from './helpers/testdb';

const empty = { products: [], workshops: [], orders: [], bookings: [], counters: {} } as never;
beforeEach(async () => { await resetTestDb(empty); });
const param = (city: string) => ({ params: Promise.resolve({ city }) });
const visit = (slug: string) => CityPage(param(slug)).then(() => 'RENDERED', (e: Error) => e.message);

describe('the address of a city row that was merged into its twin', () => {
  it('sends the old Mumbai and Udaipur addresses to the surviving pages', async () => {
    expect(await visit('mumbai-maharashtra')).toBe('REDIRECT:/cities/mumbai');
    expect(await visit('udaipur-rajasthan')).toBe('REDIRECT:/cities/udaipur');
  });

  it('still 404s for any other address that is not a city', async () => {
    expect(await visit('atlantis')).toBe('NOT_FOUND');
    expect(await visit('constructor')).toBe('NOT_FOUND'); // an inherited object key is not a retired address
  });

  it('never hides a real city that now holds one of those slugs', async () => {
    const city = await upsertCity(getDb(), { osmType: 'N', osmId: 8801, name: 'Udaipur', state: 'Rajasthan', lat: 24.58, lng: 73.71 });
    const far = await upsertCity(getDb(), { osmType: 'N', osmId: 8802, name: 'Udaipur', state: 'Rajasthan', lat: 28.0, lng: 78.0 }); // far away: its own row, slug udaipur-rajasthan
    expect(far.slug).toBe('udaipur-rajasthan');
    await getDb().insert(workshops).values({ id: 'w1', title: 'Pottery', type: 'PAID', pricePaise: 100, cityId: far.id, venue: 'v', startsAt: new Date(Date.now() + 864e5), seats: 5, booked: 0, hostName: 'h', description: 'd', status: 'APPROVED' });
    expect(city.slug).toBe('udaipur');
    expect(await visit('udaipur-rajasthan')).toBe('RENDERED');
  });
});
