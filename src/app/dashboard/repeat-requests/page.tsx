import { Breadcrumbs } from '@/components/Breadcrumbs';
import { RepeatRequestsAdmin } from '@/components/RepeatRequestsAdmin';
import { requireAdminPage } from '@/lib/admin-page';
import { hostEmailFor } from '@/lib/booking-notify';
import { hostConfig } from '@/lib/hosts';
import { listRepeatRequestsAdmin, listWorkshopHostNames } from '@/lib/repeat-requests';
import { needsPassOn } from '@/lib/repeat-requests-shared';

export const dynamic = 'force-dynamic';

export default async function RepeatRequestsPage() {
  await requireAdminPage(); // admin only; sellers get a 404 here
  const crumbs = [{ name: 'Home', path: hostConfig().publicOrigin ?? '/' }, { name: 'Dashboard', path: '/dashboard' }, { name: 'Repeat requests', path: '/dashboard/repeat-requests' }];
  const rows = await listRepeatRequestsAdmin();
  // A host's address is looked up for admins only, and only for requests that need passing on.
  const ids = [...new Set(rows.filter(needsPassOn).map(r => r.workshopId))];
  const hostEmails = Object.fromEntries(await Promise.all(ids.map(async id => [id, await hostEmailFor(id)] as const)));
  const hosts = await listWorkshopHostNames([...new Set(rows.map(r => r.workshopId))]);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <section className="admin-posts">
        <div className="page-head">
          <h1>Repeat requests</h1>
          <p>People who asked a host to run an ended workshop again, or to say when the next one is. Each one confirmed their email first. The visitor’s phone number is shown here only: hosts never see it.</p>
        </div>
        <div className="admin-grid admin-grid-solo">
          <RepeatRequestsAdmin rows={rows} hostEmails={hostEmails} hosts={hosts} />
        </div>
      </section>
    </>
  );
}
