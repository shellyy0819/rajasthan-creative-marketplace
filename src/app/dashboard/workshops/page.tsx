import { cookies } from 'next/headers';
import { auth } from '@/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { SignTextAdmin } from '@/components/SignTextAdmin';
import { WorkshopDesignAdmin } from '@/components/WorkshopDesignAdmin';
import { WorkshopsAdmin } from '@/components/WorkshopsAdmin';
import { DESIGN_PREVIEW_COOKIE, chooseDesign, getWorkshopDesignSetting } from '@/lib/workshop-design';
import { getSignText } from '@/lib/workshop-sign';
import { requireAdminPage } from '@/lib/admin-page';
import { listAdminWorkshops } from '@/lib/catalog';
import { hostConfig } from '@/lib/hosts';
import { listActiveTopics } from '@/lib/topics';
import { findCityByLabel } from '@/lib/cities';
import { listWorkshopRequests } from '@/lib/workshop-requests';

export const dynamic = 'force-dynamic';

export default async function WorkshopsDashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage(); // admin only; sellers get a 404 here
  const sp = await searchParams;
  const from = typeof sp.from === 'string' ? sp.from : undefined;
  const editId = typeof sp.edit === 'string' ? sp.edit : undefined; // the preview page's Edit button
  const [workshops, topics, requests, signText, { design: liveDesign }, session, cookieStore] = await Promise.all([listAdminWorkshops(), listActiveTopics(), from ? listWorkshopRequests() : Promise.resolve([]), getSignText(), getWorkshopDesignSetting(), auth(), cookies()]);
  // True only for the admin who switched the preview on: the cookie counts for an active admin, and only while the new design is not live yet.
  const previewing = chooseDesign(liveDesign, cookieStore.get(DESIGN_PREVIEW_COOKIE)?.value, session).previewing;
  // A request can be turned into a listing again while its listing is a Draft or has ended (a new run); a live published one cannot be duplicated.
  const fromRequest = requests.find(r => r.id === from && (r.status !== 'listed' || r.listedStatus === 'DRAFT' || r.listedEnded));
  // The city the host typed, when it is one we already have: it opens chosen, with no search to wait for. Anything else stays as text to be replaced by a pick.
  const known = fromRequest?.city ? await findCityByLabel(fromRequest.city) : undefined;
  const requestCity = known ? { id: known.id, label: known.state ? `${known.name}, ${known.state}` : known.name } : undefined;
  const presetStatus = sp.status === 'APPROVED' ? 'APPROVED' : undefined; // the Published choice on a request opens the form with Published preselected
  const crumbs = [{ name: 'Home', path: hostConfig().publicOrigin ?? '/' }, { name: 'Dashboard', path: '/dashboard' }, { name: 'Workshops', path: '/dashboard/workshops' }];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <section className="admin-posts">
        <div className="page-head">
          <h1>Workshops</h1>
          <p>Every workshop, meetup, pop-up, flea market and online class. A new listing is a Draft: it is not public until you set it to Published. Archived hides it again.</p>
        </div>
        <div className="admin-grid admin-grid-solo">
          <WorkshopDesignAdmin live={liveDesign} previewing={previewing} />
          <SignTextAdmin initial={signText} />
          <WorkshopsAdmin initial={workshops} topics={topics} fromRequest={fromRequest} requestCity={requestCity} presetStatus={presetStatus} editId={editId} />
        </div>
      </section>
    </>
  );
}
