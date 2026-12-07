// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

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
    expect(out.match(/loading="eager"/g)).toHaveLength(1);
    expect(out.match(/loading="lazy"/g)).toHaveLength(2);
    const first = out.match(/<img[^>]*p1\.jpg[^>]*>/)![0];
    expect(first).toContain('loading="eager"');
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
