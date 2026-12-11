import { describe, it, expect, beforeEach, vi } from 'vitest';
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { GET, PUT } from '@/app/api/admin/settings/leads/route';
import { clearLeadKeysCache, getLeadKeys, getLeadSettings, leadCountsByKey, listLeadsAdmin, parseLeadKeys, saveLeadSettings } from '@/lib/lead-settings';
import { appSettings, leads } from '@/db/schema';
import { getTestDb, resetTestDb } from './helpers/testdb';

const as = (role: string) => authMock.mockResolvedValue({ user: { email: `${role}@x.co`, role } });
const put = (body: unknown) => PUT(new Request('http://x/api', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
beforeEach(async () => { await resetTestDb(); clearLeadKeysCache(); authMock.mockReset(); authMock.mockResolvedValue(null); });

describe('parseLeadKeys', () => {
  it('trims, drops blanks and repeats, keeps order and case', () => {
    expect(parseLeadKeys([' marketing_source ', '', 'type', 'type', 'Campaign'])).toEqual(['marketing_source', 'type', 'Campaign']);
  });
  it.each([
    [[], /at least one/i], [['', '  '], /at least one/i], ['type', /list/], [[5], /text/], [['bad key'], /not a valid key/], [['a=b'], /not a valid key/],
    [['x'.repeat(61)], /up to 60/], [Array.from({ length: 21 }, (_, i) => `k${i}`), /at most 20/],
  ])('rejects %j', (input, message) => { expect(() => parseLeadKeys(input)).toThrow(message); });
});

describe('lead settings', () => {
  it('start as marketing_source and type', async () => {
    expect(await getLeadSettings()).toEqual({ keys: ['marketing_source', 'type'] });
    expect(await getLeadKeys()).toEqual(['marketing_source', 'type']);
  });
  it('save, read back, and the in-memory copy follows at once', async () => {
    expect(await getLeadKeys()).toEqual(['marketing_source', 'type']);   // warms the cache
    await saveLeadSettings({ keys: ['campaign', 'ref'] }, 'root@x.co');
    expect(await getLeadSettings()).toEqual({ keys: ['campaign', 'ref'] });
    expect(await getLeadKeys()).toEqual(['campaign', 'ref']);
  });
  it('a damaged saved value falls back to the defaults', async () => {
    const db = await getTestDb();
    await db.insert(appSettings).values({ key: 'leads', value: { keys: 'nope' }, updatedBy: 'x' });
    expect(await getLeadSettings()).toEqual({ keys: ['marketing_source', 'type'] });
  });
});

describe('/api/admin/settings/leads', () => {
  it('is admin only', async () => {
    expect((await GET()).status).toBe(401);
    for (const role of ['customer', 'seller']) {
      as(role);
      expect((await GET()).status).toBe(403);
      expect((await put({ keys: ['a'] })).status).toBe(403);
    }
    as('admin');
    expect((await getLeadSettings()).keys).toEqual(['marketing_source', 'type']); // nothing was saved by the refused calls
  });
  it('an admin reads, saves and gets the saved list back; bad lists are 400 and change nothing', async () => {
    as('admin');
    expect(await (await GET()).json()).toEqual({ keys: ['marketing_source', 'type'] });
    const ok = await put({ keys: ['marketing_source', 'type', 'campaign'] });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ keys: ['marketing_source', 'type', 'campaign'] });
    for (const body of [{ keys: [] }, { keys: ['bad key'] }, { keys: 'x' }, {}, []]) expect((await put(body)).status).toBe(400);
    expect(await (await GET()).json()).toEqual({ keys: ['marketing_source', 'type', 'campaign'] });
  });
});

describe('the admin list', () => {
  it('lists newest first with the total, and counts leads per value of a key', async () => {
    const db = await getTestDb();
    const add = (n: number, params: Record<string, string>, path = '/') => db.insert(leads).values({ path, params, actor: `a${n}`, dedupeKey: `k${n}`, createdAt: new Date(2026, 11, n) });
    await add(1, { marketing_source: 'insta', type: 'friend' });
    await add(2, { marketing_source: 'insta' }, '/workshops');
    await add(3, { marketing_source: 'facebook', type: 'friend' }, '/products/x');
    const { rows, total } = await listLeadsAdmin();
    expect(total).toBe(3);
    expect(rows.map(r => r.path)).toEqual(['/products/x', '/workshops', '/']);
    expect(rows[0].params).toEqual({ marketing_source: 'facebook', type: 'friend' });
    expect(await leadCountsByKey(['marketing_source', 'type', 'nothing'])).toEqual({
      marketing_source: [{ value: 'insta', count: 2 }, { value: 'facebook', count: 1 }],
      type: [{ value: 'friend', count: 2 }],
      nothing: [],
    });
  });
});
