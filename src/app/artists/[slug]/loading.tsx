import { Breadcrumbs } from '@/components/Breadcrumbs';

/**
 * Shown the moment a host, instructor or maker link is pressed, while the profile loads: breadcrumbs and a hero frame (picture, name lines),
 * so the page answers at once and nothing jumps when the real one arrives. No spinner: nothing blocks the page.
 */
export default function ArtistLoading() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' }, { name: 'Profile', path: '/shop' }];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="artist-hero" aria-busy="true">
        <p className="sr-only" role="status">Loading profile</p>
        <div className="artist-skeleton" aria-hidden="true">
          <span className="skeleton skeleton-line short" />
          <span className="skeleton skeleton-line title" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line" />
        </div>
      </div>
    </>
  );
}
