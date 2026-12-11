import { WorkshopsEmptyState } from '@/components/WorkshopsEmptyState';
import { LiveCatalog } from '@/components/LiveCatalog';
import { listWorkshops } from '@/lib/catalog';
import { listActiveCities } from '@/lib/cities';
import { hasFilters, parseFilters } from '@/lib/filters';
import { hostPath, wantsHostForm } from '@/lib/host-link';
import { listActiveTopics } from '@/lib/topics';
import { getSignText } from '@/lib/workshop-sign';

/** The list under the header on a page that opened the host form first: read here, so the page above does not wait for it. `formOpen`: the header's form is already open, so the empty state does not open a second one. */
export async function WorkshopsBody({ f, sp, topics, formOpen }: { f: ReturnType<typeof parseFilters>; sp: Record<string, string | string[] | undefined>; topics: Awaited<ReturnType<typeof listActiveTopics>>; formOpen: boolean }) {
  const [workshops, cities, signText] = await Promise.all([listWorkshops({ ...f, includeEnded: true }), listActiveCities(), getSignText()]);
  const noneListed = workshops.length === 0 && !hasFilters(f);
  if (noneListed) return <WorkshopsEmptyState openHostForm={!formOpen && wantsHostForm(sp)} initialPath={hostPath(sp)} topics={topics} signText={signText} />;
  return <LiveCatalog kind="workshops" initialItems={workshops} initialValues={f} cities={cities.map(c => ({ name: c.name, slug: c.slug, state: c.state }))} />;
}
