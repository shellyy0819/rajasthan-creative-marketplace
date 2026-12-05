'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import './WorkshopPreview.css';

/** Shown to an admin who is previewing the new workshop page design on the live site: only a small Stop preview button floating at the top right, so the page looks exactly as visitors will see it. Visitors never get it (the page only renders it for a previewing admin). */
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
    <div className="design-preview-stop">
      {failed && <span role="status" className="design-preview-error">Could not stop the preview. Please try again.</span>}
      <button type="button" className="button" aria-busy={pending} disabled={pending} onClick={() => void stop()}>Stop preview</button>
    </div>
  );
}
