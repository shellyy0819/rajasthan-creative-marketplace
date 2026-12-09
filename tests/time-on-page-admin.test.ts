import { describe, it, expect, beforeEach, vi } from 'vitest';
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { GET as listRoute } from '@/app/api/admin/products/route';
import { GET as oneRoute } from '@/app/api/admin/products/[id]/route';
import { getProductForAdmin, listProductsForAdmin, scopeFor } from '@/lib/admin-posts';
import { createProduct } from '@/lib/admin';
import { recordDwell, dwellByProduct } from '@/lib/dwell';
import { admin } from './helpers/actors';
import { makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';

const req = () => new Request('http://x/api/admin/products');
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
let mine: string;
beforeEach(async () => {
  authMock.mockReset(); authMock.mockResolvedValue(null); await resetTestDb();
  const s = await makeSeller('maker@x.co', 'Maker One');
  mine = (await createProduct({ name: 'Mine', category: 'Accessories', cityRef: cityRef('Jaipur'), pricePaise: 100, description: 'd', stock: 1, status: 'APPROVED', sellerId: s.id }, admin)).id; // only an admin publishes
  await recordDwell({ productId: mine, page: 'product', actor: 'h:a', seconds: 90 });
  await recordDwell({ productId: mine, page: 'product', actor: 'h:b', seconds: 30 });
});

describe('dwellByProduct without a window', () => {
  it('counts all time, not just a recent window', async () => {
    await recordDwell({ productId: mine, page: 'product', actor: 'h:old', seconds: 60 }, new Date('2026-01-05T10:00:00Z'));
    expect((await dwellByProduct({ days: 7 })).get(mine)?.product?.visitors).toBe(2);
    expect((await dwellByProduct()).get(mine)?.product).toMatchObject({ visitors: 3, totalSeconds: 180 });
  });
});

describe('time on a product in the admin product list', () => {
  it('is on every product the admin lists, and on the single product', async () => {
    const all = await listProductsForAdmin({}, scopeFor({ email: 'root@x.co', role: 'admin' }));
    expect(all.find(p => p.id === mine)?.timeOnPage).toEqual({ visitors: 2, visits: 2, totalSeconds: 120, avgSeconds: 60 });
    expect(all.find(p => p.id === 'p1')?.timeOnPage).toBeUndefined();
    expect((await getProductForAdmin(mine, {})).timeOnPage?.visitors).toBe(2);
  });
  it('is never in what a seller gets, in the library or over the API, even for their own product', async () => {
    const scope = scopeFor({ email: 'maker@x.co', role: 'seller' });
    expect((await listProductsForAdmin({}, scope)).every(p => !('timeOnPage' in p))).toBe(true);
    expect('timeOnPage' in (await getProductForAdmin(mine, scope))).toBe(false);
    authMock.mockResolvedValue({ user: { email: 'maker@x.co', role: 'seller' } });
    const list = await listRoute(req());
    expect(list.status).toBe(200);
    expect(JSON.stringify(await list.json())).not.toContain('timeOnPage');
    const one = await oneRoute(req(), ctx(mine));
    expect(JSON.stringify(await one.json())).not.toContain('timeOnPage');
  });
  it('is in the API for an admin', async () => {
    authMock.mockResolvedValue({ user: { email: 'root@x.co', role: 'admin' } });
    const body = await (await listRoute(req())).json();
    expect(body.find((p: { id: string }) => p.id === mine).timeOnPage.avgSeconds).toBe(60);
  });
});
