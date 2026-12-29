import { notFound } from 'next/navigation';
import Link from 'next/link';
import { AnalyticsPeriodSelect } from '@/components/AnalyticsPeriodSelect';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { SellerAnalytics } from '@/components/SellerAnalytics';
import { SellerTabs } from '@/components/SellerTabs';
import { requireStaffPage } from '@/lib/admin-page';
import { hostConfig } from '@/lib/hosts';
import { sellerAnalytics } from '@/lib/seller-analytics';
import { resolveAnalyticsTarget } from '@/lib/seller-analytics-access';
import { getProfileById } from '@/lib/users';

// Per-request: it reads the session. The Compare select uses useSearchParams, which is fine on a dynamic page (no Suspense boundary needed).
export const dynamic = 'force-dynamic';

export default async function AnalysisPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const user = await requireStaffPage(); // never rely on the layout alone
  const sp = await searchParams;
  const target = await resolveAnalyticsTarget(user, sp.seller);
  if (!target) notFound(); // gate failed: no report query runs
  const isAdmin = user.role === 'admin';
  const [data, viewed] = await Promise.all([
    sellerAnalytics({ sellerId: target.sellerId, period: sp.period }),
    target.preview ? getProfileById(target.sellerId) : Promise.resolve(null),
  ]);
  const home = hostConfig().publicOrigin ?? '/';
  const crumbs = isAdmin
    ? [{ name: 'Home', path: home }, { name: 'Dashboard', path: '/dashboard' }, { name: 'Users', path: '/dashboard/users' }, { name: 'Analytics', path: '/dashboard/analysis' }]
    : [{ name: 'Home', path: home }, { name: 'My analysis', path: '/dashboard/analysis' }];
  const select = <AnalyticsPeriodSelect periods={data.periods} value={data.period} />;
  return (
    <>
      <Breadcrumbs items={crumbs} />
      {/* An admin is not the seller, so the seller's own tabs (links to the admin's own lists) are left out. */}
      <div className="an-tabrow">
        {!isAdmin && <SellerTabs current="analysis" analysis />}
        {viewed && <p className="an-viewing">Viewing {viewed.displayName}. <Link href="/dashboard/users">Back to Users</Link></p>}
        {select}
      </div>
      <SellerAnalytics data={data} preview={target.preview} />
    </>
  );
}
