import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getTestDb, giveRole, resetTestDb } from './helpers/testdb';
import { userArchive, users } from '@/db/schema';

beforeAll(async () => { await getTestDb(); }, 30_000);
beforeEach(async () => { await resetTestDb(); });

describe('user_archive table', () => {
  it('stores a backup row for a user id that has no users row', async () => {
    const db = await getTestDb();
    const userId = randomUUID();
    await db.insert(userArchive).values({ userId, email: 'gone@x.co', reason: 'deleted', snapshot: { user: { id: userId }, roles: [] } });
    const [row] = await db.select().from(userArchive).where(eq(userArchive.userId, userId));
    expect(row.email).toBe('gone@x.co');
    expect(row.googleSub).toBeNull();
    expect(row.archivedBy).toBeNull();
    expect(row.snapshot).toEqual({ user: { id: userId }, roles: [] });
    expect(row.createdAt).toBeInstanceOf(Date);
  });

  it('rejects a reason that is not deactivated, deleted or email_changed', async () => {
    const db = await getTestDb();
    await expect(db.insert(userArchive).values({ userId: randomUUID(), email: 'a@x.co', reason: 'restored', snapshot: {} })).rejects.toThrow();
    for (const reason of ['deactivated', 'deleted', 'email_changed']) {
      await db.insert(userArchive).values({ userId: randomUUID(), email: 'a@x.co', reason, snapshot: {} });
    }
  });
});

describe('users.deleted_at', () => {
  it('is null for a seeded user', async () => {
    const db = await getTestDb();
    await giveRole('seller@x.co', 'seller');
    const rows = await db.select().from(users);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.deletedAt).toBeNull();
  });
});
