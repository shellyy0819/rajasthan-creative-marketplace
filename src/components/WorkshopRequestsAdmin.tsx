import { instagramUrl } from '@/lib/social';
import { KIND_LABEL, type WorkshopRequest } from '@/lib/workshop-requests';
import { describeSchedule, summarizePrices } from '@/lib/workshop-listing';
import { discountUntilLabel } from '@/lib/workshop-discount';
import { RequestStatusSelect } from './RequestStatusSelect';
import { RichText } from './RichText';
import './AdminTableControls.css';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const safeWebsite = (u: string) => (/^https?:\/\//i.test(u) ? u : undefined);

function dates(r: WorkshopRequest) {
  if (r.mode === 'online') return `${r.schedule ? describeSchedule(r.schedule) : 'Schedule not given'}, ${r.endsOn && r.endsOn !== r.startDate ? `from ${day(r.startDate)} to ${day(r.endsOn)}` : `on ${day(r.startDate)} only`}`;
  const range = r.startDate === r.endDate ? day(r.startDate) : `${day(r.startDate)} to ${day(r.endDate)}`;
  const time = r.startTime ? ` · ${r.startTime}${r.endTime ? `–${r.endTime}` : ''}` : r.endTime ? ` · until ${r.endTime}` : '';
  return range + time;
}

/** Host-a-workshop submissions, newest first. An admin reads one and, if it fits, creates the workshop. */
export function WorkshopRequestsAdmin({ requests }: { requests: WorkshopRequest[] }) {
  if (!requests.length) return <p className="empty">No workshop requests yet.</p>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Received</th><th>Event</th><th>When</th><th>Where</th><th>Seats / price</th><th>Host</th><th>Photos</th><th>Contact</th><th>Status</th><th>Listing</th></tr></thead>
        <tbody>
          {requests.map(r => {
            const site = r.website ? safeWebsite(r.website) : undefined;
            return (
              <tr key={r.id}>
                <td>{when(r.createdAt)}</td>
                <td><b>{r.title}</b> <small className="muted">({KIND_LABEL[r.kind]}{r.topic ? ` · ${r.topic}` : ''})</small><br />{r.description}
                  {r.mode === 'online' && <><br /><small className="muted">{[r.level && `Level: ${r.level}`, r.languages.length > 0 && `Languages: ${r.languages.join(', ')}`, r.freeTrial && 'Free trial'].filter(Boolean).join(' · ')}</small></>}
                  {r.mode === 'online' && r.experience && <div className="muted request-rich"><small>Experience</small><RichText value={r.experience} /></div>}
                  {r.mode === 'online' && r.certifications && <div className="muted request-rich"><small>Certifications</small><RichText value={r.certifications} /></div>}
                  {r.notes && <><br /><small className="muted">Note: {r.notes}</small></>}</td>
                <td>{dates(r)}</td>
                <td>{r.mode === 'online' ? <>{`Online${r.platform ? ` · ${r.platform}` : ''}`}{r.city && <><br /><small className="muted">Instructor in {r.city}</small></>}{r.joinLink && <><br /><a href={r.joinLink} target="_blank" rel="noreferrer">Meeting link</a></>}</> : `${r.venue}, ${r.city}`}</td>
                <td>{r.prices.length ? summarizePrices(r.prices).all.map(p => <div key={p}>{p}</div>) : <>{r.mode === 'online' ? '' : `${r.seats ?? 'Open'} · `}{r.priceType === 'PAID' && r.pricePaise != null ? `Rs. ${r.pricePaise / 100}` : 'Free'}</>}{r.discountPricePaise ? <div className="muted">Discount Rs. {r.discountPricePaise / 100}{r.discountUntil ? ` till ${discountUntilLabel(r.discountUntil)}` : ''}{r.discountCondition ? `. Condition: ${r.discountCondition}` : ''}</div> : null}</td>
                <td>{r.hostName}<br />{r.instagram && <a href={instagramUrl(r.instagram)} target="_blank" rel="noreferrer">{r.instagram}</a>}{site && <> <a href={site} target="_blank" rel="noreferrer">{site.replace(/^https?:\/\//i, '')}</a></>}</td>
                <td>{r.images.length ? r.images.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer">{i ? ', ' : ''}Photo {i + 1}</a>) : '—'}</td>
                <td>{r.contactName}<br /><a href={`tel:${r.phone}`}>{r.phone}</a>{r.phonePublic && <small className="muted"> (shown to the audience)</small>}<br /><a href={`mailto:${r.email}`}>{r.email}</a>{r.whatsapp && <><br /><a href={`https://wa.me/${r.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a></>}{!r.emailVerified && <><br /><small className="muted">Email not confirmed (the code email could not be sent)</small></>}</td>
                <td><RequestStatusSelect request={{ id: r.id, title: r.title, status: r.status, listedWorkshopId: r.listedWorkshopId, listedStatus: r.listedStatus }} /></td>
                <td>{r.status === 'listed'
                  ? <><small className="muted">Listed as {r.listedWorkshopId}{r.listedStatus === 'DRAFT' ? ' (draft)' : r.listedEnded ? ' (ended)' : ''}</small>{(r.listedStatus === 'DRAFT' || r.listedEnded) && <><br /><a className="button" href={`/dashboard/workshops?from=${r.id}`}>{r.listedEnded && r.listedStatus !== 'DRAFT' ? 'Duplicate' : 'Duplicate draft'}</a></>}</>
                  : <a className="button" href={`/dashboard/workshops?from=${r.id}`}>Create listing</a>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
