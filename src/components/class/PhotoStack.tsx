'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { PhotoViewer } from '../PhotoButton';

const SLOTS = ['front', 'back', 'back2'] as const;
/** How far (px) a photo must be dragged before it lets go; less than this and it springs back. */
const THRESHOLD = 48;
/** Movement under this (px) is a tap, not a drag. */
const TAP = 6;
/** The browser remembers the swipe hint was shown, so it appears on the first visit only, across every workshop. */
const SEEN_KEY = 'ct-swipe-hint-seen';
/** How long (ms) the hint stays before it lets go by itself. */
const HINT_MS = 3200;

/**
 * The seller's photos on the taped workshop page: up to three stacked like taped prints, the front one large.
 * The front photo opens the full-size viewer (every photo, not only the three shown); a back photo comes to the front when pressed.
 * With more than one photo they also move under a thumb: drag the front photo left to send it behind the others (the next one comes
 * forward) or right to bring the last one forward; drag a back photo to bring it to the front. The arrow keys do the same.
 * Only data-slot (and, while dragging, the --dx offset) changes here; the movement is the stylesheet's.
 * First visit on a touch screen: when the stack scrolls into view, data-hint nudges the front photo sideways once and a "Swipe" label shows,
 * so people find out it moves. It goes after a few seconds or at the first touch, and is never shown again in that browser.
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
  const box = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (n < 2 || !window.matchMedia?.('(pointer: coarse)').matches) return; // a mouse has the grab cursor and the arrow keys
    let store: Storage;
    try { store = window.localStorage; if (store.getItem(SEEN_KEY)) return; } catch { return; } // cannot remember it: never show a hint that would repeat on every visit
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => { try { store.setItem(SEEN_KEY, '1'); } catch { /* shown once on this page at worst */ } setHint(true); timer = setTimeout(() => setHint(false), HINT_MS); };
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') { show(); return () => clearTimeout(timer); }
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); show(); } }, { threshold: 0.6 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(timer); };
  }, [n]);
  if (n === 0) return null;
  const canDrag = n > 1;
  const bring = (i: number) => setOrder(o => [i, o[0], ...o.slice(1).filter(x => x !== i)]);
  /** The front photo: dir 1 sends it behind the others (the next comes forward), -1 brings the last one forward. A back photo just comes forward. */
  const settle = (i: number, dir: 1 | -1) => {
    if (order[0] !== i) return bring(i);
    setOrder(o => (dir === 1 ? [...o.slice(1), o[0]] : [o[o.length - 1], ...o.slice(0, -1)]));
  };
  return (
    <div ref={box} className="ct-stack" data-count={n} {...(hint ? { 'data-hint': 'true' } : {})}>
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
                setHint(false);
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
            <span className="ct-photo-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[i]} alt={`${title}, photo ${i + 1} of ${total}`} loading={i === 0 ? 'eager' : 'lazy'} referrerPolicy="no-referrer" draggable={false} />
              {/* Photos are shown whole on phones: a blurred copy fills the bars around them, the same as on the product cards. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="product-photo-bg is-loaded" src={images[i]} alt="" aria-hidden="true" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            </span>
          </button>
        );
      })}
      {hint && <span className="ct-swipe-hint" aria-hidden="true">‹ Swipe ›</span>}
      {open !== null && <PhotoViewer images={images} start={open} label={title} onClose={() => setOpen(null)} />}
    </div>
  );
}
