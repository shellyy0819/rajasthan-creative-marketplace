// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PhotoButton } from '@/components/PhotoButton';

afterEach(cleanup);

describe('PhotoButton', () => {
  it('renders just the children when there is no photo', () => {
    render(<PhotoButton images={[undefined]} label="Bag"><span>x</span></PhotoButton>);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('opens the full photo, moves between photos, and closes with Escape', () => {
    render(<PhotoButton images={['/a.png', '/b.png']} label="Bag"><span>thumb</span></PhotoButton>);
    fireEvent.click(screen.getByRole('button', { name: 'View photo of Bag' }));
    const dlg = screen.getByRole('dialog');
    expect(dlg.querySelector('img')!.getAttribute('src')).toBe('/a.png');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(dlg.querySelector('img')!.getAttribute('src')).toBe('/b.png');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('has no arrows for a single photo, and a click outside the photo closes it', () => {
    render(<PhotoButton images={['/a.png']} label="Bag"><span>thumb</span></PhotoButton>);
    fireEvent.click(screen.getByRole('button', { name: 'View photo of Bag' }));
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  // jsdom has no PointerEvent, and React only reads the type and the coordinates, so a MouseEvent with the pointer type does the job.
  const pointer = (el: Element, type: 'pointerdown' | 'pointerup' | 'pointercancel', x: number, y = 300) => fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  const swipe = (el: Element, from: number, to: number, dy = 0) => { pointer(el, 'pointerdown', from); pointer(el, 'pointerup', to, 300 + dy); };
  const open = (images: string[]) => {
    render(<PhotoButton images={images} label="Bag"><span>thumb</span></PhotoButton>);
    fireEvent.click(screen.getByRole('button', { name: 'View photo of Bag' }));
    const dlg = screen.getByRole('dialog');
    return { dlg, src: () => dlg.querySelector('img')!.getAttribute('src') };
  };
  it('moves to the next photo when a finger swipes left, and to the previous one when it swipes right', () => {
    const { dlg, src } = open(['/a.png', '/b.png', '/c.png']);
    swipe(dlg, 250, 120);
    expect(src()).toBe('/b.png');
    swipe(dlg, 120, 250);
    expect(src()).toBe('/a.png');
    swipe(dlg, 120, 250); // from the first photo, right wraps to the last, like the arrow button
    expect(src()).toBe('/c.png');
  });
  it('ignores a short move, a mostly vertical one and a cancelled one', () => {
    const { dlg, src } = open(['/a.png', '/b.png']);
    swipe(dlg, 200, 170);
    swipe(dlg, 250, 150, 140);
    pointer(dlg, 'pointerdown', 250); pointer(dlg, 'pointercancel', 100); pointer(dlg, 'pointerup', 100);
    expect(src()).toBe('/a.png');
  });
  it('does not try to swipe a single photo', () => {
    const { dlg, src } = open(['/a.png']);
    swipe(dlg, 250, 100);
    expect(src()).toBe('/a.png');
  });
});
