// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({ default: React.forwardRef(({ href, children, ...r }: any, ref: any) => <a ref={ref} href={href} {...r}>{children}</a>) }));
vi.mock('react-dom', async orig => ({ ...(await orig<typeof import('react-dom')>()), preload: () => undefined }));
const scene = vi.hoisted(() => ({ opts: null as any }));
vi.mock('@/components/christmas/scene', () => ({ createChristmasRoom: (_c: unknown, _r: unknown, opts: unknown) => { scene.opts = opts; return { dispose: vi.fn() }; } }));
import { ChristmasRoom } from '@/components/christmas/ChristmasRoom';
import type { PaintingPhoto } from '@/lib/christmas-paintings';

const paint = (name: string, n: number): PaintingPhoto => ({ name, src: `https://img.test/${n}.jpg`, href: `/products/p${n}`, seller: `Maker ${n}`, category: 'Painting', pricePaise: 100000, city: 'Jaipur' });

beforeEach(() => {
  scene.opts = null;
  vi.stubGlobal('IntersectionObserver', class { constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {} observe() { this.cb([{ isIntersecting: true }]); } disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Krishna paintings hang on the wall only', () => {
  it('the tree gets the other paintings, the wall gets the Krishna ones first and then the rest, and the pills open the tree\'s own products', async () => {
    const view = render(<ChristmasRoom cacheVersion="3" paintings={[paint('Sunset', 1), paint('Radha Krishna', 2), paint('Boat', 3)]} />);
    await vi.waitFor(() => expect(scene.opts).not.toBeNull());
    expect(scene.opts.paintings.map((p: { name: string }) => p.name)).toEqual(['Sunset', 'Boat']);
    expect(scene.opts.wall.map((p: { name: string }) => p.name)).toEqual(['Radha Krishna', 'Sunset', 'Boat']);   // the wall shows paintings only, whatever hangs on the tree
    expect(scene.opts.cacheVersion).toBe('3');
    const hrefs = [...view.container.querySelectorAll<HTMLAnchorElement>('a.xmas-shop')].map(a => a.getAttribute('href'));
    expect(hrefs).toHaveLength(12);
    expect(hrefs.slice(0, 3)).toEqual(['/products/p1', '/products/p3', '/products/p1']);
    expect(hrefs).not.toContain('/products/p2');
  });

  it('hangs the tree with the mix it is given, while the wall keeps to paintings, and hands the named products to the scene', async () => {
    const mix = [paint('Rose Candle', 4), paint('Crochet Bag', 5)];
    const showcase = { wall: [paint('Plate', 6)], gifts: [paint('Cap', 7)], table: paint('Cake', 8) };
    const view = render(<ChristmasRoom paintings={[paint('Sunset', 1), paint('Radha Krishna', 2)]} tree={mix} showcase={showcase} />);
    await vi.waitFor(() => expect(scene.opts).not.toBeNull());
    expect(scene.opts.paintings.map((p: { name: string }) => p.name)).toEqual(['Rose Candle', 'Crochet Bag']);
    expect(scene.opts.wall.map((p: { name: string }) => p.name)).toEqual(['Radha Krishna', 'Sunset']);
    expect(scene.opts.showcase.wall.map((p: { name: string }) => p.name)).toEqual(['Plate']);
    expect(scene.opts.showcase.gifts.map((p: { name: string }) => p.name)).toEqual(['Cap']);
    expect(scene.opts.showcase.table.name).toBe('Cake');
    const hrefs = [...view.container.querySelectorAll<HTMLAnchorElement>('a.xmas-shop')].map(a => a.getAttribute('href'));
    expect(hrefs.slice(0, 2)).toEqual(['/products/p4', '/products/p5']);
  });
});
