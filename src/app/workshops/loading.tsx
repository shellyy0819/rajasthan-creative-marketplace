import { Breadcrumbs } from '@/components/Breadcrumbs';
import Link from 'next/link';
import { HOST_PARAM } from '@/lib/host-link';
import { supportLine } from '@/lib/workshop-support';

/**
 * Shown the moment the workshops page is opened, while the listings load: the breadcrumbs, the eyebrow, the title and the intro are
 * there at once (none of them depend on the data), the Host a workshop button is a real link (the page swaps in the form button with the same look, so nothing jumps), the search box and Filters button are the real look (the dropdowns need the data), and only the list rows are placeholders.
 * No spinner: nothing blocks the page.
 */
export default function WorkshopsLoading() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Workshops', path: '/workshops' }];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="ws-page ws-has-list">
        <div className="page-head ws-head">
          <span className="eyebrow">OUT OF THE SCROLL, INTO THE STUDIO</span>
          <h1>Creative workshops in India</h1>
          <p>Planning a trip to India? Make time for a hands-on workshop with local makers: try a craft, meet the people behind it and take home a memory made by hand.</p>
          <p className="ws-supports">{supportLine()}</p>
          <div className="ws-head-cta"><Link className="button primary" href={`/workshops?${HOST_PARAM}=in-person`}>Host a workshop <span>↗</span></Link></div>
        </div>
        <section className="workshop-band ws-list-band" aria-busy="true">
          <p className="sr-only" role="status">Loading workshops</p>
          <form className="filters ws-filters" action="/workshops" method="get" role="search">
            <input name="q" maxLength={100} placeholder="Search workshops…" aria-label="Search workshops" />
            <button type="button" className="filters-toggle" aria-disabled="true" tabIndex={-1}>
              <svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M1 3.5h12M1 10.5h12" /><circle cx="4.5" cy="3.5" r="1.6" fill="var(--white)" /><circle cx="9.5" cy="10.5" r="1.6" fill="var(--white)" /></svg>
              Filters
            </button>
            <button type="submit" className="filters-submit">Search</button>
          </form>
          <div className="workshop-list" aria-hidden="true">
            {[0, 1, 2, 3].map(i => <span key={i} className="skeleton skeleton-workshop" />)}
          </div>
        </section>
      </div>
    </>
  );
}
