// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({ getCategoryEntry: vi.fn(), listProducts: vi.fn() }));
vi.mock('@/lib/category-pages', () => ({ getCategoryEntry: mocks.getCategoryEntry }));
vi.mock('@/lib/catalog', () => ({ listProducts: mocks.listProducts }));
const prefetch = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch, push: vi.fn(), refresh: vi.fn() }) }));

import { listPaintingPhotos, PAINTING_COUNT } from '@/lib/christmas-paintings';
import { ChristmasRoom } from '@/components/christmas/ChristmasRoom';
import { ChristmasSnow } from '@/components/christmas/ChristmasSnow';

const product = (name: string, extra: Record<string, unknown> = {}) => ({ id: `p-${name}`, name, seller: `Maker of ${name}`, category: 'Painting', pricePaise: 250000, city: 'Jaipur', imageUrl: `https://img.test/${name}.jpg`, images: [], ...extra });

describe('listPaintingPhotos', () => {
  beforeEach(() => { mocks.getCategoryEntry.mockReset(); mocks.listProducts.mockReset(); });

  it('uses the first photo of each product in the Paintings category', async () => {
    mocks.getCategoryEntry.mockResolvedValueOnce({ name: 'Painting' });
    mocks.listProducts.mockResolvedValueOnce([product('A', { images: ['https://img.test/a1.jpg', 'https://img.test/a2.jpg'] }), product('B')]);
    expect(await listPaintingPhotos()).toEqual([
      { name: 'A', src: 'https://img.test/a1.jpg', href: '/products/a-p-A', seller: 'Maker of A', category: 'Painting', pricePaise: 250000, city: 'Jaipur' },   // the product's own page, the same address its shop card links to
      { name: 'B', src: 'https://img.test/B.jpg', href: '/products/b-p-B', seller: 'Maker of B', category: 'Painting', pricePaise: 250000, city: 'Jaipur' },
    ]);
    expect(mocks.listProducts).toHaveBeenCalledWith(expect.objectContaining({ category: 'Painting' }));
  });

  it('tries "paintings" when "painting" is not a category', async () => {
    mocks.getCategoryEntry.mockResolvedValueOnce(null).mockResolvedValueOnce({ name: 'Paintings' });
    mocks.listProducts.mockResolvedValueOnce([product('A')]);
    expect(await listPaintingPhotos()).toHaveLength(1);
    expect(mocks.getCategoryEntry.mock.calls.map(c => c[0])).toEqual(['painting', 'paintings']);
  });

  it('skips repeated photos and products with none, and stops at the limit', async () => {
    mocks.getCategoryEntry.mockResolvedValueOnce({ name: 'Painting' });
    mocks.listProducts.mockResolvedValueOnce([product('A'), product('A2', { imageUrl: 'https://img.test/A.jpg' }), { name: 'None', images: [] }, ...Array.from({ length: 20 }, (_, i) => product(`P${i}`))]);
    const out = await listPaintingPhotos();
    expect(out).toHaveLength(PAINTING_COUNT);
    expect(out.map(p => p.name)).not.toContain('A2');
    expect(out.map(p => p.name)).not.toContain('None');
  });

  it('carries the seller name, and the seller logo only when the product has a public one', async () => {
    mocks.getCategoryEntry.mockResolvedValueOnce({ name: 'Painting' });
    mocks.listProducts.mockResolvedValueOnce([product('A', { sellerLogo: 'https://img.test/logo-a.png' }), product('B')]);
    const out = await listPaintingPhotos();
    expect(out[0]).toMatchObject({ seller: 'Maker of A', sellerLogo: 'https://img.test/logo-a.png' });
    expect(out[1]).toMatchObject({ seller: 'Maker of B' });
    expect('sellerLogo' in out[1]).toBe(false);
  });

  it('gives an empty list, never an error, when there is no category or the database fails', async () => {
    mocks.getCategoryEntry.mockResolvedValue(null);
    expect(await listPaintingPhotos()).toEqual([]);
    mocks.getCategoryEntry.mockRejectedValue(new Error('db down'));
    expect(await listPaintingPhotos()).toEqual([]);
  });
});

describe('Christmas hero art', () => {
  const html = renderToStaticMarkup(<ChristmasRoom paintings={[]} />);
  it('server-renders the still image and a labelled canvas, so there is no flash before the 3D scene', () => {
    expect(html).toContain('/christmas/hero-room-v3.jpg');
    expect(html).toMatch(/<canvas[^>]*role="img"[^>]*aria-label="A living room/);
    expect(html).not.toContain('is-live');
  });
  it('hangs twelve cards on the tree: the scene, the pills and the products fetched all agree', () => {
    expect(PAINTING_COUNT).toBe(12);
    expect(fs.readFileSync('src/components/christmas/scene.ts', 'utf8')).toMatch(/const CARD_COUNT = 12;/);
    expect(fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8')).toMatch(/const CARDS = 12;/);
  });
  it('puts a Click To Shop pill, linked to its product page, over each of the twelve cards (cycling the photos when there are fewer products)', () => {
    const two = renderToStaticMarkup(<ChristmasRoom paintings={[{ name: 'Blue Vase', src: 'https://img.test/a.jpg', href: '/products/blue-vase-p1', seller: 'Asha Pottery', category: 'Painting', pricePaise: null, city: 'Jaipur' }, { name: 'Lac Bangle', src: 'https://img.test/b.jpg', href: '/products/lac-bangle-p2', seller: 'Meera Lac', sellerLogo: 'https://img.test/logo.png', category: 'Painting', pricePaise: 90000, city: 'Udaipur' }]} />);
    const pills = [...two.matchAll(/<a [^>]*class="xmas-shop"[^>]*>([^<]*)<\/a>/g)];
    expect(pills).toHaveLength(12);
    expect(pills.every(m => m[1] === 'Click To Shop')).toBe(true);
    const hrefs = [...two.matchAll(/<a [^>]*class="xmas-shop"[^>]*href="([^"]+)"/g)].map(m => m[1]);
    expect(hrefs.slice(0, 4)).toEqual(['/products/blue-vase-p1', '/products/lac-bangle-p2', '/products/blue-vase-p1', '/products/lac-bangle-p2']);
    expect(two).toContain('aria-label="Shop Blue Vase"');
  });
  it('shows no pills when there are no products to shop', () => {
    expect(renderToStaticMarkup(<ChristmasRoom paintings={[]} />)).not.toContain('xmas-shop');
  });
  it('ships the still image', () => expect(fs.existsSync('public/christmas/hero-room-v3.jpg')).toBe(true));
  it('draws a fixed set of snowflakes that the pointer and screen readers ignore', () => {
    const snow = renderToStaticMarkup(<ChristmasSnow />);
    expect(snow).toContain('aria-hidden="true"');
    expect(snow.match(/<i /g)).toHaveLength(48);
    expect(renderToStaticMarkup(<ChristmasSnow />)).toBe(snow);
  });
});

describe('christmas.css', () => {
  const css = fs.readFileSync('src/app/christmas.css', 'utf8');
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  it('only restyles the page while the Christmas theme is live', () => {
    const selectors = [...rules.matchAll(/(?:^|})\s*([^{}@]+)\{/g)].flatMap(m => m[1].split(',').map(s => s.trim())).filter(Boolean);
    const unscoped = selectors.filter(s => !s.includes('[data-festival="christmas"]') && !/^(\.xmas-|\.xmas-snow|\d+%|from|to)/.test(s));
    expect(unscoped).toEqual([]);
  });
  it('has no animation for visitors who asked for less motion', () => expect(rules).toMatch(/prefers-reduced-motion[\s\S]*\.xmas-snow[\s\S]*display:\s*none/));
  it('hangs a pearl garland with bows under the header, in a strip of the page that scrolls away, and a lighter one in dark', () => {
    expect(rules).toMatch(/#main::before[^}]*top:\s*calc\(-1 \* var\(--xm-gap\)\)/);
    expect(rules).toMatch(/--xm-garland:[^;]*bow/);
    expect(rules).toMatch(/\[data-theme="dark"\]\s*\{\s*--xm-garland/);
  });
  it('gives each of nine category cards its own ornament', () => {
    expect(rules.match(/\.cat-list li:nth-child\(9n \+ \d\)/g)).toHaveLength(9);
  });
  it('colours the maker page awning red and cream', () => {
    expect(rules).toMatch(/\.ah-awning \.st-f-mustard \{ fill: var\(--xm-cream\)/);
  });
  it('on a phone or tablet puts the room first and makes it taller (so the tree is larger), and leaves the words alone', () => {
    const phone = rules.match(/@media \(max-width: 900px\) \{([\s\S]*?)\n\}/)![1];
    const art = phone.match(/\.hero-art \{([^}]*)\}/)![1];
    expect(art).toMatch(/order:\s*-1/);
    expect(phone.match(/\.hero \{([^}]*)\}/)![1]).toMatch(/--room-h:\s*min\(140vw,\s*680px\)/);   // was min(86vw, 480px); on the hero, so the buttons can use it too
    expect(art).toMatch(/height:\s*var\(--room-h\)/);
    expect(art).toMatch(/margin:\s*0 calc\(50% - 50vw\);/);   // edge to edge, and no gap under it
    expect(phone).not.toMatch(/\.hero-copy\s*\{[^}]*order/);  // the copy keeps its place in the markup, after the art
    expect(phone.match(/\.hero-copy \{([^}]*)\}/)![1]).toMatch(/top:\s*calc\(0\.95 \* var\(--room-h\)\)[^}]*translateY\(-100%\)/);   // on the room, at its foot under the presents
    const hero = fs.readFileSync('src/components/Hero.tsx', 'utf8');
    expect(hero).toContain('THE CREATIVE SIDE OF INDIA');         // the heading is as it was
    expect(hero.indexOf('hero-copy')).toBeLessThan(hero.indexOf('hero-art')); // markup order (and so desktop and screen readers) is unchanged
  });
  it('keeps the tree in the middle at every size: it is in the middle of the still, which is cropped equally from both sides, and the live scene frames itself the same way', () => {
    expect(rules).toMatch(/\.xmas-room-poster \{[^}]*object-position: center;/);
    expect(rules).toMatch(/hero-room-v3\.jpg"\) center \/ cover/);
    const room = fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8');
    expect(room).toMatch(/const COVER = \{ aspect: 16 \/ 9, x: 0\.5 \};/);   // no sideways shift: the room was photographed as it is, the tree in the middle
  });
  it('shows no words over the room, only the two buttons, in the middle at the foot of the room', () => {
    for (const hidden of ['.hero-copy > .eyebrow', '.hero-copy > h1', '.hero-copy > p', '.hero-proof']) expect(rules).toContain(`[data-festival="christmas"] ${hidden}`);
    expect(rules).toMatch(/\[data-festival="christmas"\] \.hero-proof \{ display: none; \}/);
    expect(rules).toMatch(/\[data-festival="christmas"\] \.hero-copy \{ position: absolute; left: 0; right: 0; bottom: max\(16px, calc\(var\(--hero-h\) \/ 2 - 0\.45 \* max\(var\(--hero-h\), 56\.25vw\)\)\);[^}]*justify-content: center;/);
    expect(rules).not.toMatch(/\.hero::before/);   // no dark wash for the words any more
  });
  it('keeps the space above the intro under the room equal to the space below it on a tablet, and moves it to the foot of the page on a phone', () => {
    // tablet: intro padding + the 7px of leading above its first line, against intro padding + the next block's own top padding (64px)
    const [top, bottom] = rules.match(/@media \(min-width: 601px\) and \(max-width: 900px\) \{\s*\[data-festival="christmas"\] \.intro \{ padding-top: (\d+)px; padding-bottom: (\d+)px; \}/)!.slice(1).map(Number);
    expect(top + 7).toBe(bottom + 64);
    // phone: the page is a column and the intro goes last, just above the footer (which is outside #main)
    const phone = rules.match(/@media \(max-width: 600px\) \{\s*\[data-festival="christmas"\] \{ --star-gap: 24px; \}([\s\S]*?)\n\}/)![1];
    expect(phone).toMatch(/#main \{ display: flex; flex-direction: column; \}/);
    expect(phone).toMatch(/\.intro \{ order: 99; \}/);
  });
  it('tightens the blocks on a phone: 20px of padding and a 24px star gap, so the space above each star still equals the space below it', () => {
    const phone = rules.match(/@media \(max-width: 600px\) \{\s*\[data-festival="christmas"\] \{ --star-gap: 24px; \}([\s\S]*?)\n\}/)![1];
    expect(phone).toMatch(/\.section,\s*\[data-festival="christmas"\] \.why \{ padding-top: 20px; padding-bottom: 20px; \}/);
    expect(phone).toMatch(/#trending-workshops \{ padding-top: calc\(var\(--star-gap\) - 20px\); padding-bottom: 20px; \}/);   // 20px above + (24 - 20)px = the 24px star gap below
  });
  it('keeps the space above and below the home star the same in every block and at every width', () => {
    // above = the block above's 32px bottom padding + this block's top padding (gap - 32px); below = the star's margin (gap)
    expect(rules).toMatch(/\[data-festival="christmas"\] \{ --star-gap: 48px; \}/);
    expect(rules).toMatch(/@media \(max-width: 600px\) \{\s*\[data-festival="christmas"\] \{ --star-gap: 24px; \}/);
    const block = rules.match(/\.why,\s*\[data-festival="christmas"\] #shop,[^{]*\{([^}]*)\}/)![1];
    expect(block).toMatch(/padding-top:\s*calc\(var\(--star-gap\) - 32px\)/);
    expect(block).toMatch(/padding-bottom:\s*32px/);
    expect(rules).toMatch(/height: 22px;\s*margin-bottom: var\(--star-gap\);/);
  });
  it('keeps the space above and below the home star the same in every block and at every width', () => {
    // above = the block above's 32px bottom padding + this block's top padding (gap - 32px); below = the star's margin (gap)
    expect(rules).toMatch(/\[data-festival="christmas"\] \{ --star-gap: 48px; \}/);
    expect(rules).toMatch(/@media \(max-width: 600px\) \{\s*\[data-festival="christmas"\] \{ --star-gap: 24px; \}/);
    const block = rules.match(/\.why,\s*\[data-festival="christmas"\] #shop,[^{]*\{([^}]*)\}/)![1];
    expect(block).toMatch(/padding-top:\s*calc\(var\(--star-gap\) - 32px\)/);
    expect(block).toMatch(/padding-bottom:\s*32px/);
    expect(rules).toMatch(/height: 22px;\s*margin-bottom: var\(--star-gap\);/);
  });
  it('Trending follows the intro band (or, on a phone, the room): the star is a full star gap below that edge, as it is above the heading', () => {
    // the intro is not padded like the other blocks above a star, so Trending's own top padding is the whole gap: band edge to star = star to heading
    expect(rules).toMatch(/\[data-festival="christmas"\] \.intro \+ #trending \{ padding-top: var\(--star-gap\); \}/);
  });
  it('puts a star on a hairline above the state cards, with the same star gap above and below it, and below the cards, at every width', () => {
    // the star sits in the list's own top padding (absolutely placed, so it is not a grid item and does not stretch to a card's height)
    const star = rules.match(/\.place-groups::before,\s*\[data-festival="christmas"\] \.place-groups::after \{([^}]*)\}/)![1];
    expect(star).toMatch(/position:\s*absolute/);
    expect(star).toMatch(/height:\s*22px/);
    expect(star).toMatch(/background:\s*var\(--star-rule\)/);
    expect(rules).toMatch(/--star-rule:[^;]*linear-gradient/);
    expect(rules).toMatch(/\.place-groups::before \{ content: ""; top: calc\(var\(--star-gap\) - var\(--block-pad\)\); \}/);
    const list = rules.match(/\[data-festival="christmas"\] \.place-groups \{ position: relative;([^}]*)\}/)![1];
    expect(list).toMatch(/padding-top:\s*calc\(var\(--star-gap\) - var\(--block-pad\) \+ 22px \+ var\(--star-gap\)\)/);
    expect(list).toMatch(/padding-bottom:\s*var\(--block-pad\)/);   // plus the Why block's own top padding = one star gap above its star
    expect(rules).toMatch(/\[data-festival="christmas"\] \{ --block-pad: 32px; \}/);
    expect(rules).toMatch(/@media \(max-width: 600px\) \{\s*\[data-festival="christmas"\] \{ --block-pad: 20px; \}/);
    expect(rules).not.toMatch(/\.place-groups \{ padding-bottom: 36px; \}/);
  });
  it('on a phone, puts a second star under the state cards (the intro band follows them, not the Why star), a star gap above and below it', () => {
    const phone = rules.match(/@media \(max-width: 600px\) \{\s*\[data-festival="christmas"\] \{ --block-pad: 20px; \}([\s\S]*?)\n\}/)![1];
    expect(phone).toMatch(/\.place-groups \{ padding-bottom: calc\(var\(--star-gap\) \* 2 \+ 22px\); \}/);
    expect(phone).toMatch(/\.place-groups::after \{ content: ""; bottom: var\(--star-gap\); \}/);
    // wide screens have no ::after, the Why block's own star is right under the cards
    expect(rules.replace(/@media \(max-width: 600px\) \{[\s\S]*?\n\}/g, '')).not.toMatch(/\.place-groups::after \{ content/);
  });
  it('makes every state card as tall as the tallest on laptop and tablet, and lets them keep their own height on a phone', () => {
    expect(rules).toMatch(/\.place-groups \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); gap: 18px; align-items: stretch; grid-auto-rows: 1fr; \}/);
    expect(rules).toMatch(/@media \(max-width: 560px\) \{\s*\[data-festival="christmas"\] \.place-groups \{ grid-template-columns: 1fr; grid-auto-rows: auto; \}/);
  });
  it('hides each pill until the scene places it, and keeps it a small pill from the type scale', () => {
    const pill = rules.match(/\.xmas-shop \{([^}]*)\}/)![1];
    expect(pill).toMatch(/visibility:\s*hidden/);
    expect(pill).toMatch(/opacity:\s*0/);                 // shown only on hover (or keyboard focus)...
    expect(pill).toMatch(/pointer-events:\s*none/);       // ...and never in the way of turning the room while hidden
    expect(rules).toMatch(/\.xmas-shop\.is-hover,\s*\.xmas-shop:focus-visible\s*\{[^}]*opacity:\s*1[^}]*pointer-events:\s*auto/);
    expect(pill).toMatch(/font:\s*700 11px/);
    expect(pill).toMatch(/border-radius:\s*30px/);
  });
  it('has the scene report every card each frame and the room move the pills straight onto the elements', () => {
    const scene = fs.readFileSync('src/components/christmas/scene.ts', 'utf8');
    expect(scene).toMatch(/opts\.onLabels\(paint\.project\(/);
    expect(scene).toMatch(/nv\.dot\(cv3\) > 0\.35/);            // a card facing away from the visitor gets no pill
    const room = fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8');
    expect(room).toMatch(/el\.style\.transform/);
    expect(room).toMatch(/el\.style\.visibility = c\.on \? 'visible' : 'hidden'/);
  });
  it('draws the seller logo (their first letter until it loads) and name on each card, and opens the product on a tap', () => {
    const scene = fs.readFileSync('src/components/christmas/scene.ts', 'utf8');
    expect(scene).toMatch(/const footer = \(\) =>/);
    expect(scene).toMatch(/loadPhoto\(a\.l, true,/);              // a logo from a host that does not allow it must not spoil the card's texture: it is asked for anonymously
    expect(fs.readFileSync('src/components/christmas/photo-cache.ts', 'utf8')).toMatch(/img\.crossOrigin = 'anonymous'/);
    expect(scene).toMatch(/charAt\(0\)\.toUpperCase\(\)/);
    expect(scene).toMatch(/if \(onOpen\) \{ if \(k === GIFT\) onGift\(\); else if \(k >= 0\) onOpen\(k\); return; \}/);
    expect(scene).toMatch(/if \(o\.isMesh\) giftMeshes\.push\(o\)/);   // every part of a gift box can be tapped
    const room = fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8');
    expect(room).toMatch(/seller: p\.seller,\s*logo: p\.sellerLogo/);
    expect(room).toMatch(/pills\.current\[i\]\?\.click\(\)/);
  });
  it('shows a pill only for the card under the pointer, holds the room still meanwhile, and warms the product page for a quick open', () => {
    const scene = fs.readFileSync('src/components/christmas/scene.ts', 'utf8');
    expect(scene).toMatch(/e\.pointerType === 'touch'\) return/);                      // a finger has no hover: it taps
    expect(scene).toMatch(/\(domEl\.parentElement \|\| domEl\)\.addEventListener\('pointerleave'/);  // cleared on leaving the box, not the canvas, so the pill itself keeps the hover
    expect(scene).toMatch(/controls\.autoRotate = k < 0 && !reduce/);
    const room = fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8');
    expect(room).toMatch(/classList\.toggle\('is-hover', i === hovered\)/);
    expect(room).toMatch(/router\.prefetch\(paintings\[hovered % paintings\.length\]\.href\)/);
    expect(room).toMatch(/rememberPreview\(p\.href,/);
    expect(room).toMatch(/onPointerDown=\{\(\) => remember\(i\)\}/);
  });
  it('keeps the still in the browser for a year and names it by version', () => {
    expect(fs.readFileSync('next.config.ts', 'utf8')).toMatch(/\/christmas\/:path\*[^}]*max-age=31536000, immutable/);
    expect(rules).toContain('/christmas/hero-room-v3.jpg');
  });
  it('shows the live scene only after it has drawn, and frames it like the still', () => {
    const room = fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8');
    expect(room).toMatch(/onReady: \(\) =>/);
    expect(room).toMatch(/cover: COVER/);
    expect(room).not.toMatch(/setLive\(true\);\s*\}\)\.catch/);
  });
});
