// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { ProductGallery } from '@/components/ProductGallery';
import { readCss } from './helpers/css';

afterEach(cleanup);

const IMGS = ['https://x.example/1.jpg', 'https://x.example/2.jpg', 'https://x.example/3.jpg'];
const mount = (images: string[]) => render(<ProductGallery images={images} alt="Pink Lily" fallback={<span data-testid="fallback">🌷</span>} />);
const frame = () => document.querySelector('.product-visual') as HTMLElement;
const viewer = () => screen.queryByRole('dialog');
const shown = () => viewer()!.querySelector('img')!.getAttribute('src');

describe('product photo, tapped', () => {
  it('opens the photo full screen with a cross, and arrows and a counter when there are several photos', () => {
    mount(IMGS);
    expect(viewer()).toBeNull();
    fireEvent.click(frame());
    const v = within(viewer()!);
    expect(shown()).toBe(IMGS[0]);
    expect(v.getByRole('button', { name: 'Close photo' })).toBeTruthy();
    expect(v.getByRole('button', { name: 'Next photo' })).toBeTruthy();
    expect(v.getByRole('button', { name: 'Previous photo' })).toBeTruthy();
    fireEvent.click(v.getByRole('button', { name: 'Next photo' }));
    expect(shown()).toBe(IMGS[1]);
  });
  it('opens on the photo that is showing, not always the first', () => {
    mount(IMGS);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(viewer()).toBeNull();
    fireEvent.click(frame());
    expect(shown()).toBe(IMGS[1]);
  });
  it('a single photo opens with a cross and no arrows', () => {
    mount([IMGS[0]]);
    fireEvent.click(frame());
    const v = within(viewer()!);
    expect(v.getByRole('button', { name: 'Close photo' })).toBeTruthy();
    expect(v.queryByRole('button', { name: 'Next photo' })).toBeNull();
    expect(shown()).toBe(IMGS[0]);
  });
  it('the cross and Esc close it', () => {
    mount(IMGS);
    fireEvent.click(frame());
    fireEvent.click(within(viewer()!).getByRole('button', { name: 'Close photo' }));
    expect(viewer()).toBeNull();
    fireEvent.click(frame());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(viewer()).toBeNull();
  });
  it('using the carousel arrows, dots or thumbnails does not open it', () => {
    mount(IMGS);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    fireEvent.click(document.querySelector('.gallery-dot')!);
    fireEvent.click(document.querySelector('.gallery-thumb')!);
    expect(viewer()).toBeNull();
  });
  it('Enter on the focused photo opens it, for keyboard users', () => {
    mount(IMGS);
    fireEvent.keyDown(frame(), { key: 'Enter' });
    expect(viewer()).not.toBeNull();
  });
  it('a product with no photo opens nothing', () => {
    mount([]);
    fireEvent.click(frame());
    expect(viewer()).toBeNull();
  });
});

describe('product photo on a phone', () => {
  it('is taller than 260px and runs edge to edge', () => {
    const css = readCss();
    expect(css).toMatch(/@media\(max-width:700px\)\{[^@]*\.detail \.product-visual,\.detail \.detail-art\{height:clamp\(340px,125vw,600px\)/);
    expect(css).toMatch(/@media\(max-width:700px\)\{[^@]*\.detail \.gallery\{margin-inline:-6\.8182%/);
  });
});
