// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedPhotoCount, loadPhoto, prefetchPhoto, setCacheVersion } from '../src/components/christmas/photo-cache';

// A stand-in for the browser's Image: it "loads" a moment after its address is set, and counts how many were made.
const made: FakeImage[] = [];
class FakeImage {
  onload: (() => void) | null = null; onerror: (() => void) | null = null; crossOrigin: string | null = null; _src = '';
  constructor() { made.push(this); }
  set src(v: string) { this._src = v; }
  finish() { this.onload?.(); }
  fail() { this.onerror?.(); }
}
let run = 0;
beforeEach(() => { made.length = 0; vi.stubGlobal('Image', FakeImage); setCacheVersion(`start-${++run}`); });   // a fresh version each test: nothing is left over from the one before

describe('the Christmas room remembers photos it has loaded', () => {
  it('loads a photo once; the next ask gets it at once, marked warm', () => {
    const got: boolean[] = [];
    loadPhoto('/a.jpg', false, (_i, warm) => got.push(warm));
    expect(got).toEqual([]);                      // still loading
    made[0].finish();
    expect(got).toEqual([false]);
    loadPhoto('/a.jpg', false, (_i, warm) => got.push(warm));
    expect(got).toEqual([false, true]);           // answered on the spot, no second request
    expect(made).toHaveLength(1);
  });
  it('keeps an anonymous (logo) request apart from a plain one for the same address, and asks for CORS only when told to', () => {
    loadPhoto('/x.jpg', true, () => {}); loadPhoto('/x.jpg', false, () => {});
    expect(made).toHaveLength(2);
    expect(made.map(m => m.crossOrigin)).toEqual(['anonymous', null]);
  });
  it('a new version empties the cache; the same version keeps it', () => {
    loadPhoto('/a.jpg', false, () => {}); made[0].finish();
    setCacheVersion(`start-${run}`);                  // the version it was filled under: kept
    expect(cachedPhotoCount()).toBe(1);
    setCacheVersion('after-refresh');
    expect(cachedPhotoCount()).toBe(0);
    const warm: boolean[] = [];
    loadPhoto('/a.jpg', false, (_i, w) => warm.push(w));
    expect(made).toHaveLength(2);                 // fetched again
    made[1].finish();
    expect(warm).toEqual([false]);
  });
  it('is bounded: the least recently used photos go first', () => {
    for (let i = 0; i < 70; i++) { loadPhoto(`/p${i}.jpg`, false, () => {}); made[i].finish(); }
    expect(cachedPhotoCount()).toBe(64);
    const warm: boolean[] = [];
    loadPhoto('/p0.jpg', false, (_i, w) => warm.push(w));       // evicted: loads again
    loadPhoto('/p69.jpg', false, (_i, w) => warm.push(w));      // the newest is still there
    expect(warm).toEqual([true]);
    expect(made).toHaveLength(71);
  });
});

describe('the room starts its photos before the scene needs them', () => {
  it('a second ask for a photo that is still loading shares the request, and both are answered when it arrives (not warm: it was not here yet)', () => {
    const got: string[] = [];
    prefetchPhoto('/a.jpg', false);
    loadPhoto('/a.jpg', false, (_i, warm) => got.push(`scene:${warm}`));
    expect(made).toHaveLength(1);
    made[0].finish();
    expect(got).toEqual(['scene:false']);
    loadPhoto('/a.jpg', false, (_i, warm) => got.push(`later:${warm}`));
    expect(got).toEqual(['scene:false', 'later:true']);   // and from then on it is drawn at once
    expect(made).toHaveLength(1);
  });
  it('a photo that arrives after the admin refreshed the paintings is not kept', () => {
    prefetchPhoto('/old.jpg', false);
    setCacheVersion('after-refresh');
    made[0].finish();
    expect(cachedPhotoCount()).toBe(0);
  });
});

describe('a photo that fails to load is tried again', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('asks again after 2 seconds and then 6, answers everyone who was waiting when it arrives, and gives up after that', () => {
    const got: string[] = [];
    loadPhoto('/slow.jpg', false, (_i, warm) => got.push(`a:${warm}`));
    made[0].fail();
    expect(made).toHaveLength(1);                      // not at once: the server asked for a pause (429 / 503)
    vi.advanceTimersByTime(2000);
    expect(made).toHaveLength(2);
    loadPhoto('/slow.jpg', false, (_i, warm) => got.push(`b:${warm}`));   // asks while the retry is on its way: shares it
    expect(made).toHaveLength(2);
    made[1].fail();
    vi.advanceTimersByTime(6000);
    expect(made).toHaveLength(3);
    made[2].finish();
    expect(got).toEqual(['a:false', 'b:false']);
    expect(cachedPhotoCount()).toBe(1);
  });
  it('a photo that keeps failing is tried three times in all and is not kept, so a later ask starts afresh', () => {
    loadPhoto('/gone.jpg', false, () => {});
    made[0].fail(); vi.advanceTimersByTime(2000); made[1].fail(); vi.advanceTimersByTime(6000); made[2].fail();
    vi.advanceTimersByTime(60_000);
    expect(made).toHaveLength(3);
    expect(cachedPhotoCount()).toBe(0);
    loadPhoto('/gone.jpg', false, () => {});
    expect(made).toHaveLength(4);
  });
  it('stops retrying once the admin has refreshed the paintings', () => {
    loadPhoto('/old.jpg', false, () => {});
    made[0].fail();
    setCacheVersion('after-refresh');
    vi.advanceTimersByTime(10_000);
    expect(made).toHaveLength(1);
  });
});
