import { describe, it, expect, beforeEach, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));

import { revalidatePath, revalidateTag } from 'next/cache';
import { GET, POST } from '@/app/api/admin/settings/christmas-paintings/route';
import { getPaintingsVersion, PAINTINGS_TAG } from '@/lib/christmas-cache';
import { resetTestDb } from './helpers/testdb';

process.env.NEXTAUTH_SECRET = 'test-secret';
const as = (role: string) => authMock.mockResolvedValue({ user: { email: `${role}@x.co`, role } });
beforeEach(async () => { await resetTestDb(); authMock.mockReset(); authMock.mockResolvedValue(null); vi.mocked(revalidateTag).mockClear(); vi.mocked(revalidatePath).mockClear(); });

describe('/api/admin/settings/christmas-paintings', () => {
  it('is admin only, and a refused call changes nothing', async () => {
    expect((await GET()).status).toBe(401);
    expect((await POST()).status).toBe(401);
    for (const role of ['customer', 'seller']) { as(role); expect((await GET()).status).toBe(403); expect((await POST()).status).toBe(403); }
    expect(await getPaintingsVersion()).toBe(0);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
  it('starts at 0, each refresh adds one, and it clears the saved list and the home page', async () => {
    as('admin');
    expect(await (await GET()).json()).toEqual({ version: 0 });
    expect(await (await POST()).json()).toEqual({ version: 1 });
    expect(await (await POST()).json()).toEqual({ version: 2 });
    expect(await (await GET()).json()).toEqual({ version: 2 });
    expect(revalidateTag).toHaveBeenCalledWith(PAINTINGS_TAG, { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });
  it('two refreshes at once both count', async () => {
    as('admin');
    await Promise.all([POST(), POST(), POST()]);
    expect(await getPaintingsVersion()).toBe(3);
  });
});
