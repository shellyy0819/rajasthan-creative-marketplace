'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { EMAIL_RE } from '@/lib/validate';
import type { AdminUser, UserImpact } from '@/lib/types';

export type UserActionKind = 'email' | 'deactivate' | 'activate' | 'delete';
type Props = {
  kind: UserActionKind;
  user: AdminUser;
  impact?: UserImpact;
  impactLoading: boolean;
  busy: boolean;
  error?: string;
  onCancel: () => void;
  /** Change email passes the new address, trimmed and lower-cased; the others pass nothing. */
  onConfirm: (value?: string) => void;
};

const REASON: Record<'deactivate' | 'delete', Record<NonNullable<UserImpact['protectedReason']>, string>> = {
  delete: { yourself: 'You cannot delete yourself.', 'bootstrap admin': 'Bootstrap admins (ADMIN_EMAILS) cannot be deleted.', 'last active admin': 'At least one active admin is required.' },
  deactivate: { yourself: 'You cannot deactivate yourself.', 'bootstrap admin': 'Bootstrap admins (ADMIN_EMAILS) cannot be deactivated.', 'last active admin': 'At least one active admin is required.' },
};
const TITLE: Record<UserActionKind, string> = { email: 'Change email', deactivate: 'Deactivate', activate: 'Activate', delete: 'Delete' };
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * The confirmation for Change email, Deactivate, Activate and Delete on the Users screen. It states what the action changes in plain words;
 * Deactivate and Delete show the person's real impact (loaded by the parent) and offer no confirm button when the server would refuse.
 * Escape, Cancel, the cross and a click outside close it (not while a request is pending); focus is trapped and returns to the opener.
 * Modelled on StockDialog.
 */
export function UserActionDialog({ kind, user, impact, impactLoading, busy, error, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState('');
  const [opener] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)));
  const uid = useId();
  const close = () => { if (!busy) onCancel(); };

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }   // the attribute is the fallback where showModal does not exist
    (d?.querySelector<HTMLInputElement>('input') ?? cancelRef.current)?.focus();
    return () => {
      if (d?.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
      opener?.focus?.();
    };
  }, [opener]);

  const needsImpact = kind === 'deactivate' || kind === 'delete';
  const impactFailed = needsImpact && !impactLoading && !impact;
  const reason = needsImpact && impact?.protectedReason ? REASON[kind][impact.protectedReason] : null;
  const showConfirm = !impactFailed && !reason;
  const ready = kind === 'email' ? EMAIL_RE.test(value.trim())
    : kind === 'delete' ? !!impact && sameEmail(value, user.email)
    : kind === 'deactivate' ? !!impact
    : true;
  const canConfirm = showConfirm && ready && !busy && !impactLoading;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canConfirm) return;
    onConfirm(kind === 'email' ? value.trim().toLowerCase() : undefined);
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const stops = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!stops.length) return;
    const head = stops[0], tail = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === head) { e.preventDefault(); tail.focus(); }
    else if (!e.shiftKey && document.activeElement === tail) { e.preventDefault(); head.focus(); }
  }

  const heading = kind === 'email' ? `Change email for ${user.name}` : `${TITLE[kind]} ${user.name}?`;
  return (
    <dialog ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${uid}-h`} className="user-action-dialog"
      onKeyDown={onKeyDown} onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === ref.current) close(); }}>
      <div className="dialog-head">
        <h2 id={`${uid}-h`}>{heading}</h2>
        <button type="button" className="icon-btn" onClick={close} disabled={busy} aria-label="Close">✕</button>
      </div>
      <form onSubmit={submit} noValidate>
        {kind === 'email' ? (
          <>
            <p>Current email: <b>{user.email}</b></p>
            <label><span className="lbl">New email</span>
              <input type="email" name="email" required maxLength={254} autoComplete="off" value={value} placeholder="person@example.com"
                onChange={e => setValue(e.target.value)} aria-describedby={error ? `${uid}-err` : undefined} />
            </label>
            <ul>
              <li>They are signed out now.</li>
              <li>They sign in again with the new Google account and keep their roles and products.</li>
              <li>The old email becomes free: signing in with it creates a new empty account.</li>
              <li>The new address must be a Google account.</li>
              <li>If their public email was their login email, it changes too.</li>
            </ul>
          </>
        ) : kind === 'activate' ? (
          <p><b>{user.email}</b> can sign in again with their roles, products and workshops as they were.</p>
        ) : (
          <>
            <p><b>{user.email}</b></p>
            {impactLoading && <p className="user-action-loading" role="status"><span className="rr-spinner" aria-hidden="true" />Loading what this changes…</p>}
            {reason && <p className="admin-error">{reason}</p>}
            {impact && !reason && (kind === 'delete' ? (
              <ul>
                <li>Signed out now. They cannot sign in again with this account.</li>
                <li>{count(impact.liveProducts, 'live product')} and {count(impact.liveWorkshops, 'live workshop')} are hidden. {count(impact.draftProducts, 'draft')} stay.</li>
                <li>{count(impact.bookingsOnLiveWorkshops, 'booking')} on those workshops stay.{impact.bookingsOnLiveWorkshops > 0 && <> <b>Attendees are NOT told:</b> contact them yourself first.</>}</li>
                <li>Orders ({impact.ordersPlaced}) and bookings ({impact.bookingsMade}) they made stay as history.</li>
                <li>Their email is freed: they can sign up again as a new person.</li>
                <li>A backup copy is kept.</li>
              </ul>
            ) : (
              <ul>
                <li>They are signed out now and cannot sign in while inactive.</li>
                <li>{count(impact.liveProducts, 'live product')} and {count(impact.liveWorkshops, 'live workshop')} stay visible. {count(impact.bookingsOnLiveWorkshops, 'booking')} on those workshops stay.</li>
                <li>Orders ({impact.ordersPlaced}) and bookings ({impact.bookingsMade}) they made stay as history.</li>
                <li>Activate restores their access.</li>
                <li>A backup copy is kept.</li>
              </ul>
            ))}
            {kind === 'delete' && impact && !reason && (
              <label><span className="lbl">Type {user.email} to confirm</span>
                <input name="confirm" required autoComplete="off" spellCheck={false} value={value} onChange={e => setValue(e.target.value)} />
              </label>
            )}
          </>
        )}
        {error && <p role="alert" className="admin-error" id={`${uid}-err`}>{error}</p>}
        <div className="admin-actions">
          {showConfirm && (
            <button type="submit" className={`button ${kind === 'email' || kind === 'activate' ? 'primary' : 'danger'}`} disabled={!canConfirm} aria-busy={busy}>{TITLE[kind]}</button>
          )}
          <button ref={cancelRef} type="button" className="button" onClick={close} disabled={busy}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
