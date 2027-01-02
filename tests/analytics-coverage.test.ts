import { describe, expect, it } from 'vitest';
import { ageDays, coverageStartOf, periodFrom, periodStatuses } from '@/lib/analytics-coverage';

const today = '2026-12-23';
const by = (start: string | null, key: string) => periodStatuses(start, today).find(s => s.key === key)!;

describe('analytics coverage', () => {
  it('ageDays counts whole UTC days between two dates', () => {
    expect(ageDays('2026-12-16', today)).toBe(7);
    expect(ageDays(today, today)).toBe(0);
    expect(ageDays(null, today)).toBe(0);
  });

  it('weekly is offered at age 7 and not at age 6', () => {
    expect(by('2026-12-16', 'week').offered).toBe(true);
    const w = by('2026-12-17', 'week');
    expect(w.offered).toBe(false);
    expect(w.unlocksOn).toBe('2026-12-24');
  });

  it('change shows at 2P and not before', () => {
    expect(by('2026-12-09', 'week').showChange).toBe(true);
    const w = by('2026-12-10', 'week');
    expect(w.offered).toBe(true);
    expect(w.showChange).toBe(false);
    expect(w.changeFrom).toBe('2026-12-24');
  });

  it('each period uses its own length', () => {
    const s = periodStatuses('2026-11-23', today);
    const offered = s.filter(p => p.offered).map(p => p.key);
    expect(offered).toEqual(['week', 'month']);
    expect(s.find(p => p.key === 'quarter')!.unlocksOn).toBe('2027-02-21');
  });

  it('yearly needs 365 days', () => {
    expect(periodStatuses('2025-12-23', today).every(p => p.offered)).toBe(true);
    const s = periodStatuses('2025-12-24', today);
    expect(s.find(p => p.key === 'year')!.offered).toBe(false);
    expect(s.find(p => p.key === 'quarter')!.offered).toBe(true);
  });

  it('coverage starts at the later of first listing and tracking start', () => {
    expect(coverageStartOf('2025-01-01', '2026-09-24')).toBe('2026-09-24');
    expect(coverageStartOf('2026-09-24', '2025-01-01')).toBe('2026-09-24');
    expect(coverageStartOf(null, '2026-09-24')).toBeNull();
    expect(coverageStartOf('2026-09-24', null)).toBeNull();
  });

  it('no coverage offers nothing', () => {
    const s = periodStatuses(null, today);
    expect(s.every(p => p.offered === false)).toBe(true);
    expect(s.some(p => p.unlocksOn !== undefined)).toBe(false);
  });

  it('periodFrom takes only an offered key', () => {
    const s = periodStatuses('2026-11-23', today);
    expect(periodFrom('month', s)).toBe('month');
    expect(periodFrom('year', s)).toBe('week');
    expect(periodFrom('x', s)).toBe('week');
    expect(periodFrom(['month'], s)).toBe('month');
  });

  it('periodFrom is null when nothing is offered', () => {
    expect(periodFrom('week', periodStatuses(null, today))).toBeNull();
    expect(periodFrom(undefined, periodStatuses('2026-12-22', today))).toBeNull();
  });
});
