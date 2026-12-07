'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { gaPreBook } from '@/lib/ga-events';
import { PHONE_HINT, PHONE_PATTERN } from '@/lib/phone';
import { MAX_EMAIL, MAX_MESSAGE, MAX_NAME, REPEAT_KINDS, type RepeatKind } from '@/lib/repeat-requests-shared';
import { DEFAULT_CONTACT_EMAIL } from '@/lib/site';
import { submitErrorMessage } from '@/lib/workshop-requests-shared';
import './PreBookButton.css';

type Step = 'form' | 'code' | 'sent';
const CHOICES: Record<RepeatKind, { title: string; hint: string; sent: (noun: string) => string }> = {
  again: { title: 'Run it again', hint: 'Ask the host to hold another one.', sent: (noun: string) => `We’ve asked the host to run this ${noun} again.` },
  next: { title: 'When is the next one?', hint: 'Ask the host if a new date is planned.', sent: () => 'We’ve asked the host when the next one is.' },
};
const RESEND_SECONDS = 60;

async function post(url: string, body: unknown, contactEmail: string): Promise<{ ok: boolean; data: Record<string, unknown> | null; error: string }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => null);
    // A 503 here is "the code email could not be sent": its own message says to try again, which beats "mail us".
    const error = r.ok ? '' : r.status === 503 && typeof data?.error === 'string' && data.error ? data.error : submitErrorMessage(r.status, data?.error, contactEmail);
    return { ok: r.ok, data, error };
  } catch { return { ok: false, data: null, error: submitErrorMessage(0, null, contactEmail) }; }
}

/**
 * "Pre-book the next one" for an ended workshop: asks the host to run it again or to say when the next one is. No sign-in.
 * It is a request, not a reservation. The visitor confirms their email with a 6-digit code before the host hears of it.
 */
export function PreBookButton({ workshopId, noun = 'workshop', contactEmail = DEFAULT_CONTACT_EMAIL }: { workshopId: string; noun?: 'workshop' | 'class'; contactEmail?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step>('form');
  const [kind, setKind] = useState<RepeatKind>('again');
  const [v, setV] = useState({ name: '', email: '', phone: '', message: '' });
  const [honey, setHoney] = useState('');
  const [id, setId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [wait, setWait] = useState(0); // seconds until another code may be requested

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(p => ({ ...p, [k]: e.target.value }));
  const open = () => {
    const phone = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 900px)').matches;
    gaPreBook('open', { workshopId, placement: phone ? 'bar' : 'hero' });
    ref.current?.showModal();
  };
  const close = () => ref.current?.close();
  const closed = () => { // a finished request starts clean next time; one still in progress is kept
    setError(''); setInfo('');
    if (step === 'sent') { setStep('form'); setV({ name: '', email: '', phone: '', message: '' }); setKind('again'); setCode(''); setId(''); setWait(0); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    const r = await post('/api/repeat-requests', {
      workshopId, kind, name: v.name.trim(), email: v.email.trim(), ...(v.phone.trim() ? { phone: v.phone.trim() } : {}), ...(v.message.trim() ? { message: v.message.trim() } : {}), companyWebsite: honey,
    }, contactEmail);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    gaPreBook('send', { workshopId, kind });
    setId(String(r.data?.id ?? ''));
    if (r.data?.needsCode === false) { setStep('sent'); return; } // the same request was already confirmed today
    setCode(''); setStep('code'); setWait(RESEND_SECONDS);
  };
  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    const r = await post('/api/repeat-requests/verify', { id, code: code.trim() }, contactEmail);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    gaPreBook('confirm', { workshopId, kind });
    setStep('sent');
  };
  const resend = async () => {
    if (busy || wait > 0) return;
    setBusy(true); setError(''); setInfo('');
    const r = await post('/api/repeat-requests/resend', { id }, contactEmail);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setInfo(`We sent a new code to ${v.email.trim()}.`); setWait(RESEND_SECONDS);
  };
  const back = () => { setStep('form'); setError(''); setInfo(''); }; // every value is kept, so this is also how a mistyped email is fixed

  return (
    <>
      <button type="button" className="button primary prebook-btn" aria-haspopup="dialog" onClick={open}>Pre-book the next one</button>
      <dialog ref={ref} className="prebook" aria-labelledby="prebook-title" onClose={closed}>
        <div className="dialog-head">
          {step === 'code'
            ? <button type="button" className="prebook-back" onClick={back}><span aria-hidden="true">←</span> Back</button>
            : <h2 id="prebook-title">{step === 'sent' ? 'Request sent' : 'Pre-book the next one'}</h2>}
          <button type="button" className="icon-btn" onClick={close} aria-label="Close">✕</button>
        </div>

        {step === 'form' && (
          <form onSubmit={submit} className="admin-form prebook-form">
            <p className="prebook-lead">This one has ended. Tell the host you’d like a place next time. Nothing is reserved yet.</p>
            <div className="prebook-choices" role="group" aria-label="What would you like to ask?">
              {REPEAT_KINDS.map(k => (
                <button key={k} type="button" className="prebook-choice" aria-pressed={kind === k} onClick={() => setKind(k)}>
                  <b>{CHOICES[k].title}</b><span>{CHOICES[k].hint}</span>
                </button>
              ))}
            </div>
            <label><span className="lbl">Your name</span><input name="name" required maxLength={MAX_NAME} value={v.name} onChange={set('name')} autoComplete="name" autoCapitalize="words" enterKeyHint="next" /></label>
            <label><span className="lbl">Email</span><input name="email" type="email" required maxLength={MAX_EMAIL} value={v.email} onChange={set('email')} autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" /></label>
            <label>
              <span className="lbl">Phone (optional)</span>
              <input name="phone" type="tel" inputMode="tel" maxLength={40} pattern={PHONE_PATTERN} title={PHONE_HINT} placeholder="Example: 9999999999" value={v.phone} onChange={set('phone')} autoComplete="tel" enterKeyHint="next" />
              <small className="prebook-hint">Only Craftofy sees this. It is never sent to the host.</small>
            </label>
            <label><span className="lbl">Message (optional)</span><textarea name="message" rows={3} maxLength={MAX_MESSAGE} placeholder="Preferred dates, how many of you…" value={v.message} onChange={set('message')} /></label>
            <div aria-hidden="true" className="hp-field"><input name="companyWebsite" tabIndex={-1} autoComplete="off" value={honey} onChange={e => setHoney(e.target.value)} /></div>
            {error && <p className="admin-error" role="alert">{error}</p>}
            <button className="button primary full" type="submit" disabled={busy} aria-busy={busy}>Continue</button>
            <p className="fine-print">We’ll email you a 6-digit code to confirm your address. The host then replies to you directly by email.</p>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={confirm} className="admin-form prebook-form">
            <h2 id="prebook-title" className="prebook-h2">Confirm your email</h2>
            <p className="prebook-lead">We sent a 6-digit code to {v.email.trim()}. It expires in 10 minutes.</p>
            <label><span className="lbl">6-digit code</span><input name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" title="Enter the 6 digits from the email." value={code} onChange={e => setCode(e.target.value)} autoFocus /></label>
            {info && <p className="form-note" role="status">{info}</p>}
            {error && <p className="admin-error" role="alert">{error}</p>}
            <button className="button primary full" type="submit" disabled={busy} aria-busy={busy}>Confirm and send to host</button>
            <button type="button" className="button full" onClick={resend} disabled={busy || wait > 0}>{wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}</button>
          </form>
        )}

        {step === 'sent' && (
          <div className="prebook-done">
            <p className="prebook-lead">{CHOICES[kind].sent(noun)}</p>
            <p className="prebook-lead">The host can reply to {v.email.trim()}.</p>
            <div className="prebook-done-actions">
              <Link className="button primary" href="/workshops" onClick={close}>See upcoming workshops</Link>
              <button type="button" className="button" onClick={close}>Close</button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
