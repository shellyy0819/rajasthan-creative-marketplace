import { Breadcrumbs } from '@/components/Breadcrumbs';

/**
 * Shown the moment a city or state link is clicked, while the page's listings load: the trail and the page's frame are there at once and only the list is a placeholder.
 * A city or state page is built on the server on every visit, so without this the home page stays as it was, with no sign of a click, until all of it is ready.
 * The name is not known here (a loading file does not see the address), so the trail ends with a neutral crumb.
 */
export function PlaceLoading({ kind }: { kind: 'city' | 'state' }) {
  const crumbs = [{ name: 'Home', path: '/' }, { name: kind === 'city' ? 'City' : 'State', path: '/' }];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="page-head" aria-busy="true">
        <p className="sr-only" role="status">Loading {kind === 'city' ? 'city' : 'state'}</p>
        <span className="skeleton skeleton-line" aria-hidden="true" />
        <span className="skeleton skeleton-title" aria-hidden="true" />
      </div>
      <section className="section" aria-hidden="true">
        <div className="product-grid">
          {[0, 1, 2, 3].map(i => <span key={i} className="skeleton skeleton-card" />)}
        </div>
      </section>
    </>
  );
}
