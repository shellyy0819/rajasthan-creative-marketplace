'use client';
import { useEffect, useState } from 'react';
import type { ContactMethod, SellerProfile } from '@/lib/types';
import { EmailChange, type EmailKind } from './EmailChange';
import { FieldError } from './onboarding/FieldError';
import { LogoUpload } from './onboarding/LogoUpload';

const METHOD_LABEL = { whatsapp: 'WhatsApp', instagram: 'Instagram', website: 'Website', phone: 'Phone' } as const;

/** Same rules as publicPhoneOf / publicWhatsappOf in db/mappers (kept client-safe here; tests/profile-view.test.tsx checks they agree). */
const phoneIsPublic = (phone?: string, methods?: ContactMethod[]) => !!phone && (!methods?.length || methods.includes('phone'));
const whatsappIsPublic = (whatsapp?: string, methods?: ContactMethod[]) => !!whatsapp && !!methods?.includes('whatsapp');

type Row = { key: string; label: string; value?: string; note?: string; wide?: boolean };

/**
 * A seller's own details after onboarding, split into what customers see and what only the seller and Craftofy see. Read only, except that a
 * missing logo can still be added and the two emails can be changed with a code mailed to the new address.
 */
export function ProfileView({ profile, accountEmail, publicPageHref, onLogoSaved, onEmailSaved, onClose }: {
  profile: SellerProfile; accountEmail?: string; publicPageHref?: string; onLogoSaved: (p: SellerProfile) => void;
  onEmailSaved?: (p: SellerProfile, kind: EmailKind) => void; onClose: () => void;
}) {
  const [editing, setEditing] = useState<EmailKind | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [logoUrl, setLogoUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    // Escape closes an open email panel first, then the dialog.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || saving || emailBusy) return;
      if (editing) setEditing(null); else onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [saving, emailBusy, editing, onClose]);

  async function saveLogo() {
    if (!logoUrl || saving || busy) return;
    setSaving(true); setError('');
    try {
      const r = await fetch('/api/profile/logo', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ logoUrl }) });
      const body = await r.json().catch(() => null);
      if (!r.ok) { setError(typeof body?.error === 'string' ? body.error : 'Something went wrong. Please try again.'); setSaving(false); return; }
      onLogoSaved(body as SellerProfile);
    } catch { setError('Network error. Please try again.'); setSaving(false); }
  }

  const methods = profile.contactMethods;
  const phonePublic = phoneIsPublic(profile.publicPhone, methods), whatsappPublic = whatsappIsPublic(profile.whatsapp, methods);
  const hidden = (m: string) => `Hidden from customers: ${m} is not one of your contact methods.`;
  const shownRows: Row[] = [
    { key: 'city', label: 'City', value: profile.city },
    { key: 'phone', label: 'Mobile', value: phonePublic ? profile.publicPhone : undefined },
    { key: 'whatsapp', label: 'WhatsApp', value: whatsappPublic ? profile.whatsapp : undefined },
    { key: 'instagram', label: 'Instagram', value: profile.instagram },
    { key: 'youtube', label: 'YouTube', value: profile.youtube },
    { key: 'methods', label: 'Customers can reach you by', value: methods?.map(m => METHOD_LABEL[m]).join(', '), wide: true },
  ].filter(r => r.value);
  const privateRows: Row[] = [
    { key: 'category', label: 'Category', value: profile.category },
    { key: 'website', label: 'Website', value: profile.website },
    { key: 'phone', label: 'Mobile', value: profile.publicPhone && !phonePublic ? profile.publicPhone : undefined, note: hidden('Phone') },
    { key: 'whatsapp', label: 'WhatsApp', value: profile.whatsapp && !whatsappPublic ? profile.whatsapp : undefined, note: hidden('WhatsApp') },
  ].filter(r => r.value);
  const dl = (rows: Row[]) => rows.map(r => (
    <div key={r.key} className={r.wide ? 'wide' : undefined}><dt>{r.label}</dt><dd>{r.value}{r.note && <small className="profile-note">{r.note}</small>}</dd></div>
  ));
  const emailRow = (kind: EmailKind, label: string, value: string | undefined) => (
    <div key={kind} className="wide profile-email">
      <dt>{label}</dt>
      <dd>
        <span className="profile-email-value">{value ?? <span className="muted">Not set</span>}</span>
        {editing !== kind && <button type="button" className="button" aria-label={`${value ? 'Change' : 'Add'} ${kind} email`} onClick={() => setEditing(kind)}>{value ? 'Change' : 'Add'}</button>}
      </dd>
      {editing === kind && (
        <EmailChange kind={kind} onBusyChange={setEmailBusy} onCancel={() => setEditing(null)}
          onSaved={p => { setEditing(null); onEmailSaved?.(p, kind); }} />
      )}
    </div>
  );
  return (
    <div className="admin-modal">
      <div role="dialog" aria-modal="true" aria-labelledby="profile-view-title" className="admin-form-card">
        <div className="dialog-head">
          <h2 id="profile-view-title">My profile</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={saving}>✕</button>
        </div>
        <div className="admin-form">
          <section className="profile-section" aria-labelledby="profile-public-title">
            <h3 className="profile-sub" id="profile-public-title">Shown to customers</h3>
            <p className="onboard-hint">This is what customers see on your product pages and your public page.</p>
            <div className="profile-id">
              <div className={`logo-preview${profile.logoUrl ? ' has-photo' : ''}`}>
                {profile.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.logoUrl} alt="Your logo" referrerPolicy="no-referrer" />
                ) : <span aria-hidden="true">{profile.displayName.charAt(0).toUpperCase()}</span>}
              </div>
              <div className="profile-id-text">
                <h4 className="profile-name">{profile.displayName}</h4>
              </div>
            </div>
            {!profile.logoUrl && (
              <fieldset className="profile-onboarding">
                <legend>Logo</legend>
                <p className="onboard-hint">You have not added a logo yet. Add one now; once saved it cannot be changed here.</p>
                <LogoUpload value={logoUrl} onChange={u => { setLogoUrl(u); setError(''); }} onBusyChange={setBusy} />
                {error && <FieldError id="err-profile-view-logo" message={error} />}
                <button type="button" className="button primary" disabled={!logoUrl || busy || saving} aria-busy={saving} onClick={saveLogo}>{saving ? 'Saving…' : 'Save logo'}</button>
              </fieldset>
            )}
            {profile.bio && <p className="profile-bio">{profile.bio}</p>}
            <dl className="profile-view">
              {emailRow('public', 'Email', profile.publicEmail)}
              {dl(shownRows)}
            </dl>
          </section>
          <section className="profile-section" aria-labelledby="profile-private-title">
            <h3 className="profile-sub" id="profile-private-title">Only you and Craftofy</h3>
            <p className="onboard-hint">Customers never see these.</p>
            <dl className="profile-view">
              {accountEmail && <div className="wide"><dt>Account email (Google sign-in)</dt><dd>{accountEmail}<small className="profile-note">You sign in with this address. Contact Craftofy to change it.</small></dd></div>}
              {emailRow('private', 'Private email', profile.privateEmail)}
              {dl(privateRows)}
            </dl>
          </section>
          <div className="admin-actions profile-actions">
            {publicPageHref
              ? <a className="button primary" href={publicPageHref} target="_blank" rel="noopener noreferrer">View my public page ↗</a>
              : <p className="onboard-hint">Your public page appears once your first product is approved.</p>}
            <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}
