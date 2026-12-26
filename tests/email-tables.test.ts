import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { emailSendRecipients, emailSends, emailTemplates, emailUnsubscribes } from '@/db/schema';
import { getTestDb, giveRole, resetTestDb } from './helpers/testdb';

let seeded: { name: string; subject: string; bannerUrl: string | null; body: string }[] = [];
beforeAll(async () => {
  const db = await getTestDb(); // fresh from migrate: no truncate yet
  seeded = await db.select().from(emailTemplates).orderBy(asc(emailTemplates.name));
});
beforeEach(async () => { await resetTestDb(); });

const makeSend = async (templateId: string | null = null) => {
  const db = await getTestDb();
  const [s] = await db.insert(emailSends).values({ templateId, templateName: 'Hello', subject: 'Hi', body: 'Body', audience: 'All sellers', service: 'resend', total: 1 }).returning();
  return s;
};

describe('seed templates', () => {
  it('migration seeds the three templates with the right banner and the seller_name placeholder', () => {
    expect(seeded.map(t => t.name)).toEqual(['Christmas Vibe invite', 'Onboarding steps', 'Seller follow-up']);
    const by = Object.fromEntries(seeded.map(t => [t.name, t]));
    expect(by['Christmas Vibe invite'].bannerUrl).toBe('https://craftofy.online/emails/christmas-vibe-banner.gif');
    expect(by['Onboarding steps'].bannerUrl).toBeNull();
    expect(by['Seller follow-up'].bannerUrl).toBeNull();
    for (const t of seeded) {
      expect(t.subject.length).toBeGreaterThan(0);
      expect(t.body).toContain('{{seller_name}}');
      expect(t.body).toContain('## ');
    }
    expect(by['Christmas Vibe invite'].body).toContain('\n- ');
    expect(by['Christmas Vibe invite'].subject).toBe('Craftofy Christmas Vibe: list your handmade gifts, zero commission');
  });
});

describe('email tables', () => {
  it('rejects a recipient status outside pending, sent, failed', async () => {
    const db = await getTestDb();
    const s = await makeSend();
    await expect(db.insert(emailSendRecipients).values({ sendId: s.id, email: 'a@example.test', name: 'Asha', status: 'queued' })).rejects.toThrow();
    const [ok] = await db.insert(emailSendRecipients).values({ sendId: s.id, email: 'a@example.test', name: 'Asha' }).returning();
    expect(ok.status).toBe('pending');
    expect(ok.attempts).toBe(0);
  });

  it('rejects a service other than resend or smtp', async () => {
    const db = await getTestDb();
    await expect(db.insert(emailSends).values({ templateName: 'T', subject: 'S', body: 'B', audience: 'All', service: 'sendgrid', total: 0 })).rejects.toThrow();
  });

  it('allows one recipient row per seller in a send', async () => {
    const db = await getTestDb();
    const u = await giveRole('seller1@example.test', 'seller');
    const s = await makeSend();
    await db.insert(emailSendRecipients).values({ sendId: s.id, userId: u.id, email: 'seller1@example.test', name: 'Asha' });
    await expect(db.insert(emailSendRecipients).values({ sendId: s.id, userId: u.id, email: 'seller1@example.test', name: 'Asha' })).rejects.toThrow();
  });

  it('deleting a send removes its recipients', async () => {
    const db = await getTestDb();
    const s = await makeSend();
    await db.insert(emailSendRecipients).values({ sendId: s.id, email: 'a@example.test', name: 'Asha' });
    await db.delete(emailSends).where(eq(emailSends.id, s.id));
    expect(await db.select().from(emailSendRecipients)).toHaveLength(0);
  });

  it('deleting a template keeps the send but clears its templateId', async () => {
    const db = await getTestDb();
    const [t] = await db.insert(emailTemplates).values({ name: 'Mine', subject: 'S', body: 'B' }).returning();
    const s = await makeSend(t.id);
    await db.delete(emailTemplates).where(eq(emailTemplates.id, t.id));
    const [after] = await db.select().from(emailSends).where(eq(emailSends.id, s.id));
    expect(after.templateId).toBeNull();
    expect(after.templateName).toBe('Hello');
  });

  it('deleting a user keeps the recipient row but clears userId, and removes their unsubscribe row', async () => {
    const db = await getTestDb();
    const { users } = await import('@/db/schema');
    const u = await giveRole('seller2@example.test', 'seller');
    const s = await makeSend();
    await db.insert(emailSendRecipients).values({ sendId: s.id, userId: u.id, email: 'seller2@example.test', name: 'Bela' });
    await db.insert(emailUnsubscribes).values({ userId: u.id, token: 'tok-1' });
    await db.delete(users).where(eq(users.id, u.id));
    const [r] = await db.select().from(emailSendRecipients);
    expect(r.userId).toBeNull();
    expect(await db.select().from(emailUnsubscribes)).toHaveLength(0);
  });

  it('keeps unsubscribe tokens unique', async () => {
    const db = await getTestDb();
    const a = await giveRole('a1@example.test', 'seller'), b = await giveRole('b1@example.test', 'seller');
    await db.insert(emailUnsubscribes).values({ userId: a.id, token: 'same' });
    await expect(db.insert(emailUnsubscribes).values({ userId: b.id, token: 'same' })).rejects.toThrow();
  });
});
