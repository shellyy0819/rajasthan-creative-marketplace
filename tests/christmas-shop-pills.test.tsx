// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const prefetch = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch, push, refresh: vi.fn() }) }));
vi.mock('next/link', () => ({ default: React.forwardRef(({ href, children, ...r }: any, ref: any) => <a ref={ref} href={href} {...r}>{children}</a>) }));
vi.mock('react-dom', async orig => ({ ...(await orig<typeof import('react-dom')>()), preload: () => undefined }));
// The scene (WebGL) is replaced by a fake that hands its options to the test, so the room's own wiring can be driven by hand.
const scene = vi.hoisted(() => ({ opts: null as any, dispose: vi.fn() }));
vi.mock('@/components/christmas/scene', () => ({ createChristmasRoom: (_c: unknown, _r: unknown, opts: unknown) => { scene.opts = opts; return { dispose: scene.dispose }; } }));
import { ChristmasRoom } from '@/components/christmas/ChristmasRoom';
import { readPreview } from '@/lib/product-preview';
import type { PaintingPhoto } from '@/lib/christmas-paintings';

const paint = (n: number): PaintingPhoto => ({ name: `Painting ${n}`, src: `https://img.test/${n}.jpg`, href: `/products/painting-${n}-p${n}`, seller: `Maker ${n}`, category: 'Painting', pricePaise: n * 100000, city: 'Jaipur' });

beforeEach(() => {
  scene.opts = null; prefetch.mockClear(); push.mockClear(); sessionStorage.clear();
  // The room starts when it is about to scroll into view: say it already is.
  vi.stubGlobal('IntersectionObserver', class { constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {} observe() { this.cb([{ isIntersecting: true }]); } disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const start = async (paintings: PaintingPhoto[], gifts?: PaintingPhoto[]) => {
  const view = render(<ChristmasRoom paintings={paintings} gifts={gifts} />);
  await vi.waitFor(() => expect(scene.opts).not.toBeNull());
  const pills = () => [...view.container.querySelectorAll<HTMLAnchorElement>('a.xmas-shop')];
  return { view, pills };
};

describe('Click To Shop pills on the tree', () => {
  it('shows a pill only for the hovered card, and none when the pointer leaves', async () => {
    const { pills } = await start([1, 2, 3].map(paint));
    expect(pills().filter(p => p.classList.contains('is-hover'))).toHaveLength(0);       // nothing until a card is hovered
    act(() => scene.opts.onHover(4));
    expect(pills().map(p => p.classList.contains('is-hover'))).toEqual([false, false, false, false, true, false, false, false, false, false, false, false]);
    act(() => scene.opts.onHover(7));
    expect(pills().filter(p => p.classList.contains('is-hover'))).toHaveLength(1);
    expect(pills()[7].classList.contains('is-hover')).toBe(true);
    act(() => scene.opts.onHover(-1));
    expect(pills().filter(p => p.classList.contains('is-hover'))).toHaveLength(0);
  });
  it('places each pill on its card every frame and hides it while that card faces away', async () => {
    const { pills } = await start([1, 2].map(paint));
    const cards = Array.from({ length: 12 }, (_, i) => ({ x: 10 + i * 5, y: 20 + i, on: i % 2 === 0 }));
    act(() => scene.opts.onLabels(cards));
    expect(pills()[2].style.transform).toBe('translate(20.0px, 22.0px) translate(-50%, -50%)');
    expect(pills().map(p => p.style.visibility)).toEqual(cards.map(c => (c.on ? 'visible' : 'hidden')));
  });
  it('on first hover, fetches the product page ahead and keeps its title, price and photo for the page to open with', async () => {
    const { pills } = await start([1, 2, 3].map(paint));
    act(() => scene.opts.onHover(1));
    expect(prefetch).toHaveBeenCalledWith('/products/painting-2-p2');
    expect(readPreview('/products/painting-2-p2')).toEqual({ name: 'Painting 2', category: 'Painting', pricePaise: 200000, imageUrl: 'https://img.test/2.jpg', seller: 'Maker 2', city: 'Jaipur', variant: 1 });
    act(() => scene.opts.onHover(-1)); act(() => scene.opts.onHover(1));
    expect(prefetch).toHaveBeenCalledTimes(1);                                              // once per card, not on every hover
    expect(pills()).toHaveLength(12);
  });
  it('cards past the last product cycle the photos, as the scene does (card 4 of 3 products is product 2)', async () => {
    await start([1, 2, 3].map(paint));
    act(() => scene.opts.onHover(4));
    expect(prefetch).toHaveBeenCalledWith('/products/painting-2-p2');
  });
  it('a tap on a card opens its product through the pill link', async () => {
    const { pills } = await start([1, 2, 3].map(paint));
    const click = vi.fn((e: Event) => e.preventDefault());
    pills()[5].addEventListener('click', click);
    act(() => scene.opts.onOpen(5));
    expect(click).toHaveBeenCalledTimes(1);
    expect(pills()[5].getAttribute('href')).toBe('/products/painting-3-p3');
    expect(readPreview('/products/painting-3-p3')?.name).toBe('Painting 3');               // the click also keeps the preview
  });
  it('a tap on a gift box opens a random trending product, and keeps its preview', async () => {
    await start([1, 2, 3].map(paint), [7, 8].map(paint));
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    act(() => scene.opts.onGift());
    expect(push).toHaveBeenCalledWith('/products/painting-8-p8');
    expect(readPreview('/products/painting-8-p8')?.name).toBe('Painting 8');
    rnd.mockReturnValue(0);
    act(() => scene.opts.onGift());
    expect(push).toHaveBeenLastCalledWith('/products/painting-7-p7');
    rnd.mockRestore();
  });
  it('a gift box opens one of the tree products when nothing is trending', async () => {
    await start([1, 2, 3].map(paint));
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    act(() => scene.opts.onGift());
    expect(push).toHaveBeenCalledWith('/products/painting-2-p2');
    rnd.mockRestore();
  });
  it('a gift box does nothing when there are no products at all', async () => {
    await start([]);
    act(() => scene.opts.onGift());
    expect(push).not.toHaveBeenCalled();
  });
  it('shows the seller on the cards by handing the scene each seller name and logo', async () => {
    await start([{ ...paint(1), sellerLogo: 'https://img.test/logo.png' }, paint(2)]);
    expect(scene.opts.paintings[0]).toMatchObject({ name: 'Painting 1', seller: 'Maker 1', logo: expect.stringContaining('logo.png') });
    expect(scene.opts.paintings[1]).toMatchObject({ seller: 'Maker 2', logo: undefined });
  });
  it('stops the scene when the room goes away', async () => {
    const { view } = await start([paint(1)]);
    view.unmount();
    expect(scene.dispose).toHaveBeenCalled();
  });
});

describe('the photos start downloading as soon as the room is on the page', () => {
  it('asks for every card, logo and wall photo straight away, before the 3D scene has loaded, and not for visitors who asked for less data', async () => {
    const made: { src: string; crossOrigin: string | null }[] = [];
    vi.stubGlobal('Image', class { crossOrigin: string | null = null; onload: (() => void) | null = null; set src(v: string) { made.push({ src: v, crossOrigin: this.crossOrigin }); } });
    // an observer that never fires: the scene is never started, only the early requests can have happened
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    const p = { ...paint(1), sellerLogo: 'https://img.test/logo.png' };
    render(<ChristmasRoom paintings={[p, paint(2)]} cacheVersion="early-fetch" />);   // its own cache version: earlier tests left these same photos in flight
    expect(made.map(m => m.src).sort()).toEqual(['https://img.test/1.jpg', 'https://img.test/2.jpg', 'https://img.test/logo.png'].sort());
    expect(made.find(m => m.src.endsWith('logo.png'))!.crossOrigin).toBe('anonymous');   // the logo is read by a canvas, so it asks the way the scene will
    cleanup(); made.length = 0;
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { connection: { saveData: true } }));
    render(<ChristmasRoom paintings={[p, paint(2)]} />);
    expect(made).toHaveLength(0);
  });
});
