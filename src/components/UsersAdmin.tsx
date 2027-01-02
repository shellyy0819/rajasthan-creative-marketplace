'use client';
import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import { PageLoader } from './PageLoader';
import { ProfileDialog } from './ProfileDialog';
import { Toast, type ToastState } from './Toast';
import { ToggleSwitch } from './ToggleSwitch';
import { UserActionDialog, type UserActionKind } from './UserActionDialog';
import type { AdminUser, SellerProfile, UserImpact } from '@/lib/types';

const HEADERS = { 'content-type': 'application/json' };
type StoredRole = 'seller' | 'admin';

export function UsersAdmin({ initialUsers, currentEmail }: { initialUsers: AdminUser[]; currentEmail: string }) {
  const [users, setUsers] = useState(initialUsers);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [newRoles, setNewRoles] = useState<StoredRole[]>(['seller']);
  const [busy, setBusy] = useState<string | null>(null);
  const [pageBusy, setPageBusy] = useState(''); // label of the page-wide loader ("" = idle)
  // The open Change email / Deactivate / Activate / Delete dialog, the impact it shows, and its own pending state and error.
  const [dialog, setDialog] = useState<{ kind: UserActionKind; user: AdminUser } | null>(null);
  const [impact, setImpact] = useState<UserImpact | undefined>();
  const [impactLoading, setImpactLoading] = useState(false);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | undefined>();
  const openSeq = useRef(0); // a late impact answer for a dialog that was closed or replaced is dropped
  const [profile, setProfile] = useState<{ user: AdminUser; data: SellerProfile } | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const notify = (kind: 'success' | 'error', text: string) => setToast({ id: Date.now() + Math.random(), kind, text });
  const closeToast = useCallback(() => setToast(null), []);

  async function reload() {
    setPageBusy('Refreshing…');
    try {
      const r = await fetch('/api/admin/users', { cache: 'no-store' });
      if (r.ok) setUsers(await r.json()); else notify('error', 'Could not refresh the list.');
    } catch { notify('error', 'Could not refresh the list.'); } finally { setPageBusy(''); }
  }
  async function call(url: string, method: string, body?: unknown): Promise<{ error: string | null; data: unknown }> {
    try {
      const r = await fetch(url, { method, headers: HEADERS, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = await r.json().catch(() => null);
      return r.ok ? { error: null, data } : { error: (data as { error?: string } | null)?.error ?? 'Something went wrong. Please try again.', data };
    } catch { return { error: 'Network error. Please try again.', data: null }; }
  }
  // A failed write shows the API error and does not re-fetch the list.
  async function act(key: string, fn: () => Promise<{ error: string | null }>, ok: string, pageLabel?: string): Promise<boolean> {
    if (busy) return false;
    setBusy(key);
    if (pageLabel) setPageBusy(pageLabel);
    const res = await fn();
    if (pageLabel) setPageBusy('');
    if (res.error) notify('error', res.error); else { notify('success', ok); await reload(); }
    setBusy(null);
    return !res.error;
  }
  async function openDialog(kind: UserActionKind, u: AdminUser) {
    const seq = ++openSeq.current;
    setDialog({ kind, user: u }); setImpact(undefined); setDialogError(undefined);
    const needsImpact = kind === 'deactivate' || kind === 'delete';
    setImpactLoading(needsImpact);
    if (!needsImpact) return;
    try {
      const r = await call(`/api/admin/users/${u.id}/impact`, 'GET');
      if (seq !== openSeq.current) return;
      if (r.error) setDialogError(r.error); else setImpact(r.data as UserImpact);
    } finally { if (seq === openSeq.current) setImpactLoading(false); }
  }
  const closeDialog = useCallback(() => { openSeq.current++; setDialog(null); }, []);
  // A failed action keeps the dialog open with the server's message; a successful one closes it, toasts and refreshes the list.
  async function confirmDialog(value?: string) {
    if (!dialog || dialogBusy) return;
    const { kind, user: u } = dialog;
    setDialogBusy(true); setDialogError(undefined);
    try {
      const r = kind === 'email' ? await call(`/api/admin/users/${u.id}/email`, 'POST', { email: value })
        : kind === 'delete' ? await call(`/api/admin/users/${u.id}`, 'DELETE')
        : await call(`/api/admin/users/${u.id}`, 'PATCH', { active: kind === 'activate' });
      if (r.error) { setDialogError(r.error); return; }
      closeDialog();
      if (kind === 'delete') setUsers(list => list.filter(x => x.id !== u.id));
      if (kind === 'email' && r.data) setUsers(list => list.map(x => (x.id === u.id ? (r.data as AdminUser) : x)));
      notify('success', kind === 'email' ? `${u.email} is now ${value}.` : kind === 'delete' ? `Deleted ${u.email}.` : `${u.email} ${kind === 'activate' ? 'activated' : 'deactivated'}.`);
      await reload();
    } finally { setDialogBusy(false); }
  }
  const toggleRole = (u: AdminUser, role: StoredRole) => {
    const roles = u.roles.includes(role) ? u.roles.filter(r => r !== role) : [...u.roles, role];
    return act(`roles-${u.id}`, () => call(`/api/admin/users/${u.id}`, 'PATCH', { roles }), `${u.email} updated.`, 'Updating roles…');
  };

  // The admin's switch for a seller's Analytics tab. It waits for the server (disabled and aria-busy meanwhile) and only then shows the new state,
  // so a refused change simply leaves the switch where it was and says why.
  async function toggleAnalytics(u: AdminUser) {
    if (busy) return;
    setBusy(`analytics-${u.id}`);
    const res = await call(`/api/admin/users/${u.id}`, 'PATCH', { analyticsAccess: !u.analyticsAccess });
    if (res.error) notify('error', res.error);
    else {
      setUsers(list => list.map(x => (x.id === u.id ? { ...x, ...(res.data as AdminUser) } : x)));
      notify('success', `Analytics ${u.analyticsAccess ? 'off' : 'on'} for ${u.email}.`);
    }
    setBusy(null);
  }

  return (
    <section className="admin-posts">
      <div className="page-head">
        <h1>Users</h1>
        <p>Give people the seller or admin role. Sellers manage their own products; only admins publish. Deactivate is reversible and keeps their products and workshops visible; Delete hides them and frees the email. Both dialogs show what changes first.</p>
      </div>
      <Toast toast={toast} onClose={closeToast} />
      <PageLoader show={!!pageBusy} label={pageBusy} />
      <div className="admin-grid" style={{ gridTemplateColumns: '1fr' }}>
        <div>
          <form className="admin-toolbar admin-form" onSubmit={e => {
            e.preventDefault();
            void act('add', () => call('/api/admin/users', 'POST', { email: email.trim(), name: name.trim() || undefined, roles: newRoles }), `${email.trim().toLowerCase()} added.`).then(done => { if (done) { setEmail(''); setName(''); } });
          }}>
            <label style={{ flex: 2, margin: 0 }}>
              <span className="lbl">Google account email</span>
              <input type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="person@example.com" />
            </label>
            <label style={{ flex: 1, margin: 0 }}>Name (optional)<input maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
            <fieldset style={{ margin: 0, display: 'flex', gap: 12, alignItems: 'center' }}>
              <legend>Roles</legend>
              {(['seller', 'admin'] as const).map(r => (
                <label key={r} style={{ margin: 0 }}>
                  <input type="checkbox" style={{ display: 'inline', width: 'auto', margin: '0 6px 0 0' }} checked={newRoles.includes(r)} onChange={() => setNewRoles(cur => cur.includes(r) ? cur.filter(x => x !== r) : [...cur, r])} />
                  {r}
                </label>
              ))}
            </fieldset>
            <button type="submit" className="button primary" disabled={busy === 'add'} aria-busy={busy === 'add'} style={{ alignSelf: 'flex-end' }}>Add user</button>
          </form>
          {users.length === 0 ? <div className="empty">No users yet.</div> : users.map(u => {
            const me = u.email.toLowerCase() === currentEmail.toLowerCase();
            return (
              <article key={u.id} className="admin-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }} data-testid="user-row">
                <div className="admin-row-main">
                  <h3>{u.name}</h3>
                  <p>{u.email}{me ? ' (you)' : ''}</p>
                  <p className="admin-status-line">
                    {u.roles.map(r => <span key={r} className="badge role">{r}</span>)}
                    {!u.active && <span className="badge inactive">Inactive</span>}
                    <span className="muted">{u.products} products · {u.workshops} workshops · {u.orders} orders · {u.bookings} bookings</span>
                  </p>
                  <p className="admin-status-line">
                    {(['seller', 'admin'] as const).map(r => (
                      <label key={r} style={{ margin: 0, fontWeight: 500 }}>
                        <input type="checkbox" aria-label={`${r} role for ${u.email}`} style={{ display: 'inline', width: 'auto', margin: '0 6px 0 0' }} checked={u.roles.includes(r)} disabled={!!busy || (me && r === 'admin')} onChange={() => void toggleRole(u, r)} />
                        {r}
                      </label>
                    ))}
                    {u.roles.includes('seller') && (
                      <>
                        <ToggleSwitch checked={u.analyticsAccess} busy={busy === `analytics-${u.id}`} disabled={!!busy} ariaLabel={`Analytics for ${u.email}`} onToggle={() => void toggleAnalytics(u)}>Analytics</ToggleSwitch>
                        {/* The admin's preview works whether or not the seller's switch is on, so an admin can check the numbers before turning it on. */}
                        <Link href={`/dashboard/analysis?seller=${u.id}`}>View analytics</Link>
                      </>
                    )}
                  </p>
                </div>
                <div className="admin-row-actions">
                  {u.roles.length > 0 && (
                    <button type="button" className="button" aria-label={`Edit profile of ${u.email}`} onClick={async () => {
                      setPageBusy('Loading profile…');
                      const r = await call(`/api/admin/users/${u.id}/profile`, 'GET');
                      setPageBusy('');
                      if (r.error) notify('error', r.error); else setProfile({ user: u, data: r.data as SellerProfile });
                    }}>Profile</button>
                  )}
                  <button type="button" className="button" aria-label={`Change email of ${u.email}`} disabled={!!busy || me} onClick={() => void openDialog('email', u)}>Change email</button>
                  <button type="button" className="button" aria-label={u.active ? `Deactivate ${u.email}` : `Activate ${u.email}`} disabled={!!busy || me}
                    onClick={() => void openDialog(u.active ? 'deactivate' : 'activate', u)}>
                    {u.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button type="button" className="button danger-outline" aria-label={`Delete ${u.email}`} disabled={!!busy || me} onClick={() => void openDialog('delete', u)}>Delete</button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
      {dialog && (
        <UserActionDialog key={`${dialog.kind}-${dialog.user.id}`} kind={dialog.kind} user={dialog.user} impact={impact} impactLoading={impactLoading}
          busy={dialogBusy} error={dialogError} onCancel={closeDialog} onConfirm={v => void confirmDialog(v)} />
      )}
      {profile && (
        <ProfileDialog title={`Profile of ${profile.user.email}`} initial={profile.data} url={`/api/admin/users/${profile.user.id}/profile`} accountEmail={profile.user.email} canUploadLogo={false}
          onSaved={() => { setProfile(null); notify('success', 'Profile saved.'); }} onCancel={() => setProfile(null)} />
      )}
    </section>
  );
}
