import { describe, expect, it } from 'vitest';
import type { Workshop } from '@/lib/types';
import { IDEA_TILES, MAX_TILES, pickPopupTiles, tileMeta } from '@/lib/popup-tiles';

let n = 0;
/** A listing with only the fields the popup reads; everything else is left out on purpose. */
const w = (over: Partial<Workshop> & { topicSlug?: string } = {}): Workshop => {
  const { topicSlug, ...rest } = over;
  n += 1;
  return {
    id: `w${n}`, title: `Workshop ${n}`, kind: 'workshop', mode: 'in_person', city: 'Jaipur', date: '2026-12-06', endsOn: null,
    host: `Host ${n}`, images: [`https://b.s3.ap-south-1.amazonaws.com/workshops/${n}.jpg`], status: 'APPROVED',
    topic: topicSlug ? { id: n, name: topicSlug, slug: topicSlug } : undefined,
    ...rest,
  } as unknown as Workshop;
};

describe('the small line under a tile', () => {
  it('is the weekday, day and month, then the city', () => {
    expect(tileMeta(w({ date: '2026-12-06', city: 'Jaipur' }), false)).toBe('Sun 6 Dec · Jaipur');
    expect(tileMeta(w({ date: '2026-12-12', city: 'Udaipur' }), false)).toBe('Sat 12 Dec · Udaipur');
  });
  it('drops the city when there is none, and says Online class for a class', () => {
    expect(tileMeta(w({ city: null }), false)).toBe('Sun 6 Dec');
    expect(tileMeta(w({ kind: 'class', city: null }), false)).toBe('Online class');
    expect(tileMeta(w({ mode: 'online', city: null }), false)).toBe('Online class');
  });
  it('says Past workshop for one that has ended', () => {
    expect(tileMeta(w({ city: 'Jodhpur' }), true)).toBe('Past workshop · Jodhpur');
    expect(tileMeta(w({ city: null }), true)).toBe('Past workshop');
    expect(tileMeta(w({ kind: 'class', city: null }), true)).toBe('Past class');
  });
});

describe('workshops that are on', () => {
  it('shows up to three, each a link to its own workshop page, with its cover photo and host', () => {
    const a = w({ title: 'Indigo block printing', host: 'Indigo House', topicSlug: 'printing' });
    const r = pickPopupTiles([a, w({ topicSlug: 'pottery' }), w({ topicSlug: 'crochet' }), w({ topicSlug: 'painting' })], []);
    expect(r.active).toBe(true);
    expect(r.tiles).toHaveLength(MAX_TILES);
    expect(r.tiles[0]).toEqual({
      kind: 'workshop', id: a.id, href: `/workshops/indigo-block-printing-${a.id}`, title: 'Indigo block printing',
      meta: 'Sun 6 Dec · Jaipur', host: 'Indigo House', image: a.images[0], art: 'generic',
    });
  });
  it('prefers a different topic for each tile, and fills the rest from repeats', () => {
    const p1 = w({ topicSlug: 'pottery', date: '2026-12-01' }), p2 = w({ topicSlug: 'pottery', date: '2026-12-02' });
    const c = w({ topicSlug: 'crochet', date: '2026-12-03' });
    expect(pickPopupTiles([p1, p2, c], []).tiles.map(t => t.id)).toEqual([p1.id, c.id, p2.id]);
  });
  it('puts workshops with a photo first, soonest first, then the ones without', () => {
    const later = w({ topicSlug: 'a', date: '2026-12-20' }), sooner = w({ topicSlug: 'b', date: '2026-12-05' });
    const bare = w({ topicSlug: 'c', date: '2026-12-01', images: [] });
    expect(pickPopupTiles([later, bare, sooner], []).tiles.map(t => t.id)).toEqual([sooner.id, later.id, bare.id]);
  });
  it('a workshop without a photo has no image and shows its topic illustration', () => {
    const t = pickPopupTiles([w({ topicSlug: 'crochet', images: [] })], []).tiles[0];
    expect(t.image).toBeNull();
    expect(t.art).toBe('crochet');
  });
  it('one or two workshops give one or two tiles, never padded with ideas', () => {
    expect(pickPopupTiles([w()], []).tiles).toHaveLength(1);
    expect(pickPopupTiles([w(), w()], []).tiles).toHaveLength(2);
  });
  it('carries nothing private: only the public fields a tile needs', () => {
    const t = pickPopupTiles([w({ contactEmail: 'x@y.z', contactPhone: '999', whatsapp: '999', joinLink: 'https://meet' } as Partial<Workshop>)], []).tiles[0];
    expect(Object.keys(t).sort()).toEqual(['art', 'host', 'href', 'id', 'image', 'kind', 'meta', 'title']);
  });
});

describe('when no workshop is on', () => {
  it('shows photos from recently ended workshops, most recent first, not clickable, marked Past', () => {
    const e1 = w({ city: 'Udaipur', topicSlug: 'crochet' }), e2 = w({ city: 'Jodhpur', topicSlug: 'painting' });
    const r = pickPopupTiles([], [e1, e2, w({ images: [], topicSlug: 'resin' })]);
    expect(r.active).toBe(false);
    expect(r.tiles.map(t => [t.id, t.href, t.meta])).toEqual([[e1.id, null, 'Past workshop · Udaipur'], [e2.id, null, 'Past workshop · Jodhpur']]);
    expect(r.tiles.every(t => t.image)).toBe(true);
  });
  it('uses a different topic for each where it can', () => {
    const a = w({ topicSlug: 'pottery' }), b = w({ topicSlug: 'pottery' }), c = w({ topicSlug: 'crochet' });
    expect(pickPopupTiles([], [a, b, c]).tiles.map(t => t.id)).toEqual([a.id, c.id, b.id]);
  });
  it('falls back to three topic illustrations when no ended workshop has a photo', () => {
    const r = pickPopupTiles([], [w({ images: [] })]);
    expect(r.active).toBe(false);
    expect(r.tiles).toEqual(IDEA_TILES);
  });
  it('falls back to the illustrations when there is nothing at all', () => {
    expect(pickPopupTiles([], [])).toEqual({ active: false, tiles: IDEA_TILES });
  });
  it('the ideas are Crochet, Painting and Resin art, with no link, photo, host or date', () => {
    expect(IDEA_TILES.map(t => [t.title, t.art, t.href, t.image, t.host, t.meta])).toEqual([
      ['Crochet', 'crochet', null, null, '', ''], ['Painting', 'painting', null, null, '', ''], ['Resin art', 'resin', null, null, '', ''],
    ]);
    expect(IDEA_TILES.every(t => t.kind === 'idea')).toBe(true);
  });
});
