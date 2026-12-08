// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';

// The real viewer is a full-screen dialog; a marker is enough to see what the stack hands it.
vi.mock('@/components/PhotoButton', () => ({
  PhotoViewer: ({ images, start, label, onClose }: { images: string[]; start: number; label: string; onClose: () => void }) => (
    <div data-testid="viewer" data-start={start} data-label={label} data-total={images.length}><button type="button" onClick={onClose}>close viewer</button></div>
  ),
}));

import { PhotoStack } from '@/components/class/PhotoStack';

afterEach(cleanup);
const urls = (n: number) => Array.from({ length: n }, (_, i) => `https://img.test/p${i + 1}.jpg`);
const html = (n: number) => renderToStaticMarkup(<PhotoStack images={urls(n)} title="Block Printing" />);
const slots = () => Object.fromEntries(Array.from(document.querySelectorAll('.ct-photo')).map(b => [b.getAttribute('data-slot'), b.querySelector('img')!.getAttribute('alt')]));

describe('PhotoStack', () => {
  it('renders nothing with no photos', () => {
    expect(renderToStaticMarkup(<PhotoStack images={[]} title="Block Printing" />)).toBe('');
  });

  it('one photo: one front button, no back', () => {
    const out = html(1);
    expect(out.match(/data-slot="front"/g)).toHaveLength(1);
    expect(out).not.toContain('data-slot="back');
    expect(out).toContain('data-count="1"');
    expect(out).toContain('class="ct-arch" aria-hidden="true"');
  });

  it('four photos: stacks the first three, labels count all four', () => {
    const out = html(4);
    expect(out.match(/class="ct-photo"/g)).toHaveLength(3);
    expect(out).toContain('photo 1 of 4');
    expect(out).not.toContain('photo 4 of 4');
    expect(out).toContain('data-count="3"');
    expect(out).toContain('data-slot="front"');
    expect(out).toContain('data-slot="back"');
    expect(out).toContain('data-slot="back2"');
    expect(out).toContain('aria-label="Block Printing, photo 1 of 4. Open photo"');
    expect(out).toContain('aria-label="Bring photo 2 of 4 to the front"');
    expect(out).toContain('aria-label="Bring photo 3 of 4 to the front"');
    expect(out).toContain('<span class="ct-tape" aria-hidden="true">');
  });

  it('alt text is title, photo n of N', () => {
    const out = html(3);
    for (let i = 1; i <= 3; i++) expect(out).toContain(`alt="Block Printing, photo ${i} of 3"`);
  });

  it('only the first photo loads eagerly', () => {
    const out = html(3);
    const real = out.match(/<img(?![^>]*product-photo-bg)[^>]*>/g)!; // the blurred copies behind the photos are decorative and always lazy
    expect(real).toHaveLength(3);
    expect(real.filter(i => i.includes('loading="eager"'))).toHaveLength(1);
    expect(real.filter(i => i.includes('loading="lazy"'))).toHaveLength(2);
    expect(real[0]).toContain('p1.jpg');
    expect(real[0]).toContain('loading="eager"');
    expect(out.match(/<img[^>]*product-photo-bg[^>]*loading="eager"/g)).toBeNull();
  });

  it('clicking a back photo brings it to the front: chosen front, old front back, the rest back2', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    expect(slots()).toEqual({ front: 'Block Printing, photo 1 of 3', back: 'Block Printing, photo 2 of 3', back2: 'Block Printing, photo 3 of 3' });
    fireEvent.click(screen.getByRole('button', { name: 'Bring photo 3 of 3 to the front' }));
    expect(slots()).toEqual({ front: 'Block Printing, photo 3 of 3', back: 'Block Printing, photo 1 of 3', back2: 'Block Printing, photo 2 of 3' });
    // The new front now opens the viewer; the old front is a back photo that can be brought back.
    expect(screen.getByRole('button', { name: 'Block Printing, photo 3 of 3. Open photo' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bring photo 1 of 3 to the front' }));
    expect(slots()).toEqual({ front: 'Block Printing, photo 1 of 3', back: 'Block Printing, photo 3 of 3', back2: 'Block Printing, photo 2 of 3' });
  });

  it('two photos: swapping puts the other one behind', () => {
    render(<PhotoStack images={urls(2)} title="Block Printing" />);
    fireEvent.click(screen.getByRole('button', { name: 'Bring photo 2 of 2 to the front' }));
    expect(slots()).toEqual({ front: 'Block Printing, photo 2 of 2', back: 'Block Printing, photo 1 of 2' });
  });

  it('the front photo opens the viewer with every photo at its own index, and closes it', () => {
    render(<PhotoStack images={urls(5)} title="Block Printing" />);
    expect(screen.queryByTestId('viewer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bring photo 2 of 5 to the front' }));
    fireEvent.click(screen.getByRole('button', { name: 'Block Printing, photo 2 of 5. Open photo' }));
    const v = screen.getByTestId('viewer');
    expect(v.getAttribute('data-start')).toBe('1');
    expect(v.getAttribute('data-total')).toBe('5');
    expect(v.getAttribute('data-label')).toBe('Block Printing');
    fireEvent.click(screen.getByText('close viewer'));
    expect(screen.queryByTestId('viewer')).toBeNull();
  });
});

// jsdom has no PointerEvent, and React only reads the type and clientX, so a MouseEvent with the pointer type does the job.
const pointer = (el: Element, type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', x: number) => fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x }));
const photo = (name: string) => screen.getByRole('button', { name });
const drag = (el: Element, from: number, to: number) => { pointer(el, 'pointerdown', from); pointer(el, 'pointermove', to); pointer(el, 'pointerup', to); };
const p = (i: number, n = 3) => `Block Printing, photo ${i} of ${n}`;

describe('PhotoStack under a thumb', () => {
  it('follows the finger while dragging, then springs back when let go short of the distance', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    const front = photo(`${p(1)}. Open photo`);
    pointer(front, 'pointerdown', 100);
    pointer(front, 'pointermove', 120);
    expect(front.getAttribute('data-drag')).toBe('true');
    expect(front.style.getPropertyValue('--dx')).toBe('20px');
    pointer(front, 'pointerup', 120);
    expect(front.hasAttribute('data-drag')).toBe(false);
    expect(slots()).toEqual({ front: p(1), back: p(2), back2: p(3) });
  });

  it('dragging the front photo left sends it behind the others and the next one comes forward', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    drag(photo(`${p(1)}. Open photo`), 200, 120);
    expect(slots()).toEqual({ front: p(2), back: p(3), back2: p(1) });
  });

  it('dragging the front photo right brings the last one forward', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    drag(photo(`${p(1)}. Open photo`), 100, 180);
    expect(slots()).toEqual({ front: p(3), back: p(1), back2: p(2) });
  });

  it('dragging a back photo either way brings it to the front', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    drag(photo(`Bring photo 2 of 3 to the front`), 100, 190);
    expect(slots()).toEqual({ front: p(2), back: p(1), back2: p(3) });
    drag(photo(`Bring photo 3 of 3 to the front`), 200, 110);
    expect(slots()).toEqual({ front: p(3), back: p(2), back2: p(1) });
  });

  it('with two photos a drag swaps them, either way', () => {
    render(<PhotoStack images={urls(2)} title="Block Printing" />);
    drag(photo(`${p(1, 2)}. Open photo`), 200, 100);
    expect(slots()).toEqual({ front: p(2, 2), back: p(1, 2) });
    drag(photo(`${p(2, 2)}. Open photo`), 100, 200);
    expect(slots()).toEqual({ front: p(1, 2), back: p(2, 2) });
  });

  it('the click that ends a drag does not open the viewer, but a plain tap still does', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    const front = photo(`${p(1)}. Open photo`);
    drag(front, 100, 108); // moved a little, but not far enough to let go
    fireEvent.click(front);
    expect(screen.queryByTestId('viewer')).toBeNull();
    pointer(front, 'pointerdown', 100);
    pointer(front, 'pointermove', 103); // a shake of the thumb is still a tap
    pointer(front, 'pointerup', 103);
    fireEvent.click(front);
    expect(screen.getByTestId('viewer').getAttribute('data-start')).toBe('0');
  });

  it('a cancelled touch (the page took over to scroll) leaves everything as it was', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    const front = photo(`${p(1)}. Open photo`);
    pointer(front, 'pointerdown', 200);
    pointer(front, 'pointermove', 90);
    pointer(front, 'pointercancel', 90);
    expect(front.hasAttribute('data-drag')).toBe(false);
    expect(slots()).toEqual({ front: p(1), back: p(2), back2: p(3) });
  });

  it('the arrow keys do what the swipes do', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    fireEvent.keyDown(photo(`${p(1)}. Open photo`), { key: 'ArrowLeft' });
    expect(slots()).toEqual({ front: p(2), back: p(3), back2: p(1) });
    fireEvent.keyDown(photo(`${p(2)}. Open photo`), { key: 'ArrowRight' });
    expect(slots()).toEqual({ front: p(1), back: p(2), back2: p(3) });
    fireEvent.keyDown(photo(`Bring photo 3 of 3 to the front`), { key: 'ArrowLeft' });
    expect(slots()).toEqual({ front: p(3), back: p(1), back2: p(2) });
  });

  it('a single photo is not draggable: it only opens the viewer', () => {
    render(<PhotoStack images={urls(1)} title="Block Printing" />);
    const only = photo(`${p(1, 1)}. Open photo`);
    drag(only, 200, 80);
    pointer(only, 'pointerdown', 200); pointer(only, 'pointermove', 80);
    expect(only.hasAttribute('data-drag')).toBe(false);
    fireEvent.keyDown(only, { key: 'ArrowLeft' });
    expect(slots()).toEqual({ front: p(1, 1) });
  });

  it('the photos themselves cannot be dragged away as images by the browser', () => {
    expect(html(3).match(/draggable="false"/g)).toHaveLength(3);
  });
});

/** First-visit hint: on a touch screen the front photo nudges sideways once and a small "Swipe" label shows, so people learn the stack moves. */
describe('PhotoStack swipe hint', () => {
  let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
  const setup = (coarse = true) => {
    seen = null;
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q.includes('pointer: coarse'), media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof seen) { seen = cb; } observe() {} disconnect() {} unobserve() {} });
  };
  const scrollIntoView = () => act(() => { seen?.([{ isIntersecting: true }]); });
  const stack = () => document.querySelector('.ct-stack')!;
  const label = () => document.querySelector('.ct-swipe-hint');
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); window.localStorage.clear(); });

  it('shows the nudge and the label once the stack scrolls into view, then lets go after a few seconds', () => {
    vi.useFakeTimers(); setup();
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    expect(label()).toBeNull();
    scrollIntoView();
    expect(stack().getAttribute('data-hint')).toBe('true');
    expect(label()!.textContent).toMatch(/swipe/i);
    expect(label()!.getAttribute('aria-hidden')).toBe('true');
    act(() => { vi.advanceTimersByTime(3500); });
    expect(label()).toBeNull();
    expect(stack().hasAttribute('data-hint')).toBe(false);
  });

  it('shows it only the first time: the browser remembers it was shown', () => {
    vi.useFakeTimers(); setup();
    const first = render(<PhotoStack images={urls(3)} title="Block Printing" />);
    scrollIntoView();
    expect(label()).not.toBeNull();
    first.unmount();
    setup();
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    scrollIntoView();
    expect(label()).toBeNull();
  });

  it('goes away at the first touch', () => {
    setup();
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    scrollIntoView();
    pointer(photo(`${p(1)}. Open photo`), 'pointerdown', 100);
    expect(label()).toBeNull();
    expect(stack().hasAttribute('data-hint')).toBe(false);
  });

  it('is not shown with a mouse or with a single photo', () => {
    setup(false);
    const a = render(<PhotoStack images={urls(3)} title="Block Printing" />);
    scrollIntoView();
    expect(label()).toBeNull();
    a.unmount();
    setup();
    render(<PhotoStack images={urls(1)} title="Block Printing" />);
    scrollIntoView();
    expect(label()).toBeNull();
  });

  it('the page markup (before scripts run) never carries the hint', () => {
    expect(html(3)).not.toContain('ct-swipe-hint');
    expect(html(3)).not.toContain('data-hint');
  });

  it('is pure CSS motion that stops for people who asked for less movement, in the site type scale', () => {
    const css = readFileSync('src/components/class/CraftDetailTaped.css', 'utf8');
    expect(css).toMatch(/@keyframes ct-nudge/);
    expect(css).toMatch(/\.ct-stack\[data-hint="true"\] \.ct-photo\[data-slot="front"\]\s*\{[^}]*animation:[^}]*ct-nudge/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[^{]*\{[^}]*\.ct-stack\[data-hint="true"\] \.ct-photo\[data-slot="front"\]\s*\{\s*animation:\s*none/);
    expect(css).toMatch(/\.ct-swipe-hint\s*\{[^}]*font:\s*700 11px/);
  });
});

/** Photos are shown whole on phones, so the empty bars around them take the product-photo look: a blurred copy of the same photo behind it. */
describe('PhotoStack photo background', () => {
  it('puts a blurred copy of each photo behind it, the same .product-photo-bg the product cards use', () => {
    render(<PhotoStack images={urls(3)} title="Block Printing" />);
    const buttons = Array.from(document.querySelectorAll('.ct-photo'));
    expect(buttons).toHaveLength(3);
    for (const b of buttons) {
      const frame = b.querySelector('.ct-photo-frame')!;
      const real = frame.querySelector('img:not(.product-photo-bg)')!;
      const bg = frame.querySelector('img.product-photo-bg')!;
      expect(bg.getAttribute('src')).toBe(real.getAttribute('src'));
      expect(bg.getAttribute('alt')).toBe('');
      expect(bg.getAttribute('aria-hidden')).toBe('true');
      expect(bg.className).toContain('is-loaded');
      expect(real.getAttribute('alt')).toMatch(/Block Printing, photo \d of 3/); // the real photo stays the first image: it is what the page and screen readers see
      expect(frame.querySelector('img')).toBe(real);
    }
  });

  it('draws it in the stylesheet: behind the whole photo, clipped to the frame, hidden where the photo is cropped to fill', () => {
    const css = readFileSync('src/components/class/CraftDetailTaped.css', 'utf8');
    expect(css).toMatch(/\.ct-photo-frame\s*\{[^}]*position:\s*relative[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/\.ct-photo \.product-photo-bg\s*\{[^}]*object-fit:\s*cover/);
    expect(css).toMatch(/\.ct-photo-frame > img:not\(\.product-photo-bg\)\s*\{[^}]*position:\s*relative[^}]*z-index:\s*1/);
    expect(css).toMatch(/@media \(min-width: 901px\)\s*\{[^}]*\.ct-photo \.product-photo-bg\s*\{\s*display:\s*none/);
  });
});

