import { auth } from '@/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { ChristmasFindsForm } from '@/components/ChristmasFindsForm';
import { ChristmasPaintingsRefresh } from '@/components/ChristmasPaintingsRefresh';
import { EmailSettingsForm } from '@/components/EmailSettingsForm';
import { ExtraAreasForm } from '@/components/ExtraAreasForm';
import { FairSettingsForm } from '@/components/FairSettingsForm';
import { HomeSettingsForm } from '@/components/HomeSettingsForm';
import { ShareSettingsForm } from '@/components/ShareSettingsForm';
import { TrendSettingsForm } from '@/components/TrendSettingsForm';
import { requireAdminPage } from '@/lib/admin-page';
import { listCategories } from '@/lib/categories';
import { listChristmasFinds } from '@/lib/christmas-finds';
import { getExtraAreas } from '@/lib/extra-areas';
import { getFairSettings } from '@/lib/fair-settings';
import { getHomeSettings } from '@/lib/home-settings';
import { hostConfig } from '@/lib/hosts';
import { getEmailSettings } from '@/lib/settings';
import { getShareSettings } from '@/lib/share-settings';
import { getTrendSettings } from '@/lib/trend-settings';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireAdminPage(); // admin only; sellers get a 404 here
  const session = await auth();
  const crumbs = [{ name: 'Home', path: hostConfig().publicOrigin ?? '/' }, { name: 'Dashboard', path: '/dashboard' }, { name: 'Settings', path: '/dashboard/settings' }];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <section className="admin-posts">
        <div className="page-head">
          <h1>Settings</h1>
          <p>Site-wide options for administrators.</p>
        </div>
        <EmailSettingsForm initial={await getEmailSettings()} adminEmail={session?.user?.email ?? ''} />
        <TrendSettingsForm initial={await getTrendSettings()} />
        <FairSettingsForm initial={await getFairSettings()} fairUrl={`${hostConfig().publicOrigin ?? ''}/fair`} />
        <HomeSettingsForm initial={await getHomeSettings()} />
        <ChristmasFindsForm
          initial={(await listChristmasFinds()).map(p => ({ id: p.id, name: p.name, category: p.category, pricePaise: p.pricePaise }))}
          categories={await listCategories()}
        />
        <ChristmasPaintingsRefresh />
        <ShareSettingsForm initial={await getShareSettings()} />
        <ExtraAreasForm initial={await getExtraAreas()} />
      </section>
    </>
  );
}
