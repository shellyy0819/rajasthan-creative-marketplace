import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { WorkshopsEmptyState } from '@/components/WorkshopsEmptyState';
import { DataVersionProvider } from '@/components/DataVersion';
import { HostDraftReminder } from '@/components/HostDraftReminder';
import { HostWorkshopButton } from '@/components/HostWorkshopButton';
import { LiveCatalog } from '@/components/LiveCatalog';
import { JsonLd } from '@/components/JsonLd';
import { listWorkshops } from '@/lib/catalog';
import { listActiveCities } from '@/lib/cities';
import { getDataVersion } from '@/lib/data-version';
import { hasFilters, parseFilters } from '@/lib/filters';
import { hostPath, wantsHostForm } from '@/lib/host-link';
import { listActiveTopics } from '@/lib/topics';
import { breadcrumbJsonLd } from '@/lib/jsonld';
import { pageMetadata } from '@/lib/meta';
import { supportLine } from '@/lib/workshop-support';
import { getSignText } from '@/lib/workshop-sign';
import { contactEmail } from '@/lib/site';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const f = parseFilters(sp);
  // With no workshop at all the page is empty content (a "soft 404" to search engines): keep it out of the index until one exists.
  const none = !hasFilters(f) && (await listWorkshops()).length === 0;
  return pageMetadata({
    title: 'Creative workshops in India',
    description: 'Visiting India? Join hands-on crochet, painting and craft workshops hosted by local studios and cafés. Free and paid.',
    path: '/workshops',
    // The shared ?host=1 link is a way into the form, not a page of its own: its canonical stays /workshops and it is not indexed.
    noindex: hasFilters(f) || none || wantsHostForm(sp),
  });
}

export default async function WorkshopsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const f = parseFilters(sp);
  const [workshops, cities, version, topics, signText] = await Promise.all([listWorkshops({ ...f, includeEnded: true }), listActiveCities(), getDataVersion(), listActiveTopics(), getSignText()]);
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Workshops', path: '/workshops' }];
  const noneListed = workshops.length === 0 && !hasFilters(f);
  return (
    <DataVersionProvider version={version}>
      <HostDraftReminder />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <Breadcrumbs items={crumbs} />
      {/* On a phone the intro sits after the list (see WorkshopListings.css), so the first screen shows workshops; the markup keeps it once, in the header. */}
      <div className={noneListed ? 'ws-page' : 'ws-page ws-has-list'}>
        <div className="page-head ws-head">
          <span className="eyebrow">OUT OF THE SCROLL, INTO THE STUDIO</span>
          <h1>Creative workshops in India</h1>
          <p>Planning a trip to India? Make time for a hands-on workshop with local makers: try a craft, meet the people behind it and take home a memory made by hand.</p>
          <p className="ws-supports">{supportLine()}</p>
          {/* The button sits in the header on every screen, so it is the first thing to reach. */}
          <div className="ws-head-cta"><HostWorkshopButton className="button primary" contactEmail={contactEmail()} topics={topics} defaultOpen={wantsHostForm(sp) && !noneListed} initialPath={hostPath(sp)} prefill saveDraft shareable reminderTarget /></div>
        </div>
        {noneListed
          ? <WorkshopsEmptyState openHostForm={wantsHostForm(sp)} initialPath={hostPath(sp)} topics={topics} signText={signText} />
          : <>
              <LiveCatalog kind="workshops" initialItems={workshops} initialValues={f} cities={cities.map(c => ({ name: c.name, slug: c.slug, state: c.state }))} />
            </>}
      </div>
    </DataVersionProvider>
  );
}
