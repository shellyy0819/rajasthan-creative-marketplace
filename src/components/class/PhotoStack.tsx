'use client';
import { useRef, useState, type CSSProperties } from 'react';
import { PhotoViewer } from '../PhotoButton';

const SLOTS = ['front', 'back', 'back2'] as const;
/** How far (px) a photo must be dragged before it lets go; less than this and it springs back. */
const THRESHOLD = 48;
/** Movement under this (px) is a tap, not a drag. */
const TAP = 6;

/**
 * The seller's photos on the taped workshop page: up to three stacked like taped prints, the front one large.
 * The front photo opens the full-size viewer (every photo, not only the three shown); a back photo comes to the front when pressed.
 * With more than one photo they also move under a thumb: drag the front photo left to send it behind the others (the next one comes
 * forward) or right to bring the last one forward; drag a back photo to bring it to the front. The arrow keys do the same.
 * Only data-slot (and, while dragging, the --dx offset) changes here; the movement is the stylesheet's.
 */
export function PhotoStack({ images, title }: { images: string[]; title: string }) {
  const total = images.length;
  const n = Math.min(total, 3);
  // order[0] is the front photo, order[1] the first one behind it, order[2] the last.
  const [order, setOrder] = useState<number[]>(() => Array.from({ length: n }, (_, i) => i));
  const [open, setOpen] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ i: number; dx: number } | null>(null);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  if (n === 0) return null;
  const canDrag = n > 1;
  const bring = (i: number) => setOrder(o => [i, o[0], ...o.slice(1).filter(x => x !== i)]);
  /** The front photo: dir 1 sends it behind the others (the next comes forward), -1 brings the last one forward. A back photo just comes forward. */
  const settle = (i: number, dir: 1 | -1) => {
    if (order[0] !== i) return bring(i);
    setOrder(o => (dir === 1 ? [...o.slice(1), o[0]] : [o[o.length - 1], ...o.slice(0, -1)]));
  };
  return (
    <div className="ct-stack" data-count={n}>
      <div className="ct-arch" aria-hidden="true" />
      {Array.from({ length: n }, (_, i) => {
        const slot = SLOTS[order.indexOf(i)];
        const isFront = slot === 'front';
        const dragging = drag?.i === i;
        return (
          <button
            key={images[i] + i}
            type="button"
            className="ct-photo"
            data-slot={slot}
            {...(dragging ? { 'data-drag': 'true', style: { '--dx': `${drag.dx}px`, '--rot': `${drag.dx / 20}deg` } as CSSProperties } : {})}
            aria-label={isFront ? `${title}, photo ${i + 1} of ${total}. Open photo` : `Bring photo ${i + 1} of ${total} to the front`}
            onClick={() => {
              if (moved.current) { moved.current = false; return; } // the click that ends a drag is not a tap
              if (isFront) setOpen(i); else bring(i);
            }}
            {...(canDrag ? {
              onPointerDown: e => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                start.current = e.clientX;
                moved.current = false;
                e.currentTarget.setPointerCapture?.(e.pointerId);
              },
              onPointerMove: e => {
                if (start.current === null) return;
                const dx = e.clientX - start.current;
                if (!moved.current && Math.abs(dx) < TAP) return;
                moved.current = true;
                setDrag({ i, dx });
              },
              onPointerUp: e => {
                if (start.current === null) return;
                const dx = e.clientX - start.current;
                start.current = null;
                setDrag(null);
                if (moved.current && Math.abs(dx) >= THRESHOLD) settle(i, dx < 0 ? 1 : -1);
              },
              onPointerCancel: () => { start.current = null; setDrag(null); },
              onKeyDown: e => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                settle(i, e.key === 'ArrowLeft' ? 1 : -1);
              },
            } : {})}
          >
            <span className="ct-tape" aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[i]} alt={`${title}, photo ${i + 1} of ${total}`} loading={i === 0 ? 'eager' : 'lazy'} referrerPolicy="no-referrer" draggable={false} />
          </button>
        );
      })}
      {open !== null && <PhotoViewer images={images} start={open} label={title} onClose={() => setOpen(null)} />}
    </div>
  );
}
