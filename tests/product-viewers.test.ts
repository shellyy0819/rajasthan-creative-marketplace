import { describe, it, expect, beforeEach, vi } from 'vitest';
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
import { eq } from 'drizzle-orm';
import { POST as eventsPost } from '@/app/api/events/route';
import { GET as viewersGet } from '@/app/api/viewers/route';
import { resetLimitersForTests } from '@/lib/engagement-limits';
import { recordViewing, viewersNow } from '@/lib/viewers';
import { VIEWERS_HOT_AFTER, VIEWING_WINDOW_MS } from '@/lib/viewers-shared';
import { productViewers, products } from '@/db/schema';
import { getTestDb, resetTestDb } from './helpers/testdb';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const H = { 'content-type': 'application/json', 'user-agent': BROWSER, 'x-forwarded-for': '1.2.3.4' };
const beat = (body: unknown = { type: 'viewing', productId: 'p1' }, headers: Record<string, string> = H) =>
  eventsPost(new Request('http://x/api/events', { method: 'POST', headers, body: JSON.stringify(body) }));
const ask = (ids: string) => viewersGet(new Request(`http://x/api/viewers?ids=${ids}`, { headers: { 'x-forwarded-for': '1.2.3.4' } }));
const rows = async () => (await getTestDb()).select().from(productViewers);
const crowd = async (n: number, productId = 'p1', now = new Date()) => { for (let i = 0; i < n; i++) await recordViewing({ productId, actor: `h:${i}` }, now); };

beforeEach(async () => { authMock.mockReset(); authMock.mockResolvedValue(null); resetLimitersForTests(); await resetTestDb(); });

describe('recordViewing and viewersNow', () => {
  it('one visitor is one row however often they beat', async () => {
    await recordViewing({ productId: 'p1', actor: 'h:a' });
    await recordViewing({ productId: 'p1', actor: 'h:a' });
    expect(await rows()).toHaveLength(1);
  });
  it('says nothing until MORE than five are looking: exactly five is still quiet', async () => {
    const now = new Date('2026-12-09T10:00:00Z');
    await crowd(VIEWERS_HOT_AFTER, 'p1', now);
    expect(await viewersNow(['p1'], now)).toEqual({});
    await recordViewing({ productId: 'p1', actor: 'h:extra' }, now);
    expect(await viewersNow(['p1'], now)).toEqual({ p1: VIEWERS_HOT_AFTER + 1 });
  });
  it('a visitor who stopped beating drops out after the window', async () => {
    const t0 = new Date('2026-12-09T10:00:00Z');
    await crowd(6, 'p1', t0);
    expect(await viewersNow(['p1'], new Date(t0.getTime() + VIEWING_WINDOW_MS - 1))).toEqual({ p1: 6 });
    expect(await viewersNow(['p1'], new Date(t0.getTime() + VIEWING_WINDOW_MS + 1))).toEqual({});
  });
  it('counts each product on its own and answers only for the ones asked about', async () => {
    const now = new Date();
    await crowd(7, 'p1', now);
    await crowd(6, 'p2', now);
    expect(await viewersNow(['p1'], now)).toEqual({ p1: 7 });
    expect(await viewersNow(['p1', 'p2'], now)).toEqual({ p1: 7, p2: 6 });
    expect(await viewersNow([], now)).toEqual({});
  });
  it('ignores unknown products, and an unpublished product is never named', async () => {
    expect(await recordViewing({ productId: 'p999', actor: 'h:a' })).toBe('ignored');
    expect(await rows()).toHaveLength(0);
    const now = new Date();
    await crowd(6, 'p1', now);
    await (await getTestDb()).update(products).set({ status: 'ARCHIVED' }).where(eq(products.id, 'p1'));
    expect(await viewersNow(['p1'], now)).toEqual({});
    expect(await recordViewing({ productId: 'p1', actor: 'h:new' })).toBe('ignored');
  });
  it('sweeps this product\'s long-gone rows on the next beat', async () => {
    const t0 = new Date('2026-12-09T10:00:00Z');
    await recordViewing({ productId: 'p1', actor: 'h:old' }, t0);
    await recordViewing({ productId: 'p1', actor: 'h:new' }, new Date(t0.getTime() + 60 * 60_000));
    expect((await rows()).map(r => r.actor)).toEqual(['h:new']);
  });
});

describe('POST /api/events type=viewing', () => {
  it('records a visitor looking at a product', async () => {
    expect((await beat()).status).toBe(204);
    expect(await rows()).toHaveLength(1);
  });
  it('does not count a logged-in admin; a seller or customer still counts', async () => {
    authMock.mockResolvedValue({ user: { email: 'a@x.co', role: 'admin' } });
    expect((await beat()).status).toBe(204);
    expect(await rows()).toHaveLength(0);
    authMock.mockResolvedValue({ user: { email: 's@x.co', role: 'customer' } });
    await beat();
    expect(await rows()).toHaveLength(1);
  });
  it('does not count bots or a deactivated account', async () => {
    expect((await beat(undefined, { ...H, 'user-agent': 'Googlebot/2.1' })).status).toBe(204);
    authMock.mockResolvedValue({ user: { email: 'a@x.co', role: 'customer', active: false } });
    await beat();
    expect(await rows()).toHaveLength(0);
  });
  it('a forged X-Forwarded-For prefix does not make a new viewer: only the address our proxy saw counts', async () => {
    for (const xff of ['9.9.9.9, 1.2.3.4', '8.8.8.8, 7.7.7.7, 1.2.3.4', '1.2.3.4']) await beat(undefined, { ...H, 'x-forwarded-for': xff });
    expect(await rows()).toHaveLength(1);
  });
  it('one address is one viewer however many User-Agents it claims', async () => {
    for (let i = 0; i < 8; i++) await beat(undefined, { ...H, 'user-agent': `Mozilla/5.0 (X11; Linux) Fake/${i} Safari/605.1.15` });
    expect(await rows()).toHaveLength(1);
  });
  it('different proxy-seen addresses are different viewers', async () => {
    for (let i = 0; i < 6; i++) await beat(undefined, { ...H, 'x-forwarded-for': `203.0.113.${i}` });
    expect(await rows()).toHaveLength(6);
    expect(await viewersNow(['p1'])).toEqual({ p1: 6 });
  });
  it('limits beats per proxy-seen address', async () => {
    let last = 204;
    for (let i = 0; i < 61; i++) last = (await beat(undefined, { ...H, 'x-forwarded-for': `10.0.0.${i}, 1.2.3.4` })).status;
    expect(last).toBe(429);
  });
  it('rejects a bad product id', async () => {
    expect((await beat({ type: 'viewing', productId: 'x' })).status).toBe(400);
    expect((await beat({ type: 'viewing' })).status).toBe(400);
  });
});

describe('GET /api/viewers', () => {
  it('is public and names only products with more than five viewers', async () => {
    await crowd(6, 'p1');
    await crowd(3, 'p2');
    const res = await ask('p1,p2');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ counts: { p1: 6 } });
  });
  it('drops ids that are not product ids and caps how many it answers for', async () => {
    await crowd(6, 'p1');
    expect(await (await ask('p1,drop table,../x,p1')).json()).toEqual({ counts: { p1: 6 } });
    expect(await (await ask('')).json()).toEqual({ counts: {} });
  });
  it('is limited per address', async () => {
    let last = 200;
    for (let i = 0; i < 31; i++) last = (await ask('p1')).status;
    expect(last).toBe(429);
  });
});
