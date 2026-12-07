import { describe, expect, it } from 'vitest';
import { KIND_ASKED, needsPassOn, summarizeByWorkshop, type RepeatRequest } from '@/lib/repeat-requests-shared';

const row = (over: Partial<RepeatRequest> = {}): RepeatRequest => ({
  id: 'r1', createdAt: '2026-12-01T10:00:00.000Z', workshopId: 'w1', workshopTitle: 'Tray painting', kind: 'again',
  name: 'Maya', email: 'maya@example.com', message: null, mailState: 'sent', closedAt: null, ...over,
});

describe('needsPassOn', () => {
  it('is false when the host got the mail', () => { expect(needsPassOn(row({ mailState: 'sent' }))).toBe(false); });
  it('is true when only the team got it', () => { expect(needsPassOn(row({ mailState: 'sent_to_team' }))).toBe(true); });
  it('is true when no mail went out', () => { expect(needsPassOn(row({ mailState: 'not_sent' }))).toBe(true); });
  it('is false once an admin closed it', () => { expect(needsPassOn(row({ mailState: 'not_sent', closedAt: '2026-12-02T00:00:00.000Z' }))).toBe(false); });
});

describe('KIND_ASKED', () => {
  it('uses the words the dialog shows', () => {
    expect(KIND_ASKED.again).toBe('Run it again');
    expect(KIND_ASKED.next).toBe('When is the next one?');
  });
});

describe('summarizeByWorkshop', () => {
  it('counts each choice per workshop, skips closed rows and orders by total then latest', () => {
    const out = summarizeByWorkshop([
      row({ id: 'a', workshopId: 'w1', kind: 'again', createdAt: '2026-12-01T10:00:00.000Z' }),
      row({ id: 'b', workshopId: 'w1', kind: 'next', createdAt: '2026-12-05T10:00:00.000Z' }),
      row({ id: 'c', workshopId: 'w2', workshopTitle: 'Block printing', kind: 'again', createdAt: '2026-12-03T10:00:00.000Z' }),
      row({ id: 'd', workshopId: 'w2', workshopTitle: 'Block printing', kind: 'again', closedAt: '2026-12-04T00:00:00.000Z' }),
      row({ id: 'e', workshopId: 'w3', workshopTitle: 'Pottery', kind: 'next', createdAt: '2026-12-06T10:00:00.000Z' }),
    ]);
    expect(out).toEqual([
      { workshopId: 'w1', workshopTitle: 'Tray painting', again: 1, next: 1, latest: '2026-12-05T10:00:00.000Z' },
      { workshopId: 'w3', workshopTitle: 'Pottery', again: 0, next: 1, latest: '2026-12-06T10:00:00.000Z' },
      { workshopId: 'w2', workshopTitle: 'Block printing', again: 1, next: 0, latest: '2026-12-03T10:00:00.000Z' },
    ]);
  });
});
