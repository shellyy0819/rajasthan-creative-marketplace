import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));

import { revalidatePath, revalidateTag } from 'next/cache';
import { GET, PUT } from '@/app/api/admin/settings/christmas-finds/route';
import { listProducts } from '@/lib/catalog';
import { getChristmasFindIds, MAX_CHRISTMAS_FINDS } from '@/lib/christmas-finds';
import { resetTestDb } from './helpers/testdb';

process.env.NEXTAUTH_SECRET = 'test-secret';
const as = (role: string) => authMock.mockResolvedValue({ user: { email: `${role}@x.co`, role } });
const put = (body: unknown, raw = false) => PUT(new Request('http://x/api', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: raw ? (body as string) : JSON.stringify(body) }));
beforeEach(async () => { await resetTestDb(); authMock.mockReset(); authMock.mockResolvedValue(null); vi.mocked(revalidateTag).mockClear(); vi.mocked(revalidatePath).mockClear(); });
const published = async () => (await listProducts()).map(p => p.id);

describe('/api/admin/settings/christmas-finds', () => {
  it('is admin only, and a refused save changes nothing', async () => {
    const [a] = await published();
    expect((await GET()).status).toBe(401);
    expect((await put({ ids: [a] })).status).toBe(401);
    for (const role of ['customer', 'seller']) { as(role); expect((await GET()).status).toBe(403); expect((await put({ ids: [a] })).status).toBe(403); }
    expect(await getChristmasFindIds()).toEqual([]);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('starts empty, saves in the order sent, and answers with the picked products only as id, name, category and price', async () => {
    as('admin');
    expect(await (await GET()).json()).toEqual({ products: [], max: MAX_CHRISTMAS_FINDS });
    const [a, b] = await published();
    const res = await put({ ids: [b, a] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.max).toBe(24);
    expect(body.products.map((p: { id: string }) => p.id)).toEqual([b, a]);
    expect(Object.keys(body.products[0]).sort()).toEqual(['category', 'id', 'name', 'pricePaise']);
    expect((await (await GET()).json()).products.map((p: { id: string }) => p.id)).toEqual([b, a]);
  });

  it('a save clears the home list and the page cache', async () => {
    as('admin');
    const [a] = await published();
    await put({ ids: [a] });
    expect(revalidateTag).toHaveBeenCalledWith('christmas-finds', { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('refuses a bad body with a 400, saves nothing and clears nothing', async () => {
    as('admin');
    const [a] = await published();
    await put({ ids: [a] });
    vi.mocked(revalidateTag).mockClear();
    const tooMany = Array.from({ length: MAX_CHRISTMAS_FINDS + 1 }, (_, i) => `x${i}`);
    const bodies: [unknown, boolean?][] = [['not json', true], [{}], [{ ids: 'p1' }], [{ ids: [a, a] }], [{ ids: ['p999'] }], [{ ids: tooMany }]];
    for (const [body, raw] of bodies) {
      expect((await put(body, raw)).status, JSON.stringify(body)).toBe(400);
      expect(await getChristmasFindIds()).toEqual([a]);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
