'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { rememberPreview } from '@/lib/product-preview';
import { canResize, resizedUrl } from '@/lib/photo-sizes';
import type { PaintingPhoto } from '@/lib/christmas-paintings';

/**
 * A still of the room, drawn by the same scene (empty frames, the first moment of the live scene), shows at once; the live 3D scene fades in over it when it
 * has drawn its first frames, and the paintings then appear one by one as their photos arrive. The name carries a version: the file is cached for a year.
 */
const POSTER = '/christmas/hero-room-v2.jpg';
/** How the still is framed (it is 16:9, cropped by `cover` around 70% of its width, the room slid right by 14%): the live scene frames itself the same way. */
/** Where the tree stands in the still, as a fraction of its width (the star and the trunk are at about 63% of it). */
const TREE_AT = 0.634;
/** On a phone or tablet (900px and narrower) the box is tall, so a fixed 70% crop would slide the tree off to the left: crop so the tree stays in the middle instead (same as the poster's object-position in christmas.css). */
const cropAt = (w: number, h: number) => {
  const full = Math.max(w, h * (16 / 9));
  if (w > 900 || full <= w) return 0.7;
  return Math.min(1, Math.max(0, (TREE_AT * full - w / 2) / (full - w)));
};
const COVER = { aspect: 16 / 9, x: cropAt, shift: 0.14 };

/** The photo as WebGL may read it: our own uploads through the same-site resizer, anything else as given (it only draws if that host allows it). */
const textureUrl = (src: string) => (canResize(src) ? resizedUrl(src, 480) : src);

/** How many cards hang on the tree (see scene.ts). */
const CARDS = 12;

const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * The Christmas hero's art: a living room with a tree hung with paintings from the shop. It starts when it is about to scroll into view,
 * and never starts for visitors who asked for less data; they keep the still image. Drag turns the room; hovering a painting shows its Click To Shop pill, and a click or tap opens the product.
 */
export function ChristmasRoom({ paintings, gifts = [] }: { paintings: PaintingPhoto[]; gifts?: PaintingPhoto[] }) {
  preload(POSTER, { as: 'image', fetchPriority: 'high' });
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const router = useRouter();
  const pills = useRef<(HTMLAnchorElement | null)[]>([]);
  const warmed = useRef(new Set<number>());
  // What the product page needs to open with its real title and photo at once, as a shop card hands it over (see ProductLink).
  const remember = useCallback((i: number) => { const p = paintings[i % paintings.length]; if (p) rememberPreview(p.href, { name: p.name, category: p.category, pricePaise: p.pricePaise, imageUrl: p.src, seller: p.seller, city: p.city, variant: i }); }, [paintings]);
  // The twelve cards in turn take the photos given (as the scene does), so card i is painting i modulo how many there are; with none, there is nothing to shop.
  const shop = paintings.length ? Array.from({ length: CARDS }, (_, i) => paintings[i % paintings.length]) : [];

  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    if (!root || !canvas || saveData()) return;
    let api: { dispose(): void } | null = null;
    // Only the card under the pointer shows its pill. The first time, the page is fetched ahead and its preview kept, so a click opens at once.
    const onHover = (hovered: number) => {
      pills.current.forEach((el, i) => el?.classList.toggle('is-hover', i === hovered));
      if (hovered < 0 || warmed.current.has(hovered)) return;
      warmed.current.add(hovered);
      remember(hovered);
      router.prefetch(paintings[hovered % paintings.length].href);
    };
    // A tap on a card: click its link, so the visit opens the product the same way the pill does (client navigation, prefetched).
    const onOpen = (i: number) => pills.current[i]?.click();
    // A tap on a gift box opens a random trending product (the tree's own products when none is trending), the same way a card does.
    const onGift = () => {
      const pool = gifts.length ? gifts : paintings;
      const p = pool[Math.floor(Math.random() * pool.length)];
      if (!p) return;
      rememberPreview(p.href, { name: p.name, category: p.category, pricePaise: p.pricePaise, imageUrl: p.src, seller: p.seller, city: p.city, variant: 0 });
      router.push(p.href);
    };
    // Called every frame by the scene: move each pill onto its card and hide it while the card faces away. Straight onto the elements, so React does not re-render 60 times a second.
    const onLabels = (cards: { x: number; y: number; on: boolean }[]) => cards.forEach((c, i) => {
      const el = pills.current[i];
      if (!el) return;
      el.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) translate(-50%, -50%)`;
      el.style.visibility = c.on ? 'visible' : 'hidden';
    });
    let cancelled = false;
    const io = new IntersectionObserver(entries => {
      if (!entries[0]?.isIntersecting) return;
      io.disconnect();
      void import('./scene').then(({ createChristmasRoom }) => {
        if (cancelled) return;
        api = createChristmasRoom(canvas, root, { paintings: paintings.map(p => ({ name: p.name, url: textureUrl(p.src), seller: p.seller, logo: p.sellerLogo ? textureUrl(p.sellerLogo) : undefined })), cover: COVER, onLabels, onOpen, onHover, onGift, onReady: () => { if (!cancelled) setLive(true); } });
      }).catch(() => { /* the still image stays */ });
    }, { rootMargin: '200px' });
    io.observe(root);
    return () => { cancelled = true; io.disconnect(); api?.dispose(); };
  }, [paintings, gifts, router, remember]);

  return (
    <div ref={rootRef} className={`xmas-room${live ? ' is-live' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="xmas-room-poster" src={POSTER} alt="" width={1280} height={720} decoding="async" />
      <canvas ref={canvasRef} className="xmas-room-canvas" role="img" aria-label="A living room with a Christmas tree hung with paintings. Drag to look around, tap a product to view details." />
      <div className="xmas-room-cap" data-t3cap hidden />
      {shop.map((p, i) => <Link key={i} ref={el => { pills.current[i] = el; }} className="xmas-shop" href={p.href} aria-label={`Shop ${p.name}`} onPointerDown={() => remember(i)} onClick={() => remember(i)}>Click To Shop</Link>)}
      <p className="xmas-room-hint" aria-hidden="true">Drag to look around<br />Tap a product to view details</p>
    </div>
  );
}
