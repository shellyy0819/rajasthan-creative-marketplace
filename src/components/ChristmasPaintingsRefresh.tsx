'use client';
import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toast, type ToastState } from './Toast';

/**
 * Admin settings: the Christmas room keeps its painting photos (in the server's cache, and in each visitor's browser while they move between pages) so they are never blank
 * on a return visit. "Refresh paintings" drops all of it, for when a painting's photo was replaced or the list should be picked again right now.
 */
export function ChristmasPaintingsRefresh() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState>(null);
  const closeToast = useCallback(() => setToast(null), []);
  return (
    <div className="admin-grid admin-grid-solo">
      <Toast toast={toast} onClose={closeToast} />
      <section className="settings-card" aria-labelledby="xmas-paintings-h">
        <h2 id="xmas-paintings-h">Christmas paintings</h2>
        <p className="settings-lead">The Christmas room on the home page remembers its painting photos, so they stay on screen when a visitor moves between pages. New products and edits show up by themselves within a few minutes. Refresh to show a change right now, for example after replacing a photo.</p>
        {error && <p role="alert" className="admin-error">{error}</p>}
        <div className="admin-actions">
          <button type="button" className="button primary" disabled={busy} aria-busy={busy} onClick={async () => {
            if (busy) return;
            setBusy(true); setError('');
            try {
              const r = await fetch('/api/admin/settings/christmas-paintings', { method: 'POST' });
              const data = await r.json().catch(() => null);
              if (!r.ok) { setError((data as { error?: string } | null)?.error ?? 'Something went wrong. Please try again.'); return; }
              router.refresh();
              setToast({ id: Date.now() + Math.random(), kind: 'success', text: 'Christmas paintings refreshed.' });
            } catch { setError('Network error. Please try again.'); }
            finally { setBusy(false); }
          }}>Refresh paintings</button>
        </div>
      </section>
    </div>
  );
}
