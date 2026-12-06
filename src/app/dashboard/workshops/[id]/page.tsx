import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { ClassDetail } from '@/components/class/ClassDetail';
import { ClassDetailTaped } from '@/components/class/ClassDetailTaped';
import { CraftDetail } from '@/components/class/CraftDetail';
import { CraftDetailTaped } from '@/components/class/CraftDetailTaped';
import { DesignPreviewBar } from '@/components/DesignPreviewBar';
import { WorkshopPreviewBar } from '@/components/WorkshopPreviewBar';
import { requireAdminPage } from '@/lib/admin-page';
import { workshopSlug } from '@/lib/catalog-shared';
import { getWorkshopPreview } from '@/lib/catalog';
import { hostConfig } from '@/lib/hosts';
import { getWorkshopHostPhoto } from '@/lib/workshop-host';
import { isCurrent } from '@/lib/workshop-listing';
import { designForRequest } from '@/lib/workshop-design-request';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ id: string }> };

const NOTE: Record<string, string> = {
  DRAFT: 'Preview of a Draft. Visitors cannot see this page until it is published.',
  ARCHIVED: 'Preview of an Archived listing. It is hidden: visitors cannot see this page.',
  APPROVED: 'Preview. This is how visitors see this published page.',
};

/**
 * Admin preview of a workshop: the real public page (the same layout components), for a listing in any status. It uses the public view of the
 * listing, so it never shows more than the real page would, and the page is switched off (inert) so nothing in it can be booked or contacted.
 */
export default async function WorkshopPreviewPage({ params }: Props) {
  await requireAdminPage(); // admin only; sellers get a 404 here
  const w = await getWorkshopPreview((await params).id);
  if (!w) notFound();
  const ended = !isCurrent(w);
  const isClass = w.kind === 'class' || w.mode === 'online';
  const { design, previewing } = await designForRequest();
  // A published listing while the admin previews the new design looks exactly like the public page (no breadcrumbs, bar or note), with only the Stop preview button.
  // Drafts and archived listings have no public page, so this page keeps its bar with Edit and the other admin actions for them.
  const asVisitors = previewing && w.status === 'APPROVED';
  const note = NOTE[w.status] ?? 'Preview.';
  const origin = hostConfig().publicOrigin ?? '';
  const crumbs = [{ name: 'Home', path: origin || '/' }, { name: 'Dashboard', path: '/dashboard' }, { name: 'Workshops', path: '/dashboard/workshops' }, { name: w.title, path: `/dashboard/workshops/${w.id}` }];
  return (
    <>
      {asVisitors ? <DesignPreviewBar /> : <Breadcrumbs items={crumbs} />}
      {!asVisitors && <WorkshopPreviewBar id={w.id} title={w.title} status={w.status} ended={ended} publicUrl={w.status === 'APPROVED' ? `${origin}/workshops/${workshopSlug(w)}` : undefined} bookings={w.seats != null && w.kind !== 'class' ? w.booked : undefined} />}
      {!asVisitors && <p className="ws-preview-note" role="status">{note} The buttons on the page are switched off here.</p>}
      <div className="ws-preview-page" inert>
        {isClass
          ? design === 'taped' ? <ClassDetailTaped w={w} ended={ended} hostPhoto={await getWorkshopHostPhoto(w.id)} /> : <ClassDetail w={w} ended={ended} hostPhoto={await getWorkshopHostPhoto(w.id)} />
          : design === 'taped' ? <CraftDetailTaped w={w} ended={ended} /> : <CraftDetail w={w} ended={ended} />}
      </div>
    </>
  );
}
