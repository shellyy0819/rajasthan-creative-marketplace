import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));

import { GET, PUT } from '@/app/api/admin/settings/workshop-design/route';
import * as dbClient from '@/db/client';
import { DEFAULT_WORKSHOP_DESIGN, clearWorkshopDesignCache, getWorkshopDesignSetting, liveWorkshopDesign, saveWorkshopDesign } from '@/lib/workshop-design';
import { resetTestDb } from './helpers/testdb';

const as = (role: string) => authMock.mockResolvedValue({ user: { email: `${role}@x.co`, role } });
const put = (body: unknown) => PUT(new Request('http://x/api/admin/settings/workshop-design', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(async () => { await resetTestDb(); authMock.mockReset(); authMock.mockResolvedValue(null); clearWorkshopDesignCache(); vi.restoreAllMocks(); });

describe('workshop design setting', () => {
  it('starts as current', async () => {
    expect(DEFAULT_WORKSHOP_DESIGN).toBe('current');
    expect(await getWorkshopDesignSetting()).toEqual({ design: 'current' });
  });
  it('saves taped and current, rejects anything else with 400', async () => {
    expect(await saveWorkshopDesign({ design: 'taped' }, 'a@x.co')).toEqual({ design: 'taped' });
    expect(await getWorkshopDesignSetting()).toEqual({ design: 'taped' });
    expect(await saveWorkshopDesign({ design: 'current' }, 'a@x.co')).toEqual({ design: 'current' });
    expect(await getWorkshopDesignSetting()).toEqual({ design: 'current' });
    for (const bad of [{ design: 'new' }, { design: true }, {}]) await expect(saveWorkshopDesign(bad, 'a@x.co')).rejects.toMatchObject({ status: 400 });
    await expect(saveWorkshopDesign('x', 'a@x.co')).rejects.toMatchObject({ status: 400 });
  });
  it('a stored unknown value reads as current', async () => {
    const { appSettings } = await import('@/db/schema');
    await dbClient.getDb().insert(appSettings).values({ key: 'workshop_design', value: { design: 'fancy' }, updatedBy: 'x' });
    expect(await getWorkshopDesignSetting()).toEqual({ design: 'current' });
  });
  it('liveWorkshopDesign returns current when the read throws', async () => {
    await saveWorkshopDesign({ design: 'taped' }, 'a@x.co');
    clearWorkshopDesignCache();
    vi.spyOn(dbClient, 'getDb').mockImplementationOnce(() => { throw new Error('db down'); });
    expect(await liveWorkshopDesign()).toBe('current');
  });
  it('saving clears the cache', async () => {
    expect(await liveWorkshopDesign()).toBe('current');
    await saveWorkshopDesign({ design: 'taped' }, 'a@x.co');
    expect(await liveWorkshopDesign()).toBe('taped');
  });
});

describe('/api/admin/settings/workshop-design', () => {
  it('is admin only', async () => {
    expect((await GET()).status).toBe(401);
    expect((await put({ design: 'taped' })).status).toBe(401);
    for (const role of ['customer', 'seller']) {
      as(role);
      expect((await GET()).status).toBe(403);
      expect((await put({ design: 'taped' })).status).toBe(403);
    }
    expect(await getWorkshopDesignSetting()).toEqual({ design: 'current' });
    as('admin');
    const res = await put({ design: 'taped' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ design: 'taped' });
    const read = await GET();
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({ design: 'taped' });
  });
});
