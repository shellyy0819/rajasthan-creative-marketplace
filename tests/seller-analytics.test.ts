import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { eq, sql } from 'drizzle-orm';
import { createProduct, createWorkshop } from '@/lib/admin';
import { recordDwell } from '@/lib/dwell';
import { likeProduct, recordEvent, recordWorkshopEvent } from '@/lib/engagement';
import { sellerAnalytics } from '@/lib/seller-analytics';
import { productLikes, products, workshops } from '@/db/schema';
import { admin } from './helpers/actors';
import { cityRef } from './helpers/cities';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';

const NOW = new Date('2026-12-23T12:00:00Z');
const at = (day: string) => new Date(`${day}T10:00:00Z`);
beforeEach(async () => { await resetTestDb(); });

const online = { title: 'Morning Flow', kind: 'class', mode: 'online', platform: 'Zoom', date: '2099-01-05', host: 'Yoga with Swati', description: 'Gentle yoga.', whatsapp: '9989898999', schedule: { days: ['mon'], time: '07:00', durationMin: 60 }, status: 'APPROVED' };

// `published` is the day the listing went public (products.published_at); by default the creation day, so a listing is public from the day it exists.
// Pass null for a row with no publish time (a product made before the column existed).
async function mkProduct(sellerId: string, name: string, created = '2025-01-01', status: 'APPROVED' | 'DRAFT' | 'ARCHIVED' = 'APPROVED', published: string | null = created) {
  const p = await createProduct({ name, category: 'Pottery', cityRef: cityRef('Jaipur'), pricePaise: 1, description: 'D', stock: 1, status, sellerId }, admin);
  await (await getTestDb()).update(products).set({ createdAt: new Date(`${created}T00:00:00Z`), publishedAt: published ? new Date(`${published}T00:00:00Z`) : null }).where(eq(products.id, p.id));
  return p.id;
}
async function mkWorkshop(hostId: string, title: string, created = '2025-01-01', status: 'APPROVED' | 'DRAFT' | 'ARCHIVED' = 'APPROVED') {
  const w = await createWorkshop({ ...online, title, hostId, status });
  await (await getTestDb()).update(workshops).set({ createdAt: new Date(`${created}T00:00:00Z`) }).where(eq(workshops.id, w.id));
  return w.id;
}
const view = (p: string, actor: string, day: string) => recordEvent({ productId: p, type: 'view', actor }, at(day));
const click = (p: string, type: 'contact_call' | 'contact_email' | 'contact_instagram' | 'contact_copy' | 'contact', actor: string, day: string) => recordEvent({ productId: p, type, actor }, at(day));
const likeOn = async (p: string, actor: string, iso: string) => {
  await likeProduct(p, actor);
  await (await getTestDb()).update(productLikes).set({ createdAt: new Date(iso) }).where(sql`${productLikes.productId} = ${p} and ${productLikes.actor} = ${actor}`);
};

/**
 * One seller (Maker) with one product "Base Pot", listed on `listed`, plus a different seller (Anchor) whose only event sits on `tracking`,
 * so the site's tracking start is that day and nothing leaks into Maker's own figures.
 */
async function world({ listed = '2025-01-01', tracking = '2025-02-01' }: { listed?: string; tracking?: string } = {}) {
  const anchor = await makeSeller('anchor@x.co', 'Anchor');
  const ap = await mkProduct(anchor.id, 'Anchor Pot');
  await view(ap, 'h:anchor', tracking);
  const s = await makeSeller('maker@x.co', 'Maker');
  const p = await mkProduct(s.id, 'Base Pot', listed);
  return { s, p, sid: s.id };
}
const run = (sellerId: string, period?: unknown) => sellerAnalytics({ sellerId, period, now: NOW });

describe('sellerAnalytics() totals', () => {
  it('visitors are distinct visitor-days across all the seller\'s listings', async () => {
    const { sid, p, s } = await world();
    const p2 = await mkProduct(s.id, 'Second Pot');
    await view(p, 'h:a', '2026-12-22'); await view(p2, 'h:a', '2026-12-22'); // same visitor, two products, one day
    await view(p, 'h:a2', '2026-12-21'); // a different day, a different visitor id (ids rotate daily)
    await view(p, 'h:a', '2026-12-21'); // same actor next day: counts again
    const r = await run(sid);
    expect(r.period).toBe('week');
    expect(r.current!.visitors).toBe(3);
  });

  it('contacts count any contact_* type once per visitor-day, not the bare \'contact\' (opened options)', async () => {
    const { sid, p } = await world();
    await click(p, 'contact', 'h:a', '2026-12-22');
    await click(p, 'contact_call', 'h:a', '2026-12-22');
    await click(p, 'contact_email', 'h:a', '2026-12-22'); // two methods, same visitor-day: once
    await click(p, 'contact', 'h:b', '2026-12-22'); // only opened the options: not a contact
    await click(p, 'contact_copy', 'h:c', '2026-12-21');
    expect((await run(sid)).current!.contacts).toBe(2);
  });

  it('contactRate is contacts divided by visitors, and 0 when there are no visitors', async () => {
    const { sid, p } = await world();
    const empty = (await run(sid)).current!;
    expect(empty.contactRate).toBe(0);
    expect(Number.isNaN(empty.contactRate)).toBe(false);
    for (const a of ['h:1', 'h:2', 'h:3', 'h:4']) await view(p, a, '2026-12-22');
    await click(p, 'contact_call', 'h:1', '2026-12-22');
    expect((await run(sid)).current).toMatchObject({ visitors: 4, contacts: 1, contactRate: 0.25 });
  });

  it('likes count product_likes created in the window, products only', async () => {
    const { sid, p, s } = await world();
    const p2 = await mkProduct(s.id, 'Second Pot');
    await likeOn(p, 'h:1', '2026-12-20T09:00:00Z');
    await likeOn(p2, 'h:2', '2026-12-17T00:00:00Z'); // first instant of the window
    await likeOn(p, 'h:3', '2026-12-16T23:59:59Z'); // just before it
    await likeOn(p, 'h:4', '2026-12-10T09:00:00Z');
    expect((await run(sid)).current!.likes).toBe(2);
  });

  it('current covers the last N UTC days including today; an event N days ago is excluded', async () => {
    const { sid, p } = await world();
    await view(p, 'h:a', '2026-12-23'); // today
    await view(p, 'h:b', '2026-12-17'); // 6 days ago, still in
    await view(p, 'h:c', '2026-12-16'); // 7 days ago, out
    await view(p, 'h:d', '2026-12-24'); // the future never counts
    expect((await run(sid)).current!.visitors).toBe(2);
    expect((await run(sid, 'month')).current!.visitors).toBe(3);
  });

  it('previous is the N days before current, and only present when showChange', async () => {
    for (const [listed, shows] of [['2026-12-09', true], ['2026-12-10', false]] as const) {
      await resetTestDb();
      const { sid, p } = await world({ listed, tracking: listed });
      await view(p, 'h:a', '2026-12-20'); // current week
      await view(p, 'h:b', '2026-12-16'); // previous week, last day
      await view(p, 'h:c', '2026-12-10'); // previous week, first day
      await view(p, 'h:d', '2026-12-09'); // before the previous week
      const r = await run(sid);
      expect(r.periods.find(x => x.key === 'week')!.showChange).toBe(shows);
      expect(r.current!.visitors).toBe(1);
      if (shows) expect(r.previous).toMatchObject({ visitors: 2, contacts: 0, likes: 0, contactRate: 0 }); else expect(r.previous).toBeNull();
    }
  });

  it('no events but an old listing gives zero totals and a series of zeros', async () => {
    const { sid } = await world({ listed: '2026-12-10', tracking: '2026-12-10' });
    const r = await run(sid);
    expect(r.current).toEqual({ visitors: 0, contacts: 0, likes: 0, contactRate: 0 });
    expect(r.series).toHaveLength(7);
    expect(r.series.every(d => d.visitors === 0 && d.contacts === 0 && d.likes === 0)).toBe(true);
    expect(r.channels).toEqual([]);
    expect(r.best).toBeNull();
  });
});

describe('sellerAnalytics() periods', () => {
  it('coverage start is the later of first listing and tracking start', async () => {
    const a = await world({ listed: '2025-01-01', tracking: '2026-09-24' });
    const r = await run(a.sid);
    expect(r.coverageStart).toBe('2026-09-24');
    expect(r.today).toBe('2026-12-23');
    expect(r.ageDays).toBe(90);
    expect(r.periods.find(x => x.key === 'quarter')!.offered).toBe(true);
    expect(r.periods.find(x => x.key === 'year')!.offered).toBe(false); // listed long ago, but tracking only began 2026-09-24

    await resetTestDb();
    const b = await world({ listed: '2026-10-05', tracking: '2025-02-01' });
    expect((await run(b.sid)).coverageStart).toBe('2026-10-05');
  });

  it('coverage starts when the listing went public, not when it was created', async () => {
    const a = await world({ listed: '2025-01-01', tracking: '2025-02-01' });
    await (await getTestDb()).update(products).set({ publishedAt: new Date('2026-12-18T00:00:00Z') }).where(eq(products.sellerId, a.sid)); // made long ago, approved 5 days ago
    const r = await run(a.sid);
    expect(r.coverageStart).toBe('2026-12-18');
    expect(r.ageDays).toBe(5);
    expect(r.period).toBeNull(); // not even the week yet
    expect(r.periods.every(x => !x.offered)).toBe(true);

    await resetTestDb();
    const b = await world({ listed: '2025-01-01', tracking: '2025-02-01' });
    await (await getTestDb()).update(products).set({ publishedAt: new Date('2026-12-10T00:00:00Z') }).where(eq(products.sellerId, b.sid)); // approved 13 days ago
    const r2 = await run(b.sid);
    expect(r2.coverageStart).toBe('2026-12-10');
    expect(r2.periods.filter(x => x.offered).map(x => x.key)).toEqual(['week']);
    expect(r2.periods.find(x => x.key === 'week')!.showChange).toBe(false);
  });

  it('a product with no publish time falls back to its creation day', async () => {
    const anchor = await makeSeller('anchor@x.co', 'Anchor');
    await view(await mkProduct(anchor.id, 'Anchor Pot'), 'h:anchor', '2025-02-01');
    const s = await makeSeller('maker@x.co', 'Maker');
    await mkProduct(s.id, 'Old Pot', '2026-12-01', 'ARCHIVED', null);
    expect((await run(s.id)).coverageStart).toBe('2026-12-01');
  });

  it('the earliest public moment across products wins, and a draft never counts', async () => {
    const { s, sid } = await world({ listed: '2026-12-10', tracking: '2025-02-01' });
    await mkProduct(s.id, 'Draft Pot', '2025-01-01', 'DRAFT', null);
    await mkProduct(s.id, 'Later Pot', '2026-11-01', 'APPROVED', '2026-12-15'); // created early, public late: the first listing is still Base Pot
    expect((await run(sid)).coverageStart).toBe('2026-12-10');
  });

  it('period falls back to the first offered; null when none offered', async () => {
    const a = await world({ listed: '2026-12-10', tracking: '2026-12-01' }); // 13 days of history: week only
    expect((await run(a.sid, 'year')).period).toBe('week');
    expect((await run(a.sid, 'week')).period).toBe('week');
    expect((await run(a.sid)).period).toBe('week');

    await resetTestDb();
    const b = await world();
    expect((await run(b.sid, 'month')).period).toBe('month');

    await resetTestDb();
    const c = await world({ listed: '2026-12-20', tracking: '2026-12-01' }); // 3 days: nothing yet
    const r = await run(c.sid, 'week');
    expect(r.period).toBeNull();
    expect(r.current).toBeNull();
    expect(r.previous).toBeNull();
  });

  it('series has one entry per day with zeros filled in, oldest first', async () => {
    const a = await world({ listed: '2026-12-10', tracking: '2026-12-10' }); // age 13: no change
    await view(a.p, 'h:a', '2026-12-19');
    await click(a.p, 'contact_call', 'h:a', '2026-12-19');
    await likeOn(a.p, 'h:1', '2026-12-19T08:00:00Z');
    const r = await run(a.sid);
    expect(r.series).toHaveLength(7);
    expect(r.series.map(d => d.day)).toEqual(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']);
    expect(r.series[2]).toEqual({ day: '2026-12-19', visitors: 1, contacts: 1, likes: 1 });
    expect(r.series.filter(d => d.visitors + d.contacts + d.likes > 0)).toHaveLength(1);

    await resetTestDb();
    const b = await world({ listed: '2026-12-01', tracking: '2026-12-01' }); // age 22: change shows for the week
    await view(b.p, 'h:a', '2026-12-11');
    const w = await run(b.sid);
    expect(w.series).toHaveLength(14);
    expect(w.series[0].day).toBe('2026-12-10');
    expect(w.series[13].day).toBe('2026-12-23');
    expect(w.series.find(d => d.day === '2026-12-11')!.visitors).toBe(1);
  });
});

describe('sellerAnalytics() channels and best', () => {
  it('channels count per contact method, descending, zero methods omitted', async () => {
    const { sid, p, s } = await world();
    const w = await mkWorkshop(s.id, 'Yoga');
    for (const a of ['h:1', 'h:2', 'h:3']) await click(p, 'contact_call', a, '2026-12-22');
    await click(p, 'contact_email', 'h:1', '2026-12-22');
    for (const a of ['h:1', 'h:2']) await recordWorkshopEvent({ workshopId: w, type: 'contact_whatsapp', actor: a }, at('2026-12-22'));
    await click(p, 'contact', 'h:1', '2026-12-22'); // opening the options is no channel
    await click(p, 'contact_instagram', 'h:9', '2026-12-01'); // outside the week
    expect((await run(sid)).channels).toEqual([{ method: 'call', clicks: 3 }, { method: 'whatsapp', clicks: 2 }, { method: 'email', clicks: 1 }]);
  });

  it('best is the product with most contact clicks in the last 7 days, then most visitors', async () => {
    const { sid, p, s } = await world();
    const p2 = await mkProduct(s.id, 'Busy Pot');
    const p3 = await mkProduct(s.id, 'Old Hit');
    await click(p, 'contact_call', 'h:1', '2026-12-22'); await click(p, 'contact_call', 'h:2', '2026-12-22');
    await click(p2, 'contact_call', 'h:3', '2026-12-22');
    for (let i = 0; i < 10; i++) await view(p2, `h:v${i}`, '2026-12-22');
    for (const a of ['h:1', 'h:2', 'h:3', 'h:4', 'h:5']) await click(p3, 'contact_call', a, '2026-12-10'); // a lot, but not in the last 7 days
    const r = await run(sid, 'month');
    expect(r.best).toMatchObject({ id: p, kind: 'product', name: 'Base Pot', contacts: 2, windowDays: 7 });

    await click(p2, 'contact_email', 'h:6', '2026-12-21'); // now tied at 2 contacts, and Busy Pot has more visitors
    expect((await run(sid)).best).toMatchObject({ id: p2, contacts: 2, windowDays: 7 });
  });

  it('best falls back to the best workshop when the seller has no products', async () => {
    await world();
    const host = await makeSeller('host@x.co', 'Host');
    const w1 = await mkWorkshop(host.id, 'Slow Class', '2025-01-01');
    const w2 = await mkWorkshop(host.id, 'Busy Class', '2025-01-01');
    await recordWorkshopEvent({ workshopId: w1, type: 'contact_call', actor: 'h:1' }, at('2026-12-20'));
    await recordWorkshopEvent({ workshopId: w2, type: 'contact_call', actor: 'h:2' }, at('2026-12-20'));
    for (const a of ['h:3', 'h:4']) await recordWorkshopEvent({ workshopId: w2, type: 'view', actor: a }, at('2026-12-20'));
    expect((await run(host.id)).best).toMatchObject({ id: w2, kind: 'workshop', name: 'Busy Class', contacts: 1, visitors: 2, windowDays: 7 });

    const quiet = await makeSeller('quiet@x.co', 'Quiet');
    const qp = await mkProduct(quiet.id, 'Quiet Pot');
    await view(qp, 'h:1', '2026-12-01');
    expect((await run(quiet.id, 'month')).best).toBeNull();
  });
});

describe('sellerAnalytics() listings', () => {
  it('listings list every non-draft listing with zeros and are ordered by contacts then visitors', async () => {
    const { sid, p, s } = await world(); // "Base Pot"
    const p2 = await mkProduct(s.id, 'Beta Pot');
    const p3 = await mkProduct(s.id, 'Alpha Pot');
    const arch = await mkProduct(s.id, 'Archived Pot', '2025-01-01', 'ARCHIVED');
    await mkProduct(s.id, 'Draft Pot', '2025-01-01', 'DRAFT');
    const w = await mkWorkshop(s.id, 'Pottery Class');
    await mkWorkshop(s.id, 'Draft Class', '2025-01-01', 'DRAFT');
    await click(p, 'contact_call', 'h:1', '2026-12-22'); await click(p, 'contact_call', 'h:2', '2026-12-22'); await view(p, 'h:1', '2026-12-22');
    await click(p2, 'contact_call', 'h:1', '2026-12-22'); for (const a of ['h:1', 'h:2', 'h:3', 'h:4', 'h:5']) await view(p2, a, '2026-12-22');
    for (const a of ['h:1', 'h:2', 'h:3']) await recordWorkshopEvent({ workshopId: w, type: 'view', actor: a }, at('2026-12-22'));
    await likeOn(p, 'h:1', '2026-12-20T09:00:00Z');
    await recordDwell({ productId: p, page: 'product', actor: 'h:1', seconds: 60 }, at('2026-12-22'));
    await recordDwell({ productId: p, page: 'product', actor: 'h:2', seconds: 120 }, at('2026-12-22'));
    const r = await run(sid);
    expect(r.listings.map(l => l.name)).toEqual(['Base Pot', 'Beta Pot', 'Pottery Class', 'Alpha Pot', 'Archived Pot']);
    expect(r.listings[0]).toEqual({ id: p, kind: 'product', name: 'Base Pot', visitors: 1, visitorsPrev: 0, contacts: 2, likes: 1, avgSeconds: 90 });
    expect(r.listings[1]).toMatchObject({ id: p2, visitors: 5, contacts: 1, likes: 0, avgSeconds: null });
    expect(r.listings[2]).toEqual({ id: w, kind: 'workshop', name: 'Pottery Class', visitors: 3, visitorsPrev: 0, contacts: 0, likes: null, avgSeconds: null });
    expect(r.listings.slice(3)).toMatchObject([{ id: p3, visitors: 0, contacts: 0 }, { id: arch, visitors: 0, contacts: 0 }]);
  });

  it('visitorsPrev per listing is null when showChange is false, a number otherwise', async () => {
    const a = await world({ listed: '2026-12-10', tracking: '2026-12-10' });
    expect((await run(a.sid)).listings.map(l => l.visitorsPrev)).toEqual([null]);

    await resetTestDb();
    const b = await world({ listed: '2026-12-01', tracking: '2026-12-01' });
    await view(b.p, 'h:1', '2026-12-12'); await view(b.p, 'h:2', '2026-12-13'); await view(b.p, 'h:3', '2026-12-20');
    const r = await run(b.sid);
    expect(r.listings[0]).toMatchObject({ visitors: 1, visitorsPrev: 2 });
  });

  it('another seller\'s events never leak in', async () => {
    const a = await world();
    const other = await makeSeller('other@x.co', 'Other');
    const op = await mkProduct(other.id, 'Other Pot');
    await view(a.p, 'h:1', '2026-12-22'); await click(a.p, 'contact_call', 'h:1', '2026-12-22');
    for (const x of ['h:1', 'h:2', 'h:3']) await view(op, x, '2026-12-22');
    for (const x of ['h:2', 'h:3']) await click(op, 'contact_email', x, '2026-12-22');
    await likeOn(op, 'h:1', '2026-12-21T09:00:00Z');
    const mine = await run(a.sid);
    const theirs = await run(other.id);
    expect(mine.current).toEqual({ visitors: 1, contacts: 1, likes: 0, contactRate: 1 });
    expect(theirs.current).toEqual({ visitors: 3, contacts: 2, likes: 1, contactRate: 2 / 3 });
    expect(mine.channels).toEqual([{ method: 'call', clicks: 1 }]);
    expect(theirs.channels).toEqual([{ method: 'email', clicks: 2 }]);
    expect(mine.listings.map(l => l.name)).toEqual(['Base Pot']);
    expect(theirs.best).toMatchObject({ id: op });
  });
});

describe('sellerAnalytics() review cases', () => {
  it('a workshop-only seller\'s best is the workshop, with likes and avgSeconds null', async () => {
    await world();
    const host = await makeSeller('host@x.co', 'Host');
    const w = await mkWorkshop(host.id, 'Only Class');
    await recordWorkshopEvent({ workshopId: w, type: 'contact_call', actor: 'h:1' }, at('2026-12-22'));
    const r = await run(host.id);
    expect(r.best).toEqual({ id: w, kind: 'workshop', name: 'Only Class', visitors: 0, visitorsPrev: null, contacts: 1, likes: null, avgSeconds: null, windowDays: 7 });
    expect(r.listings[0]).toMatchObject({ kind: 'workshop', likes: null, avgSeconds: null });
  });

  it('best is the active workshop when the only product is idle, but a product with a contact beats a busier workshop', async () => {
    const { sid, p, s } = await world();
    const w = await mkWorkshop(s.id, 'Busy Class');
    await recordWorkshopEvent({ workshopId: w, type: 'contact_call', actor: 'h:1' }, at('2026-12-22'));
    await recordWorkshopEvent({ workshopId: w, type: 'contact_whatsapp', actor: 'h:2' }, at('2026-12-22'));
    expect((await run(sid)).best).toMatchObject({ id: w, kind: 'workshop' }); // Base Pot has no activity
    await click(p, 'contact_call', 'h:3', '2026-12-22');
    expect((await run(sid)).best).toMatchObject({ id: p, kind: 'product', contacts: 1 }); // products first
  });

  it('one visitor using two contact methods on one listing and day is one contact for the listing and for the totals', async () => {
    const { sid, p } = await world();
    await view(p, 'h:a', '2026-12-22');
    await click(p, 'contact_call', 'h:a', '2026-12-22');
    await click(p, 'contact_email', 'h:a', '2026-12-22');
    const r = await run(sid);
    expect(r.current!.contacts).toBe(1);
    expect(r.listings[0].contacts).toBe(1);
    expect(r.listings[0].contacts).toBeLessThanOrEqual(r.current!.contacts);
    expect(r.best).toMatchObject({ id: p, contacts: 1 });
    expect(r.channels).toEqual([{ method: 'call', clicks: 1 }, { method: 'email', clicks: 1 }]); // per method, as before
  });

  it('a garbage period falls back to the first offered period and never throws', async () => {
    const { sid } = await world();
    for (const bad of ['garbage', ['week'], ['garbage'], 7, null, undefined, {}, '']) {
      expect((await run(sid, bad)).period).toBe('week');
    }
  });
});
