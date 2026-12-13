'use client';
import { useEffect, useRef, useState } from 'react';
import { EMAIL_RE } from '@/lib/validate';
import type { SellerProfile } from '@/lib/types';
import { FieldError } from './onboarding/FieldError';

export type EmailKind = 'public' | 'private';

async function post(url: string, body: unknown): Promise<{ ok: boolean; body: unknown }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, body: await r.json().catch(() => null) };
  } catch { return { ok: false, body: { error: 'Network error. Please try again.' } }; }
}
const messageOf = (b: unknown) => (b && typeof (b as { error?: unknown }).error === 'string' ? (b as { error: string }).error : 'Something went wrong. Please try again.');

/**
 * Changes one of a seller's two emails. Step 1: type the new address and we mail a code to it. Step 2: type the code. Nothing is saved
 * until the code is right, so a mistyped address can never replace a working one.
 */
export function EmailChange({ kind, onSaved, onCancel, onBusyChange }: {
  kind: EmailKind; onSaved: (p: SellerProfile) => void; onCancel: () => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, [step]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const label = `New ${kind} email`;

  async function send(to: string) {
    if (!EMAIL_RE.test(to)) { setError('Enter a valid email address.'); return; }
    setBusy(true); setError('');
    const r = await post('/api/profile/email/request', { kind, email: to });
    setBusy(false);
    if (!r.ok) { setError(messageOf(r.body)); return; }
    const b = r.body as { sentTo?: string; profile?: SellerProfile };
    if (b.profile) { onSaved(b.profile); return; } // the account's own sign-in address is already verified: saved, no code
    setSentTo(b.sentTo ?? to); setCode(''); setStep('code');
  }
  async function confirm() {
    if (!/^\d{6}$/.test(code) || busy) return;
    setBusy(true); setError('');
    const r = await post('/api/profile/email/confirm', { kind, code });
    if (!r.ok) { setBusy(false); setError(messageOf(r.body)); return; }
    onSaved(r.body as SellerProfile);
  }

  return (
    <div className="email-change" role="group" aria-label={`Change ${kind} email`}>
      {step === 'email' ? (
        <form noValidate onSubmit={e => { e.preventDefault(); void send(email.trim().toLowerCase()); }}>
          <label><span className="lbl">{label}</span>
            <input ref={first} type="email" name="newEmail" maxLength={254} autoComplete="email" value={email} aria-invalid={!!error} aria-describedby={error ? 'err-email-change' : undefined}
              onChange={e => { setEmail(e.target.value); setError(''); }} />
          </label>
          <p className="onboard-hint">We will email a 6-digit code to the new address, unless it is the email you signed in with. Your current email stays until you enter it.</p>
          <FieldError id="err-email-change" message={error} />
          <div className="admin-row-actions">
            <button type="submit" className="button primary" disabled={busy || !email.trim()} aria-busy={busy}>Send code</button>
            <button type="button" className="button" onClick={onCancel} disabled={busy}>Cancel</button>
          </div>
        </form>
      ) : (
        <form noValidate onSubmit={e => { e.preventDefault(); void confirm(); }}>
          <p className="onboard-hint">We sent a 6-digit code to {sentTo}. It expires in 10 minutes.</p>
          <label><span className="lbl">Code</span>
            <input ref={first} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" value={code} aria-invalid={!!error} aria-describedby={error ? 'err-email-change' : undefined}
              onChange={e => { setCode(e.target.value.replace(/\s/g, '')); setError(''); }} />
          </label>
          <FieldError id="err-email-change" message={error} />
          <div className="admin-row-actions">
            <button type="submit" className="button primary" disabled={busy || !/^\d{6}$/.test(code)} aria-busy={busy}>Confirm</button>
            <button type="button" className="button" onClick={() => void send(sentTo)} disabled={busy}>Send again</button>
            <button type="button" className="button" onClick={() => { setStep('email'); setError(''); }} disabled={busy}>Use a different email</button>
            <button type="button" className="button" onClick={onCancel} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
