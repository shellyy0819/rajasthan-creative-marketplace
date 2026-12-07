'use client';
import { useState } from 'react';
import { MailDraftDialog } from './MailDraftDialog';
import { replyTemplates } from '@/lib/mail-drafts';
import { KIND_ASKED, type RepeatRequest } from '@/lib/repeat-requests-shared';
import './AdminTableControls.css';

const at = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * People who asked a host to run an ended workshop again, on that workshop's Bookings page. Takes `RepeatRequest`, which has no phone number:
 * a host never sees it. Replying happens in the host's own mail app; Craftofy sends nothing.
 */
export function RepeatRequestsHost({ rows, workshopTitle }: { rows: RepeatRequest[]; workshopTitle: string }) {
  const [reply, setReply] = useState<RepeatRequest | null>(null);
  const t = reply ? replyTemplates({ firstName: reply.name.split(' ')[0], title: workshopTitle, kind: reply.kind }) : null;
  return (
    <section className="repeat-host" aria-labelledby="repeat-host-h">
      <h2 id="repeat-host-h" className="repeat-h">Asked for another run <span className="requests-count">{rows.length}</span></h2>
      <p className="form-note">These people asked you to run this again, or to say when the next one is. Their email address was confirmed. Reply from your own email app.</p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Received</th><th>Name</th><th>Email</th><th>Asked</th><th>Message</th><th /></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td>{at(r.createdAt)}</td>
                <td><b>{r.name}</b></td>
                <td><a href={`mailto:${r.email}`}>{r.email}</a></td>
                <td>{KIND_ASKED[r.kind]}</td>
                <td>{r.message ?? '—'}</td>
                <td><button type="button" className="button" onClick={() => setReply(r)}>Reply by email</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reply && t && (
        <MailDraftDialog
          key={reply.id} open onClose={() => setReply(null)} title={`Reply to ${reply.name}`}
          to={reply.email} subject={`Re: ${workshopTitle}`} templates={t.templates} initialTemplate={t.initial}
        />
      )}
    </section>
  );
}
