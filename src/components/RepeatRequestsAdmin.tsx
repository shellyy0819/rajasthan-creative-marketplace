'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MailDraftDialog } from './MailDraftDialog';
import { Toast, type ToastState } from './Toast';
import { passOnDraft } from '@/lib/mail-drafts';
import { KIND_ASKED, needsPassOn, summarizeByWorkshop, type AdminRepeatRequest, type MailState } from '@/lib/repeat-requests-shared';
import './AdminTableControls.css';

const PAGE = 50;
const at = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const PILL: Record<MailState, { label: string; cls: string }> = {
  sent: { label: 'Sent to host', cls: 'confirmed' },
  sent_to_team: { label: 'Sent to team only', cls: 'received' },
  not_sent: { label: 'Email not sent', cls: 'removed' },
};
const pill = (r: AdminRepeatRequest) => (r.closedAt ? { label: 'Closed', cls: 'closed' } : PILL[r.mailState]);

/**
 * Confirmed "Pre-book the next one" requests, for admins. This is the only place the visitor's phone number is shown.
 * A request whose host did not get the email can be passed on by hand (a draft to write and send from the admin's own mail app).
 */
export function RepeatRequestsAdmin({ rows, hostEmails, hosts = {} }: { rows: AdminRepeatRequest[]; hostEmails: Record<string, string | null>; hosts?: Record<string, string> }) {
  const router = useRouter();
  const [only, setOnly] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [pass, setPass] = useState<AdminRepeatRequest | null>(null);
  const [pending, setPending] = useState('');
  const [toast, setToast] = useState<ToastState>(null);
  if (!rows.length) return <p className="empty">No repeat requests yet. They appear here once a visitor has confirmed their email.</p>;

  const list = only ? rows.filter(r => r.workshopId === only) : rows;
  const summary = summarizeByWorkshop(rows);
  const setClosed = async (r: AdminRepeatRequest, closed: boolean) => {
    if (pending) return;
    setPending(r.id);
    try {
      const res = await fetch(`/api/repeat-requests/${r.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ closed }) });
      if (!res.ok) { const d = await res.json().catch(() => null); setToast({ id: Date.now(), kind: 'error', text: d?.error || 'Could not update the request. Please try again.' }); return; }
      router.refresh();
    } catch { setToast({ id: Date.now(), kind: 'error', text: 'Could not update the request. Please try again.' }); }
    finally { setPending(''); }
  };
  const draft = pass ? passOnDraft({ hostName: 'there', title: pass.workshopTitle, name: pass.name, email: pass.email, kind: pass.kind, message: pass.message }) : null;
  const hostEmail = pass ? hostEmails[pass.workshopId] ?? '' : '';

  return (
    <div className="repeat-admin">
      <h2 className="repeat-h">By workshop</h2>
      <div className="admin-table-wrap">
        <table className="admin-table" aria-label="By workshop">
          <thead><tr><th>Workshop</th><th>Host</th><th>Run it again</th><th>When is the next one?</th><th>Latest</th><th /></tr></thead>
          <tbody>
            {summary.length === 0 && <tr><td colSpan={6} className="empty">Every request is closed.</td></tr>}
            {summary.map(s => (
              <tr key={s.workshopId}>
                <td><b>{s.workshopTitle}</b></td><td>{hosts[s.workshopId] ?? '—'}</td><td>{s.again}</td><td>{s.next}</td><td>{at(s.latest)}</td>
                <td><button type="button" className="button" onClick={() => setOnly(s.workshopId)}>View requests</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="form-note">Green: the host got the email. Amber (team only) or red (not sent): the host did not get the email, so pass it on by hand, then mark the request closed.</p>
      <h2 className="repeat-h">All requests {only && <button type="button" className="button" onClick={() => setOnly(null)}>Show all workshops</button>}</h2>
      <div className="admin-table-wrap">
        <table className="admin-table" aria-label="All requests">
          <thead><tr><th>Received</th><th>Workshop</th><th>Visitor</th><th>Asked</th><th>Message</th><th>Host email</th><th /></tr></thead>
          <tbody>
            {list.slice(0, shown).map(r => {
              const p = pill(r);
              return (
                <tr key={r.id}>
                  <td>{at(r.createdAt)}</td>
                  <td>{r.workshopTitle}</td>
                  <td>
                    <b>{r.name}</b><br /><a href={`mailto:${r.email}`}>{r.email}</a>
                    {r.phone && <><br /><span className="muted">Phone (staff only): <a href={`tel:${r.phone}`}>{r.phone}</a></span></>}
                  </td>
                  <td>{KIND_ASKED[r.kind]}</td>
                  <td>{r.message ?? '—'}</td>
                  <td><span className={`status-pill ${p.cls}`}>{p.label}</span></td>
                  <td className="admin-row-actions">
                    {needsPassOn(r) && <button type="button" className="button primary" onClick={() => setPass(r)}>Pass on to host</button>}
                    <button type="button" className="button" disabled={pending === r.id} aria-busy={pending === r.id} onClick={() => setClosed(r, !r.closedAt)}>{r.closedAt ? 'Reopen' : 'Mark closed'}</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > shown && <p><button type="button" className="button" onClick={() => setShown(n => n + PAGE)}>Show more</button> <span className="muted">{shown} of {list.length}</span></p>}

      {pass && draft && (
        <MailDraftDialog
          key={pass.id} open onClose={() => setPass(null)} title="Pass on to the host"
          context={`${pass.name}'s request for “${pass.workshopTitle}” has not reached the host by email. Write it to them yourself, then mark the request closed.`}
          to={hostEmail} toEditable={!hostEmail} subject={draft.subject}
          templates={[{ id: 'pass', label: 'Pass on', body: draft.body }]} initialTemplate="pass"
        />
      )}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
