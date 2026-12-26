import { describe, it, expect, beforeEach } from 'vitest';
import { sql } from 'drizzle-orm';
import { emailSendRecipients, emailSends } from '@/db/schema';
import { ApiError } from '@/lib/errors';
import { istConditions, istDayStart, istMonthStart, parseTimeFilter } from '@/lib/ist-filter';
import { getTestDb, resetTestDb } from './helpers/testdb';

const q = (s: string) => new URLSearchParams(s);

describe('parseTimeFilter', () => {
  it('reads valid dates and times and ignores missing ones', () => {
    expect(parseTimeFilter(q('df=2026-12-12&dt=2026-12-13&tf=09:30&tt=18:00'))).toEqual({ df: '2026-12-12', dt: '2026-12-13', tf: '09:30', tt: '18:00' });
    expect(parseTimeFilter(q(''))).toEqual({});
  });
  it('rejects a date that is not YYYY-MM-DD and a time that is not HH:MM', () => {
    expect(() => parseTimeFilter(q('df=11-12-2026'))).toThrow(ApiError);
    expect(() => parseTimeFilter(q('dt=2026-13-01'))).toThrow(ApiError);
    expect(() => parseTimeFilter(q('tf=25:00'))).toThrow(ApiError);
    expect(() => parseTimeFilter(q('tt=9:30'))).toThrow(ApiError);
  });
});

describe('India day and month start', () => {
  it('returns the UTC instant at which the India day began', () => {
    // 19:00 UTC on 11 Dec is 00:30 on 12 Dec in India
    expect(istDayStart(new Date('2026-12-11T19:00:00Z')).toISOString()).toBe('2026-12-11T18:30:00.000Z');
    expect(istDayStart(new Date('2026-12-11T10:00:00Z')).toISOString()).toBe('2026-12-10T18:30:00.000Z');
  });
  it('returns the UTC instant at which the India month began', () => {
    expect(istMonthStart(new Date('2026-12-11T19:00:00Z')).toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(istMonthStart(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(istMonthStart(new Date('2026-11-30T19:00:00Z')).toISOString()).toBe('2026-11-30T18:30:00.000Z');
  });
});

describe('istConditions', () => {
  beforeEach(async () => {
    const db = await resetTestDb();
    const [send] = await db.insert(emailSends).values({ templateName: 'T', subject: 'S', body: 'B', audience: 'All', service: 'smtp', total: 1 }).returning();
    await db.insert(emailSendRecipients).values({ sendId: send.id, email: 'a@example.test', name: 'Asha', status: 'sent', sentAt: new Date('2026-12-11T19:00:00Z') });
  });
  const count = async (params: string) => {
    const d = await getTestDb();
    const where = istConditions(emailSendRecipients.sentAt, parseTimeFilter(q(params)));
    const rows = await d.select({ n: sql<number>`1` }).from(emailSendRecipients).where(where);
    return rows.length;
  };

  it('matches on the India date, not the UTC date', async () => {
    expect(await count('df=2026-12-12&dt=2026-12-12')).toBe(1);
    expect(await count('dt=2026-12-11')).toBe(0);
    expect(await count('df=2026-12-13')).toBe(0);
  });
  it('matches on the India time of day', async () => {
    expect(await count('tf=00:00&tt=01:00')).toBe(1);
    expect(await count('tf=12:00')).toBe(0);
  });
  it('adds no condition when nothing is filtered', () => {
    expect(istConditions(emailSendRecipients.sentAt, {})).toBeUndefined();
  });
});
