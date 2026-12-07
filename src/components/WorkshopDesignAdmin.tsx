'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toast, type ToastState } from './Toast';
import type { WorkshopDesign } from '@/lib/workshop-design';
import './AdminTableControls.css';

type Confirm = 'publish' | 'back';
const SETTING = '/api/admin/settings/workshop-design';
const PREVIEW = '/api/admin/workshop-design/preview';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const COPY: Record<Confirm, { title: string; text: string; yes: string; design: WorkshopDesign; done: string }> = {
  publish: { title: 'Publish new design?', text: 'Every workshop, meetup, pop-up, market and online class page will switch to the new design for all visitors.', yes: 'Publish', design: 'taped', done: 'Published. Visitors see the new design within a few seconds.' },
  back: { title: 'Switch back to current design?', text: 'Every workshop, meetup, pop-up, market and online class page will go back to the current design for all visitors.', yes: 'Switch back', design: 'current', done: 'Switched back to the current design.' },
};

/** The question before a change that every visitor sees. Escape, Cancel and a click outside close it (not while the request runs); focus is trapped and returns to the opener. */
function ConfirmDialog({ kind, busy, onCancel, onConfirm }: { kind: Confirm; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [opener] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)));
  const uid = useId();
  const c = COPY[kind];
  const close = () => { if (!busy) onCancel(); };

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }   // the attribute is the fallback where showModal does not exist
    cancelRef.current?.focus();
    return () => {
      if (d?.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
      opener?.focus?.();
    };
  }, [opener]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const stops = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!stops.length) return;
    const head = stops[0], tail = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === head) { e.preventDefault(); tail.focus(); }
    else if (!e.shiftKey && document.activeElement === tail) { e.preventDefault(); head.focus(); }
  }

  return (
    <dialog ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${uid}-h`} aria-describedby={`${uid}-t`} className="user-action-dialog"
      onKeyDown={onKeyDown} onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === ref.current) close(); }}>
      <div className="dialog-head">
        <h2 id={`${uid}-h`}>{c.title}</h2>
        <button type="button" className="icon-btn" onClick={close} disabled={busy} aria-label="Close">✕</button>
      </div>
      <p id={`${uid}-t`}>{c.text}</p>
      <div className="admin-actions">
        <button type="button" className="button primary" disabled={busy} aria-busy={busy} onClick={onConfirm}>{c.yes}</button>
        <button ref={cancelRef} type="button" className="button" onClick={close} disabled={busy}>Cancel</button>
      </div>
    </dialog>
  );
}

/**
 * Which design the workshop pages (in-person listings and online classes) use. An admin can look at the new one alone (a cookie only they carry), publish it for every
 * visitor, or switch back. `live` is the saved setting and `previewing` is true only for the admin who set the preview cookie.
 */
export function WorkshopDesignAdmin({ live, previewing }: { live: WorkshopDesign; previewing: boolean }) {
  const router = useRouter();
  const [liveNow, setLiveNow] = useState(live);
  const [previewOn, setPreviewOn] = useState(previewing);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<Confirm | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const notify = (kind: 'success' | 'error', text: string) => setToast({ id: Date.now() + Math.random(), kind, text });
  const closeToast = useCallback(() => setToast(null), []);
  const cancelConfirm = useCallback(() => setConfirming(null), []);
  useEffect(() => setLiveNow(live), [live]);
  useEffect(() => setPreviewOn(previewing), [previewing]);

  /** One request at a time. Returns the answer's body when it worked, otherwise shows the API's message and returns undefined. */
  async function call(url: string, method: string, body: unknown, failed: string): Promise<{ ok: true; data: Record<string, unknown> | null } | undefined> {
    if (busy) return undefined;
    setBusy(true);
    try {
      const r = await fetch(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
      const data = await r.json().catch(() => null);
      if (!r.ok) { notify('error', typeof data?.error === 'string' ? data.error : failed); return undefined; }
      return { ok: true, data };
    } catch { notify('error', 'Network error. Please try again.'); return undefined; }
    finally { setBusy(false); }
  }

  async function preview() {
    const res = await call(PREVIEW, 'POST', undefined, 'Could not start the preview. Please try again.');
    if (res) { setPreviewOn(true); router.push('/workshops'); }
  }
  async function stopPreview() {
    const res = await call(PREVIEW, 'DELETE', undefined, 'Could not stop the preview. Please try again.');
    if (res) { setPreviewOn(false); router.refresh(); }
  }
  async function change(kind: Confirm) {
    const c = COPY[kind];
    const res = await call(SETTING, 'PUT', { design: c.design }, 'Could not save the design. Please try again.');
    setConfirming(null);
    if (!res) return;
    setLiveNow(c.design);
    router.refresh();
    notify('success', c.done);
  }

  return (
    <section className="sign-admin design-admin" aria-labelledby="design-admin-h">
      <h2 id="design-admin-h">Workshop page design</h2>
      <p className="design-admin-status">Live for everyone: {liveNow === 'taped' ? 'New design' : 'Current design'}</p>
      <div className="admin-row-actions">
        {liveNow === 'taped' ? (
          <button type="button" className="button outline" disabled={busy} aria-busy={busy} onClick={() => setConfirming('back')}>Switch back to current design</button>
        ) : (
          <>
            {previewOn ? (
              <>
                <span className="design-admin-state">Previewing: on</span>
                <button type="button" className="button outline" disabled={busy} aria-busy={busy} onClick={() => void stopPreview()}>Stop preview</button>
              </>
            ) : (
              <button type="button" className="button outline" disabled={busy} aria-busy={busy} onClick={() => void preview()}>Preview new design</button>
            )}
            <button type="button" className="button primary" disabled={busy} aria-busy={busy} onClick={() => setConfirming('publish')}>Publish new design</button>
          </>
        )}
      </div>
      {confirming && <ConfirmDialog kind={confirming} busy={busy} onCancel={cancelConfirm} onConfirm={() => void change(confirming)} />}
      <Toast toast={toast} onClose={closeToast} />
    </section>
  );
}
