// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({ getCategoryEntry: vi.fn(), listProducts: vi.fn() }));
vi.mock('@/lib/category-pages', () => ({ getCategoryEntry: mocks.getCategoryEntry }));
vi.mock('@/lib/catalog', () => ({ listProducts: mocks.listProducts }));

import { listPaintingPhotos, PAINTING_COUNT } from '@/lib/christmas-paintings';
import { ChristmasRoom } from '@/components/christmas/ChristmasRoom';
import { ChristmasSnow } from '@/components/christmas/ChristmasSnow';

const product = (name: string, extra: Record<string, unknown> = {}) => ({ name, imageUrl: `https://img.test/${name}.jpg`, images: [], ...extra });

describe('listPaintingPhotos', () => {
  beforeEach(() => { mocks.getCategoryEntry.mockReset(); mocks.listProducts.mockReset(); });

  it('uses the first photo of each product in the Paintings category', async () => {
    mocks.getCategoryEntry.mockResolvedValueOnce({ name: 'Painting' });
    mocks.listProducts.mockResolvedValueOnce([product('A', { images: ['https://img.test/a1.jpg', 'https://img.test/a2.jpg'] }), product('B')]);
    expect(await listPaintingPhotos()).toEqual([{ name: 'A', src: 'https://img.test/a1.jpg' }, { name: 'B', src: 'https://img.test/B.jpg' }]);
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
    expect(html).toContain('/christmas/hero-room-v2.jpg');
    expect(html).toMatch(/<canvas[^>]*role="img"[^>]*aria-label="A living room/);
    expect(html).not.toContain('is-live');
  });
  it('ships the still image', () => expect(fs.existsSync('public/christmas/hero-room-v2.jpg')).toBe(true));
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
  it('keeps the still in the browser for a year and names it by version', () => {
    expect(fs.readFileSync('next.config.ts', 'utf8')).toMatch(/\/christmas\/:path\*[^}]*max-age=31536000, immutable/);
    expect(rules).toContain('/christmas/hero-room-v2.jpg');
  });
  it('shows the live scene only after it has drawn, and frames it like the still', () => {
    const room = fs.readFileSync('src/components/christmas/ChristmasRoom.tsx', 'utf8');
    expect(room).toMatch(/onReady: \(\) =>/);
    expect(room).toMatch(/cover: COVER/);
    expect(room).not.toMatch(/setLive\(true\);\s*\}\)\.catch/);
  });
});
