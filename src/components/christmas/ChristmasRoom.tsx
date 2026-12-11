'use client';
import { useEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import { canResize, resizedUrl } from '@/lib/photo-sizes';
import type { PaintingPhoto } from '@/lib/christmas-paintings';

/**
 * A still of the room, drawn by the same scene (empty frames, the first moment of the live scene), shows at once; the live 3D scene fades in over it when it
 * has drawn its first frames, and the paintings then appear one by one as their photos arrive. The name carries a version: the file is cached for a year.
 */
const POSTER = '/christmas/hero-room-v2.jpg';
/** How the still is framed (it is 16:9, cropped by `cover` around 70% of its width, the room slid right by 14%): the live scene frames itself the same way. */
const COVER = { aspect: 16 / 9, x: 0.7, shift: 0.14 };

/** The photo as WebGL may read it: our own uploads through the same-site resizer, anything else as given (it only draws if that host allows it). */
const textureUrl = (src: string) => (canResize(src) ? resizedUrl(src, 480) : src);

const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * The Christmas hero's art: a living room with a tree hung with paintings from the shop. It starts when it is about to scroll into view,
 * and never starts for visitors who asked for less data; they keep the still image. Drag turns the room, a tap on a painting shows its name.
 */
export function ChristmasRoom({ paintings }: { paintings: PaintingPhoto[] }) {
  preload(POSTER, { as: 'image', fetchPriority: 'high' });
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    if (!root || !canvas || saveData()) return;
    let api: { dispose(): void } | null = null;
    let cancelled = false;
    const io = new IntersectionObserver(entries => {
      if (!entries[0]?.isIntersecting) return;
      io.disconnect();
      void import('./scene').then(({ createChristmasRoom }) => {
        if (cancelled) return;
        api = createChristmasRoom(canvas, root, { paintings: paintings.map(p => ({ name: p.name, url: textureUrl(p.src) })), cover: COVER, onReady: () => { if (!cancelled) setLive(true); } });
      }).catch(() => { /* the still image stays */ });
    }, { rootMargin: '200px' });
    io.observe(root);
    return () => { cancelled = true; io.disconnect(); api?.dispose(); };
  }, [paintings]);

  return (
    <div ref={rootRef} className={`xmas-room${live ? ' is-live' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="xmas-room-poster" src={POSTER} alt="" width={1280} height={720} decoding="async" />
      <canvas ref={canvasRef} className="xmas-room-canvas" role="img" aria-label="A living room with a Christmas tree hung with paintings. Drag to look around, scroll or pinch to zoom." />
      <div className="xmas-room-cap" data-t3cap hidden />
      <p className="xmas-room-hint" aria-hidden="true">Drag to look around<br />Pinch or Ctrl + scroll to zoom<br />Tap a painting for its name</p>
    </div>
  );
}
