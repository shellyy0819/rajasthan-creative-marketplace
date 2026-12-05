'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import './WorkshopPreview.css';

/** Shown to an admin who is previewing the new workshop page design on the live site. Visitors never get it (the page only renders it for a previewing admin). */
export function DesignPreviewBar() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function stop() {
    if (pending) return;
    setPending(true); setFailed(false);
    try {
      const r = await fetch('/api/admin/workshop-design/preview', { method: 'DELETE' });
      if (!r.ok) throw new Error('failed');
      router.refresh();
    } catch { setFailed(true); }
    setPending(false);
  }
  return (
    <div className="design-preview-bar">
      <span role="status" className="design-preview-text">You are previewing the new workshop design. Only you can see it.</span>
      {failed && <span role="status" className="design-preview-error">Could not stop the preview. Please try again.</span>}
      <div className="design-preview-actions">
        <button type="button" className="button" aria-busy={pending} disabled={pending} onClick={() => void stop()}>Stop preview</button>
        <Link className="design-preview-link" href="/dashboard/workshops">Workshop settings</Link>
      </div>
    </div>
  );
}
