import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createProduct, createWorkshop } from '@/lib/admin';
import { analyticsAccessFor, setAnalyticsEnabled } from '@/lib/seller-analytics-access';
import { users } from '@/db/schema';
import { admin } from './helpers/actors';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';

beforeEach(async () => {
  await resetTestDb();
});

const base = { name: 'Lac Bangle', category: 'Accessories', cityRef: cityRef('Jodhpur'), pricePaise: 12000, description: 'Hand-set.', stock: 3 };
const online = { title: 'Morning Flow', kind: 'class', mode: 'online', platform: 'Zoom', date: '2099-01-05', host: 'Yoga with Swati', description: 'Gentle yoga.', whatsapp: '9989898999', schedule: { days: ['mon'], time: '07:00', durationMin: 60 }, status: 'APPROVED' };

describe('analyticsAccessFor', () => {
  it('a new seller has no analytics access', async () => {
    const s = await makeSeller('new@x.co', 'New Maker');
    expect(await analyticsAccessFor(s.id)).toEqual({ enabled: false, hasListing: false, allowed: false });
  });

  it('flag on and a live product allows access', async () => {
    const s = await makeSeller('live@x.co', 'Live Maker');
    await createProduct({ ...base, status: 'APPROVED', sellerId: s.id }, admin);
    await setAnalyticsEnabled(s.id, true);
    expect(await analyticsAccessFor(s.id)).toEqual({ enabled: true, hasListing: true, allowed: true });
  });

  it('an archived product still counts as a listing', async () => {
    const s = await makeSeller('arch@x.co', 'Archive Maker');
    await createProduct({ ...base, status: 'ARCHIVED', sellerId: s.id }, admin);
    await setAnalyticsEnabled(s.id, true);
    expect(await analyticsAccessFor(s.id)).toMatchObject({ hasListing: true, allowed: true });
  });

  it('flag on with only a draft product does not allow access', async () => {
    const s = await makeSeller('draft@x.co', 'Draft Maker');
    await createProduct({ ...base, status: 'DRAFT' }, s.actor);
    await setAnalyticsEnabled(s.id, true);
    expect(await analyticsAccessFor(s.id)).toEqual({ enabled: true, hasListing: false, allowed: false });
  });

  it('a live product with the flag off does not allow access', async () => {
    const s = await makeSeller('off@x.co', 'Off Maker');
    await createProduct({ ...base, status: 'APPROVED', sellerId: s.id }, admin);
    expect(await analyticsAccessFor(s.id)).toEqual({ enabled: false, hasListing: true, allowed: false });
  });

  it('a workshop alone is enough', async () => {
    const s = await makeSeller('swati@x.co', 'Swati');
    await createWorkshop({ ...online, hostId: s.id });
    await setAnalyticsEnabled(s.id, true);
    expect(await analyticsAccessFor(s.id)).toEqual({ enabled: true, hasListing: true, allowed: true });
  });

  it('a deactivated seller with the flag on is not allowed', async () => {
    const s = await makeSeller('gone@x.co', 'Gone Maker');
    await createProduct({ ...base, status: 'APPROVED', sellerId: s.id }, admin);
    await setAnalyticsEnabled(s.id, true);
    const db = await getTestDb();
    await db.update(users).set({ active: false }).where(eq(users.id, s.id));
    expect((await analyticsAccessFor(s.id)).allowed).toBe(false);
  });

  it('a deleted seller with the flag on is not allowed', async () => {
    const s = await makeSeller('del@x.co', 'Deleted Maker');
    await createProduct({ ...base, status: 'APPROVED', sellerId: s.id }, admin);
    await setAnalyticsEnabled(s.id, true);
    const db = await getTestDb();
    await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, s.id));
    expect((await analyticsAccessFor(s.id)).allowed).toBe(false);
  });

  it('an unknown user id gives all false', async () => {
    expect(await analyticsAccessFor('00000000-0000-4000-8000-000000000000')).toEqual({ enabled: false, hasListing: false, allowed: false });
  });

  it('setAnalyticsEnabled turns the flag back off', async () => {
    const s = await makeSeller('toggle@x.co', 'Toggle');
    await setAnalyticsEnabled(s.id, true);
    expect((await analyticsAccessFor(s.id)).enabled).toBe(true);
    await setAnalyticsEnabled(s.id, false);
    expect((await analyticsAccessFor(s.id)).enabled).toBe(false);
  });
});
