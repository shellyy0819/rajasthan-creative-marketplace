import { Breadcrumbs } from '@/components/Breadcrumbs';
import { WorkshopsListSkeleton } from '@/components/WorkshopsListSkeleton';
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
        <WorkshopsListSkeleton />
      </div>
    </>
  );
}
