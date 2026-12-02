import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cat = vi.hoisted(() => ({ listWorkshops: vi.fn() }));
vi.mock('@/lib/catalog', () => cat);
import { ACTIVE_TTL_MS, __resetActiveWorkshops, hasActiveWorkshops } from '@/lib/workshops-active';

beforeEach(() => { cat.listWorkshops.mockReset(); __resetActiveWorkshops(); vi.useFakeTimers({ now: 1_800_000_000_000 }); });
afterEach(() => vi.useRealTimers());

describe('hasActiveWorkshops', () => {
  it('is true when at least one listing has not ended', async () => {
    cat.listWorkshops.mockResolvedValue([{ id: 'w1' }]);
    expect(await hasActiveWorkshops()).toBe(true);
  });
  it('is false when nothing is listed', async () => {
    cat.listWorkshops.mockResolvedValue([]);
    expect(await hasActiveWorkshops()).toBe(false);
  });
  it('asks for the same list the workshops page shows by default (approved, not ended)', async () => {
    cat.listWorkshops.mockResolvedValue([]);
    await hasActiveWorkshops();
    expect(cat.listWorkshops).toHaveBeenCalledWith();
  });
  it('remembers the answer for a minute, then asks again', async () => {
    cat.listWorkshops.mockResolvedValue([]);
    await hasActiveWorkshops(); await hasActiveWorkshops();
    expect(cat.listWorkshops).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(ACTIVE_TTL_MS - 1); await hasActiveWorkshops();
    expect(cat.listWorkshops).toHaveBeenCalledTimes(1);
    cat.listWorkshops.mockResolvedValue([{ id: 'w2' }]);
    vi.advanceTimersByTime(1);
    expect(await hasActiveWorkshops()).toBe(true);
    expect(cat.listWorkshops).toHaveBeenCalledTimes(2);
  });
  it('if the list cannot be read, answers true (the usual order) and tries again next time', async () => {
    cat.listWorkshops.mockRejectedValueOnce(new Error('db down'));
    expect(await hasActiveWorkshops()).toBe(true);
    cat.listWorkshops.mockResolvedValue([]);
    expect(await hasActiveWorkshops()).toBe(false);
  });
  it('lasts exactly one minute', () => { expect(ACTIVE_TTL_MS).toBe(60_000); });
});
