'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { preload } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { rememberPreview } from '@/lib/product-preview';
import { canResize, resizedUrl } from '@/lib/photo-sizes';
import type { PaintingPhoto } from '@/lib/christmas-paintings';
import { GIFT_SHOW_COUNT, splitPaintings, WALL_ONLY, WALL_SHOW_COUNT } from '@/lib/christmas-wall';
import type { Showcase } from '@/lib/christmas-showcase';
import type { CutoutName } from './gift-cutouts';
import { prefetchPhoto, setCacheVersion } from './photo-cache';

/**
 * A still of the room, drawn by the same scene (empty frames, the first moment of the live scene), shows at once; the live 3D scene fades in over it when it
 * has drawn its first frames, and the paintings then appear one by one as their photos arrive. The name carries a version: the file is cached for a year.
 */
const POSTER = '/christmas/hero-room-v3.jpg';
/** How the still is framed: it is 16:9 with the tree in the middle, and `cover` crops equally from both sides, so the tree stays in the middle at any size of box. The live scene frames itself the same way. */
const COVER = { aspect: 16 / 9, x: 0.5 };

/** The photo as WebGL may read it: our own uploads through the same-site resizer, anything else as given (it only draws if that host allows it). */
const textureUrl = (src: string) => (canResize(src) ? resizedUrl(src, 480) : src);

/** How many cards hang on the tree, and frames on the wall (see scene.ts). */
const CARDS = 12;
const WALL_FRAMES = 9;

/** A named product as the scene takes it. */
const toShow = (p: PaintingPhoto & { cutout?: CutoutName }) => ({ name: p.name, url: textureUrl(p.src), ...(p.cutout ? { cutout: p.cutout } : {}) });

const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * The Christmas hero's art: a living room with a tree hung with paintings from the shop. It starts when it is about to scroll into view,
 * and never starts for visitors who asked for less data; they keep the still image. Drag turns the room; hovering a painting shows its Click To Shop pill, and a click or tap opens the product.
 */
export function ChristmasRoom({ paintings: all, tree = [], showcase, gifts = [], cacheVersion }: { paintings: PaintingPhoto[]; tree?: PaintingPhoto[]; showcase?: Showcase; gifts?: PaintingPhoto[]; cacheVersion?: string }) {
  // The tree's cards (and their Click To Shop pills) show `paintings`: the shop's mix of paintings, candles, crochet and more when it has one, its paintings otherwise.
  // The wall frames show paintings only: Krishna paintings first (they hang on the wall only), then the rest.
  const { paintings, wall } = useMemo(() => {
    const split = splitPaintings(all);
    return { paintings: tree.length ? tree : split.tree, wall: [...all.filter(p => WALL_ONLY.test(p.name)), ...all.filter(p => !WALL_ONLY.test(p.name))] };
  }, [all, tree]);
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
    // The photos start downloading now, alongside the 3D engine (which is the slow part on a phone), instead of after it: by the time the scene is built they are here
    // and every card is drawn at once. The addresses and the CORS asks are exactly the scene's own (scene.ts), so it finds them in the cache.
    setCacheVersion(cacheVersion ?? '');
    paintings.slice(0, CARDS).forEach(p => { prefetchPhoto(textureUrl(p.src), false); if (p.sellerLogo) prefetchPhoto(textureUrl(p.sellerLogo), true); });
    wall.slice(0, WALL_FRAMES).forEach(p => prefetchPhoto(textureUrl(p.src), false));
    [...(showcase?.wall ?? []), ...(showcase?.gifts ?? []).filter(p => !p.cutout)].forEach(p => prefetchPhoto(textureUrl(p.src), false));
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
    // A tap on a named product (a wall picture, a gift box's product, the cake): the wall's are numbered 0 to 4, the gift boxes' 5 to 8 and the table's 9 (the scene's own numbering).
    const onShow = (n: number) => {
      const p = n < WALL_SHOW_COUNT ? showcase?.wall[n] : n < WALL_SHOW_COUNT + GIFT_SHOW_COUNT ? showcase?.gifts[n - WALL_SHOW_COUNT] : showcase?.table;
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
        api = createChristmasRoom(canvas, root, { paintings: paintings.map(p => ({ name: p.name, url: textureUrl(p.src), seller: p.seller, logo: p.sellerLogo ? textureUrl(p.sellerLogo) : undefined })), wall: wall.map(p => ({ name: p.name, url: textureUrl(p.src) })), showcase: showcase && { wall: showcase.wall.map(toShow), gifts: showcase.gifts.map(toShow), table: showcase.table ? toShow(showcase.table) : null }, cacheVersion, cover: COVER, onLabels, onOpen, onHover, onGift, onShow, onReady: () => { if (!cancelled) setLive(true); } });
      }).catch(() => { /* the still image stays */ });
    }, { rootMargin: '200px' });
    io.observe(root);
    return () => { cancelled = true; io.disconnect(); api?.dispose(); };
  }, [paintings, wall, showcase, gifts, cacheVersion, router, remember]);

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
