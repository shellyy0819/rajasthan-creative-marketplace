'use client';
import { useEffect, useRef, useState } from 'react';
import { Toast, type ToastState } from './Toast';
import { buildMailto, type DraftTemplate } from '@/lib/mail-drafts';
import './MailDraftDialog.css';

type Props = {
  open: boolean; onClose: () => void; title: string; context?: string;
  to: string; toEditable?: boolean; subject: string; templates: DraftTemplate[]; initialTemplate?: string;
};

/**
 * A plain-text email to write by hand, then send from the person's own mail app (`mailto:`), so it can still be changed there.
 * Craftofy never sends it and this makes no request. Chips appear only when there are two or more starting texts.
 */
export function MailDraftDialog({ open, onClose, title, context, to, toEditable, subject, templates, initialTemplate }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const start = templates.find(t => t.id === initialTemplate) ?? templates[0];
  const [toValue, setTo] = useState(to);
  const [subj, setSubj] = useState(subject);
  const [body, setBody] = useState(start?.body ?? '');
  const [picked, setPicked] = useState(start?.id ?? '');
  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) {
      setTo(to); setSubj(subject); setBody(start?.body ?? ''); setPicked(start?.id ?? ''); // each opening starts from the first text
      d.showModal();
    }
    if (!open && d.open) d.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only an opening restarts the draft, not a re-render with new props mid-edit
  }, [open]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(`Subject: ${subj}\n\n${body}`); setToast({ id: Date.now(), kind: 'success', text: 'Copied' }); }
    catch { setToast({ id: Date.now(), kind: 'error', text: 'Could not copy. Select the text and copy it by hand.' }); }
  };

  return (
    <dialog ref={ref} className="mail-draft" onClose={onClose} aria-labelledby="mail-draft-title">
      <div className="dialog-head">
        <h2 id="mail-draft-title">{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      {context && <p className="mail-draft-context">{context}</p>}
      {templates.length > 1 && (
        <div className="mail-draft-chips" role="group" aria-label="Starting text">
          {templates.map(t => (
            <button key={t.id} type="button" className="mail-draft-chip" aria-pressed={picked === t.id} onClick={() => { setPicked(t.id); setBody(t.body); }}>{t.label}</button>
          ))}
        </div>
      )}
      <div className="admin-form">
        <label><span className="lbl">To</span><input type="email" value={toValue} readOnly={!toEditable} onChange={e => setTo(e.target.value)} placeholder={toEditable ? 'host@example.com' : undefined} /></label>
        <label><span className="lbl">Subject</span><input value={subj} maxLength={200} onChange={e => setSubj(e.target.value)} /></label>
        <label><span className="lbl">Message</span><textarea rows={9} value={body} onChange={e => setBody(e.target.value)} /></label>
      </div>
      <div className="mail-draft-actions">
        <a className="button primary" href={buildMailto({ to: toValue, subject: subj, body })}>Open in my email app</a>
        <button type="button" className="button" onClick={copy}>Copy text</button>
      </div>
      <p className="mail-draft-note">This opens in your own email app, where you can still change anything and send it yourself. Craftofy does not send it for you.</p>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </dialog>
  );
}
