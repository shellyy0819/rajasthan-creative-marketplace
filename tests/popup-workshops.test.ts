import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cat = vi.hoisted(() => ({ listWorkshops: vi.fn() }));
vi.mock('@/lib/catalog', () => cat);
import { POPUP_WORKSHOPS_TTL_MS, __resetPopupWorkshops, getPopupWorkshops } from '@/lib/popup-workshops';
import { IDEA_TILES } from '@/lib/popup-tiles';

const ws = (id: string, over: object = {}) => ({ id, title: `Title ${id}`, kind: 'workshop', mode: 'in_person', city: 'Jaipur', date: '2026-12-06', host: 'H', images: ['https://x/y.jpg'], ...over });

beforeEach(() => { cat.listWorkshops.mockReset(); __resetPopupWorkshops(); vi.useFakeTimers({ now: 1_800_000_000_000 }); });
afterEach(() => vi.useRealTimers());

describe('getPopupWorkshops', () => {
  it('asks for workshops that have not ended, and says they are on', async () => {
    cat.listWorkshops.mockResolvedValue([ws('w1')]);
    const r = await getPopupWorkshops();
    expect(cat.listWorkshops).toHaveBeenCalledTimes(1);
    expect(cat.listWorkshops).toHaveBeenCalledWith();
    expect(r.active).toBe(true);
    expect(r.tiles.map(t => t.id)).toEqual(['w1']);
  });
  it('only when none is on does it ask for ended ones, most recent first', async () => {
    cat.listWorkshops.mockResolvedValueOnce([]).mockResolvedValueOnce([ws('w9')]);
    const r = await getPopupWorkshops();
    expect(cat.listWorkshops.mock.calls).toEqual([[], [{ status: 'ended' }]]);
    expect(r.active).toBe(false);
    expect(r.tiles.map(t => [t.id, t.href])).toEqual([['w9', null]]);
  });
  it('shows the topic illustrations when nothing has a photo', async () => {
    cat.listWorkshops.mockResolvedValue([]);
    expect(await getPopupWorkshops()).toEqual({ active: false, tiles: IDEA_TILES });
  });
  it('remembers the answer for a minute, then asks again', async () => {
    cat.listWorkshops.mockResolvedValue([ws('w1')]);
    await getPopupWorkshops(); await getPopupWorkshops();
    expect(cat.listWorkshops).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(POPUP_WORKSHOPS_TTL_MS - 1); await getPopupWorkshops();
    expect(cat.listWorkshops).toHaveBeenCalledTimes(1);
    cat.listWorkshops.mockResolvedValue([ws('w2')]);
    vi.advanceTimersByTime(1);
    expect((await getPopupWorkshops()).tiles.map(t => t.id)).toEqual(['w2']);
    expect(cat.listWorkshops).toHaveBeenCalledTimes(2);
  });
  it('if the list cannot be read, says workshops are on with no tiles, and tries again next time', async () => {
    cat.listWorkshops.mockRejectedValueOnce(new Error('db down'));
    expect(await getPopupWorkshops()).toEqual({ active: true, tiles: [] });
    cat.listWorkshops.mockResolvedValue([ws('w3')]);
    expect((await getPopupWorkshops()).tiles.map(t => t.id)).toEqual(['w3']);
  });
  it('lasts exactly one minute', () => { expect(POPUP_WORKSHOPS_TTL_MS).toBe(60_000); });
});
