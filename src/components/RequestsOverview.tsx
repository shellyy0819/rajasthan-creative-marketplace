import Link from 'next/link';
import type { CityRequest } from '@/lib/city-requests';
import type { ListingRequest } from '@/lib/listing-requests';
import { needsPassOn, type AdminRepeatRequest } from '@/lib/repeat-requests-shared';
import type { WorkshopRequest } from '@/lib/workshop-requests';

/** How many of each kind are listed here; the rest are in that kind's own tab. */
export const PREVIEW = 15;
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const CITY_LABEL = { live: 'Auto-approved', approved: 'Confirmed', removed: 'Removed' } as const;
const CITY_PILL = { live: 'received', approved: 'confirmed', removed: 'removed' } as const;

function Block<T extends { id: string }>({ title, items, href, tab, empty, line }: { title: string; items: T[]; href: string; tab: string; empty: string; line: (r: T) => React.ReactNode }) {
  const shown = items.slice(0, PREVIEW);
  return (
    <section className="requests-block" aria-labelledby={`req-${href.split('/').pop()}`}>
      <h2 id={`req-${href.split('/').pop()}`}>{title} <span className="requests-count">{items.length}</span></h2>
      {items.length === 0 ? <p className="form-note">{empty}</p> : (
        <ol className="requests-list">{shown.map(r => <li key={r.id}>{line(r)}</li>)}</ol>
      )}
      {items.length > shown.length && <p className="form-note">and {items.length - shown.length} more: open the {tab} tab to see them all.</p>}
    </section>
  );
}

/** Every kind of request people have sent, one heading per kind with the requests numbered under it, newest first. Acting on one happens in that kind's own tab. */
export function RequestsOverview({ cities, listings, workshops, repeats }: { cities: CityRequest[]; listings: ListingRequest[]; workshops: WorkshopRequest[]; repeats?: AdminRepeatRequest[] }) {
  const lost = (repeats ?? []).filter(needsPassOn);
  const notSent = lost.filter(r => r.mailState === 'not_sent').length;
  return (
    <div className="requests-overview">
      {lost.length > 0 && (
        <p className="admin-error requests-alert" role="status">
          <b>{lost.length} repeat request{lost.length === 1 ? '' : 's'} did not reach {lost.length === 1 ? 'its' : 'their'} host.</b> Email not sent: {notSent} · Sent to team only: {lost.length - notSent}
          <Link href="/dashboard/repeat-requests">Open Repeat requests to pass them on</Link>
        </p>
      )}
      <Block title="New city" items={cities} href="/dashboard/city-requests" tab="City requests" empty="No new city requests."
        line={r => <><b>{r.name}</b>{r.state ? `, ${r.state}` : ''} <span className="muted">· added by {r.requestedByName || r.requestedBy} · {day(r.createdAt)}</span> <span className={`status-pill ${CITY_PILL[r.status]}`}>{CITY_LABEL[r.status]}</span></>} />
      <Block title="Listing requests" items={listings} href="/dashboard/listing-requests" tab="Listing requests" empty="No listing requests."
        line={r => <><b>{r.businessName}</b> <span className="muted">· {r.ownerName} · {day(r.createdAt)}</span> <span className={`status-pill ${r.status === 'confirmed' ? 'confirmed' : 'received'}`}>{r.status === 'confirmed' ? 'Confirmed' : 'Received'}</span></>} />
      <Block title="Workshop requests" items={workshops} href="/dashboard/workshop-requests" tab="Workshop requests" empty="No workshop requests."
        line={r => <><b>{r.title}</b> <span className="muted">· {r.hostName}, {r.city} · {day(r.startDate)}</span> <span className={`status-pill ${r.status === 'received' ? 'confirmed' : 'received'}`}>{r.status === 'received' ? 'Received' : 'Email not confirmed'}</span></>} />
      {repeats && (
        <Block title="Repeat requests" items={repeats} href="/dashboard/repeat-requests" tab="Repeat requests" empty="No repeat requests."
          line={r => <><b>{r.workshopTitle}</b> <span className="muted">· {r.name} asked {r.kind === 'again' ? 'to run it again' : 'for the next date'} · {day(r.createdAt)}</span> <span className={`status-pill ${r.closedAt ? 'closed' : r.mailState === 'sent' ? 'confirmed' : r.mailState === 'sent_to_team' ? 'received' : 'removed'}`}>{r.closedAt ? 'Closed' : r.mailState === 'sent' ? 'Sent to host' : r.mailState === 'sent_to_team' ? 'Sent to team only' : 'Email not sent'}</span></>} />
      )}
    </div>
  );
}
