import { Breadcrumbs } from '@/components/Breadcrumbs';
import { LeadKeysForm } from '@/components/LeadKeysForm';
import { LeadsAdmin } from '@/components/LeadsAdmin';
import { requireAdminPage } from '@/lib/admin-page';
import { hostConfig } from '@/lib/hosts';
import { getLeadSettings, leadCountsByKey, listLeadsAdmin } from '@/lib/lead-settings';

export const dynamic = 'force-dynamic';

export default async function LeadsPage() {
  await requireAdminPage(); // admin only; sellers get a 404 here
  const crumbs = [{ name: 'Home', path: hostConfig().publicOrigin ?? '/' }, { name: 'Dashboard', path: '/dashboard' }, { name: 'Leads', path: '/dashboard/leads' }];
  const { keys } = await getLeadSettings();
  const [{ rows, total }, counts] = await Promise.all([listLeadsAdmin(), leadCountsByKey(keys)]);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <section className="admin-posts">
        <div className="page-head">
          <h1>Leads</h1>
          <p>Visits that came from a marketing link, such as an Instagram bio or a friend’s message. Choose which link keys to track below; each lead keeps those keys and their values.</p>
        </div>
        <LeadKeysForm initial={keys} />
        <div className="admin-grid admin-grid-solo">
          <LeadsAdmin rows={rows} total={total} keys={keys} counts={counts} />
        </div>
      </section>
    </>
  );
}
