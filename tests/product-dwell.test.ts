import { describe, it, expect, beforeEach, vi } from 'vitest';
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
import { POST as eventsPost } from '@/app/api/events/route';
import { resetLimitersForTests } from '@/lib/engagement-limits';
import { dwellByProduct, formatDuration, MAX_DAY_SECONDS, MAX_REPORT_SECONDS, recordDwell } from '@/lib/dwell';
import { productDwell } from '@/db/schema';
import { getTestDb, resetTestDb } from './helpers/testdb';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const H = { 'content-type': 'application/json', 'user-agent': BROWSER, 'x-forwarded-for': '1.2.3.4' };
const post = (body: unknown, headers: Record<string, string> = H) =>
  eventsPost(new Request('http://x/api/events', { method: 'POST', headers, body: JSON.stringify(body) }));
const dwell = (extra: Record<string, unknown> = {}) => ({ type: 'dwell', productId: 'p1', page: 'product', seconds: 30, ...extra });
const rows = async () => (await getTestDb()).select().from(productDwell);

beforeEach(async () => { authMock.mockReset(); authMock.mockResolvedValue(null); resetLimitersForTests(); await resetTestDb(); });

describe('recordDwell', () => {
  it('adds a visitor\'s seconds and visits up across the day', async () => {
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 30 });
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 12.9 });
    const [r] = await rows();
    expect(r).toMatchObject({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 42, visits: 2 });
  });
  it('clips one report, caps a visitor\'s day, and ignores nonsense', async () => {
    expect(await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 99999 })).toBe('recorded');
    expect((await rows())[0].seconds).toBe(MAX_REPORT_SECONDS);
    for (let i = 0; i < 6; i++) await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: MAX_REPORT_SECONDS });
    expect((await rows())[0].seconds).toBe(MAX_DAY_SECONDS);
    for (const seconds of [0, -5, 0.4, NaN]) expect(await recordDwell({ productId: 'p1', page: 'product', actor: 'h:b', seconds })).toBe('ignored');
    expect(await rows()).toHaveLength(1);
  });
  it('ignores unknown and unpublished products', async () => {
    expect(await recordDwell({ productId: 'p999', page: 'product', actor: 'h:a', seconds: 20 })).toBe('ignored');
    expect(await rows()).toHaveLength(0);
  });
});

describe('dwellByProduct', () => {
  it('counts visitors, visits and the average per visitor, only inside the window', async () => {
    const now = new Date('2026-12-08T10:00:00Z');
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 60 }, now);
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 30 }, now);
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:b', seconds: 30 }, now);
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:c', seconds: 500 }, new Date('2026-11-01T10:00:00Z'));
    const m = await dwellByProduct({ days: 7, now });
    expect(m.get('p1')?.product).toEqual({ visitors: 2, visits: 3, totalSeconds: 120, avgSeconds: 60 });
    expect(m.get('p2')).toBeUndefined();
  });
});

describe('formatDuration', () => {
  it('reads like a table cell', () => {
    expect([0, 45, 60, 185, 3725].map(formatDuration)).toEqual(['0s', '45s', '1m 00s', '3m 05s', '1h 02m']);
  });
});

describe('POST /api/events type=dwell', () => {
  it('records a visitor\'s time on a product', async () => {
    expect((await post(dwell())).status).toBe(204);
    expect(await rows()).toHaveLength(1);
  });
  it('does not record a logged-in admin, a seller or customer still counts', async () => {
    authMock.mockResolvedValue({ user: { email: 'a@x.co', role: 'admin' } });
    expect((await post(dwell())).status).toBe(204);
    expect(await rows()).toHaveLength(0);
    authMock.mockResolvedValue({ user: { email: 's@x.co', role: 'customer' } });
    await post(dwell());
    expect(await rows()).toHaveLength(1);
  });
  it('a forged X-Forwarded-For prefix does not make a new visitor: only the address our proxy saw counts', async () => {
    await post(dwell(), { ...H, 'x-forwarded-for': '9.9.9.9, 1.2.3.4' });
    await post(dwell(), { ...H, 'x-forwarded-for': '8.8.8.8, 7.7.7.7, 1.2.3.4' });
    const r = await rows();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ seconds: 60, visits: 2 });
  });
  it('one address is one visitor however many User-Agents it claims', async () => {
    for (let i = 0; i < 6; i++) await post(dwell(), { ...H, 'user-agent': `Mozilla/5.0 (X11; Linux) Fake/${i} Safari/605.1.15` });
    const r = await rows();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ seconds: 180, visits: 6 });
  });
  it('limits reports per proxy-seen address, whatever the caller writes first in X-Forwarded-For', async () => {
    let last = 204;
    for (let i = 0; i < 31; i++) last = (await post(dwell(), { ...H, 'x-forwarded-for': `10.0.0.${i}, 1.2.3.4` })).status;
    expect(last).toBe(429);
  });
  it('does not record a deactivated account (its session can still say admin)', async () => {
    authMock.mockResolvedValue({ user: { email: 'a@x.co', role: 'admin', active: false } });
    await post(dwell());
    expect(await rows()).toHaveLength(0);
  });
  it('does not record bots', async () => {
    expect((await post(dwell(), { ...H, 'user-agent': 'Googlebot/2.1' })).status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });
  it('rejects a bad product id, page or seconds', async () => {
    expect((await post(dwell({ productId: 'x' }))).status).toBe(400);
    expect((await post(dwell({ page: 'artist' }))).status).toBe(400);
    for (const seconds of [0, -1, '30', null]) expect((await post(dwell({ seconds }))).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });
});
