// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/artists/x', useRouter: () => ({ push: () => {} }) }));

/** The Host link on a workshop page opens /artists/[slug]: it must show a page at once and load its data once, in parallel. */
describe('opening a host or maker profile', () => {
  it('shows a skeleton page the moment the link is pressed, like the workshop page does', async () => {
    const { default: ArtistLoading } = await import('@/app/artists/[slug]/loading');
    const { container } = render(<ArtistLoading />);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/loading/i);
    expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(2);
  });
  it('reads the profile once per visit: the page title and the page body share one lookup', () => {
    expect(readFileSync('src/lib/artists.ts', 'utf8')).toMatch(/export const getArtist = cache\(/);
  });
  it('asks for the pieces, the hosted listings and the profile at the same time, not one after another', () => {
    const src = readFileSync('src/lib/artists.ts', 'utf8');
    expect(src).toMatch(/await Promise\.all\(\[\s*productsQuery/);
  });
});
