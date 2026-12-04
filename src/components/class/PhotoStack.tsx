'use client';
import { useState } from 'react';
import { PhotoViewer } from '../PhotoButton';

const SLOTS = ['front', 'back', 'back2'] as const;

/**
 * The seller's photos on the taped workshop page: up to three stacked like taped prints, the front one large.
 * The front photo opens the full-size viewer (every photo, not only the three shown); a back photo comes to the front when pressed.
 * Only data-slot changes here; the movement is the stylesheet's.
 */
export function PhotoStack({ images, title }: { images: string[]; title: string }) {
  const total = images.length;
  const n = Math.min(total, 3);
  // order[0] is the front photo, order[1] the first one behind it, order[2] the last.
  const [order, setOrder] = useState<number[]>(() => Array.from({ length: n }, (_, i) => i));
  const [open, setOpen] = useState<number | null>(null);
  if (n === 0) return null;
  const bring = (i: number) => setOrder(o => [i, o[0], ...o.slice(1).filter(x => x !== i)]);
  return (
    <div className="ct-stack" data-count={n}>
      <div className="ct-arch" aria-hidden="true" />
      {Array.from({ length: n }, (_, i) => {
        const slot = SLOTS[order.indexOf(i)];
        const isFront = slot === 'front';
        return (
          <button
            key={images[i] + i}
            type="button"
            className="ct-photo"
            data-slot={slot}
            aria-label={isFront ? `${title}, photo ${i + 1} of ${total}. Open photo` : `Bring photo ${i + 1} of ${total} to the front`}
            onClick={() => (isFront ? setOpen(i) : bring(i))}
          >
            <span className="ct-tape" aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[i]} alt={`${title}, photo ${i + 1} of ${total}`} loading={i === 0 ? 'eager' : 'lazy'} referrerPolicy="no-referrer" />
          </button>
        );
      })}
      {open !== null && <PhotoViewer images={images} start={open} label={title} onClose={() => setOpen(null)} />}
    </div>
  );
}
