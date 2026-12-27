/* eslint-disable */
// @ts-nocheck -- the 3D scene is one long procedural script (geometry, canvas textures, lights); its public surface is typed below.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';


import { loadPhoto, setCacheVersion } from './photo-cache';
import { GIFT_SHOW_COUNT, WALL_SHOW_COUNT, type GiftModel } from '@/lib/christmas-wall';

// ---------- paintings (shared) ----------
/** The page's font stack, for the lettering drawn on the cards. */
let FONT = 'system-ui, sans-serif';
let ART = [] as { n: string; u: string; s: string; l: string }[];
/** How many cards hang on the tree (the room shows the same number of Click To Shop pills, see CARDS in ChristmasRoom.tsx). */
const CARD_COUNT = 12;
/** The products shown around the room besides the tree's cards: `url` is the photo (on this site, or sending CORS headers). */
export type Showcase = { wall?: { name: string; url: string }[]; gifts?: { name: string; url: string; model?: GiftModel }[]; table?: { name: string; url: string } | null };
const FADE_MS = 520, FADE_GAP_MS = 230, WALL_AFTER_MS = CARD_COUNT * FADE_GAP_MS + 200;
const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Starts photo fades one after another, FADE_GAP_MS apart, in the order the photos arrive. */
let slotAt = 0;
/** Settles when the scene has drawn its first frames; photos wait for it. */
let whenReadyP: Promise<void> = Promise.resolve();
function fadeInSlot(run: (done: () => void) => void) {
  const now = performance.now();
  slotAt = Math.max(slotAt, now) + FADE_GAP_MS;
  setTimeout(() => run(() => {}), slotAt - FADE_GAP_MS - now);
}
/** The wall frames' photos: the shop's named products in the frames of SHOW_FRAMES, the wall's paintings in turn (biggest frames first) in the rest. `show` is the frame's product number when it holds one. */
let WALL = [] as { u: string; show?: number }[];
/** The products shown outside the tree: on the wall (up to WALL_SHOW_COUNT), half out of gift boxes (up to GIFT_SHOW_COUNT) and on the table. Their numbers are the ones onShow is called with: the wall's 0 to 4, the gifts' 5 to 8, the table's 9. */
let SHOW_GIFTS = [] as { name: string; url: string; model?: GiftModel }[];
let SHOW_TABLE = null as { name: string; url: string } | null;
const SHOW_GIFT_AT = WALL_SHOW_COUNT, SHOW_TABLE_AT = WALL_SHOW_COUNT + GIFT_SHOW_COUNT;
/** The wall frames that hold the named products, in order: the big one over the fireplace first, then the cluster beside it. */
const SHOW_FRAMES = [4, 1, 2, 7, 9];
/** Every wall frame, biggest first; the ones that hold no named product get the paintings in this order. */
const ALL_FRAMES = [4, 0, 3, 1, 2, 5, 6, 7, 8, 9, 10];
/** Every part of the named products that a tap opens (wall pictures, the cards in the gifts, the cake and its card), each with `userData.show` = its number. */
let showMeshes = [] as any[];
/** Twelve cards in all: the photos given are used in turn, and with none the cards are left as empty mats. */
function setArt(paintings: { name: string; url: string; seller?: string; logo?: string }[], wallOnly: { url: string }[] = [], showcase: Showcase = {}) {
  ART = Array.from({ length: CARD_COUNT }, (_, i) => { const p = paintings[i % Math.max(paintings.length, 1)]; return p ? { n: p.name, u: p.url, s: p.seller ?? '', l: p.logo ?? '' } : { n: 'Painting', u: '', s: '', l: '' }; });
  const pool = (wallOnly.length ? wallOnly : paintings).map(w => w.url);
  WALL = [];
  (showcase.wall ?? []).slice(0, WALL_SHOW_COUNT).forEach((w, n) => { WALL[SHOW_FRAMES[n]] = { u: w.url, show: n }; });
  ALL_FRAMES.filter(frame => !WALL[frame]).forEach((frame, k) => { WALL[frame] = { u: pool.length ? pool[k % pool.length] : '' }; });
  SHOW_GIFTS = (showcase.gifts ?? []).slice(0, GIFT_SHOW_COUNT);
  SHOW_TABLE = showcase.table ?? null;
}
/** Draws the photo to fill the box, cropped from the middle instead of squeezed: a candle or a crochet photo is rarely square. */
function drawCover(g, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) { g.drawImage(img, x, y, w, h); return; }
  const k = Math.max(w / iw, h / ih), sw = w / k, sh = h / k;
  g.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}
/** What pick() answers for a gift box (cards are 0 to 11). */
const GIFT = 100;
/** What pick() answers for a named product outside the tree: this plus its number. */
const SHOWN = 1000;
/** The gift boxes (by their place in the `gifts` list below) that are left half open to show a product, in the order the products are given. */
const OPEN_GIFTS = [0, 2, 3, 4];
/** Which side of each of those boxes its lid leans on (-1 left, 1 right): the outer side, away from the neighbouring boxes. */
const LID_SIDES = [-1, 1, 1, -1];
/**
 * Small hand-built 3D models of the products shown in the gift boxes (not their photos): `obj` stands on y = 0, `height` is how tall it is, and `sunk` is how much of its
 * foot goes down into the box. A product with no model here is shown as a photo card instead.
 */
function giftModel(THREE, kind){
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...o });
  const obj = new THREE.Group();
  if (kind === 'candle') {
    // A candle moulded as a bridal gown: a fluted skirt, a fitted bodice with shoulders and a collar, and a wick.
    const pts = [[0, 0], [.3, 0], [.31, .03], [.28, .3], [.22, .55], [.12, .66], [.1, .72], [.13, .78], [.09, .86], [.05, .9], [0, .91]].map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(pts, 56), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i); if (y < .62 && y > .02) { const k = 1 + .045 * Math.cos(Math.atan2(z, x) * 22); pos.setX(i, x * k); pos.setZ(i, z * k); } }
    geo.computeVertexNormals();
    const pink = mat(0xe98a9c, { roughness: .4, emissive: 0x3a0f16, emissiveIntensity: .5 });
    obj.add(new THREE.Mesh(geo, pink));
    for (const sx of [-1, 1]) { const sh = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), pink); sh.position.set(sx * .12, .77, 0); obj.add(sh); }
    const belt = new THREE.Mesh(new THREE.TorusGeometry(.118, .016, 8, 32), mat(0xf6e6dc, { roughness: .4 })); belt.rotation.x = Math.PI / 2; belt.position.y = .63; obj.add(belt);
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .1, 6), mat(0xf4efe6)); wick.position.y = .95; obj.add(wick);
    return { obj, height: .98, sunk: .3 };
  }
  if (kind === 'rose') {
    // A red crochet rose on a long green stem, with a small green calyx under the bloom.
    const red = mat(0xc8102e, { roughness: 1, side: THREE.DoubleSide }), green = mat(0x6b8f3a, { roughness: 1, side: THREE.DoubleSide });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .7, 8), green); stem.position.y = .35; obj.add(stem);
    const head = new THREE.Group(); head.position.y = .78; obj.add(head);
    const core = new THREE.Mesh(new THREE.SphereGeometry(.12, 14, 10), mat(0x8f0b20, { roughness: 1 })); core.scale.y = 1.15; head.add(core);
    [[4, .13, .55, .2], [5, .19, .95, .02], [6, .25, 1.25, -.08]].forEach(([count, r, tilt, y], ring) => {
      for (let i = 0; i < count; i++) {
        const a = i / count * Math.PI * 2 + ring * .5, petal = new THREE.Mesh(new THREE.SphereGeometry(.17, 14, 8, 0, Math.PI * 2, 0, Math.PI * .5), red);
        petal.scale.set(1, .7, .5); petal.position.set(Math.cos(a) * r * .5, y, Math.sin(a) * r * .5); petal.rotation.set(Math.sin(a) * tilt, -a, -Math.cos(a) * tilt * .0); petal.lookAt(Math.cos(a) * 2, y + .6 + (2 - tilt) * .15, Math.sin(a) * 2);
        petal.rotateX(-Math.PI / 2); head.add(petal);
      }
    });
    for (let i = 0; i < 3; i++) { const a = i * 2.1, lf = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), green); lf.scale.set(1, .35, 1.5); lf.position.set(Math.cos(a) * .1, .68, Math.sin(a) * .1); lf.rotation.y = -a; lf.rotation.z = .5; obj.add(lf); }
    return { obj, height: 1.02, sunk: .4 };
  }
  if (kind === 'hat') {
    // A yellow crochet sun hat: a rounded crown with a small green top, a ruffled brim, and two ties. It leans on the box's rim, tilted back to face the room.
    const yellow = mat(0xf0d676, { roughness: 1, side: THREE.DoubleSide });
    const tilt = new THREE.Group(); tilt.rotation.x = -.6; tilt.position.y = .34; obj.add(tilt);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(.22, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5), yellow); crown.scale.y = .8; tilt.add(crown);
    const brim = new THREE.RingGeometry(.2, .42, 64, 1), bp = brim.attributes.position;
    for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), r = Math.hypot(x, y), k = (r - .2) / .22; bp.setZ(i, -.02 * k + .045 * k * Math.sin(Math.atan2(y, x) * 9)); }
    brim.computeVertexNormals(); const bm = new THREE.Mesh(brim, yellow); bm.rotation.x = -Math.PI / 2; tilt.add(bm);
    const top = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), mat(0x7aa83a, { roughness: 1 })); top.scale.y = .5; top.position.y = .18; tilt.add(top);
    for (const sx of [-1, 1]) {
      const tie = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(sx * .3, -.01, .1), new THREE.Vector3(sx * .36, -.12, .2), new THREE.Vector3(sx * .3, -.3, .3), new THREE.Vector3(sx * .38, -.42, .36)]), 16, .012, 6), yellow); tilt.add(tie);
    }
    return { obj, height: .84, sunk: .12 };
  }
  return null;
}
/**
 * Turns a tied box into a half-open one: a dark inside with tissue paper, the product's photo standing in it two thirds out (a tap opens the product),
 * and the lid leaning against the box on `side` (-1 left, 1 right).
 */
function openGift(THREE, grp, g, item, n, boxMat, ribbonMat, side){
  const m = Math.min(g.w, g.d);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(g.w * .9, g.d * .9), new THREE.MeshStandardMaterial({ color: 0x24090f, roughness: 1 }));
  inside.rotation.x = -Math.PI / 2; inside.position.y = g.h * 1.012; grp.add(inside);
  const tissue = new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 1, side: THREE.DoubleSide });
  [[-.28, .18, .45], [.3, -.1, -.5]].forEach(([dx, dz, rz]) => {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(g.w * .42, .3), tissue);
    t.position.set(dx * g.w, g.h + .09, dz * g.d); t.rotation.set(-.4 - dz, rz, rz * .5); grp.add(t);
  });
  const model = giftModel(THREE, item.model);
  if (model) {
    // A 3D model of the product itself, standing in the box about a third of the way down (the hat leans on its rim); a tap on any part of it opens the product.
    const { obj, height, sunk } = model, s = m * (item.model === 'hat' ? .95 : 1.25) / (item.model === 'hat' ? .84 : height);
    obj.scale.setScalar(s); obj.position.set(0, g.h * 1.01 - sunk * s, 0); obj.rotation.y = -g.ry + (n % 2 ? .3 : -.3);   // faces the room whichever way the box is turned
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.show = n; showMeshes.push(o); } });
    grp.add(obj);
  } else {
  const pw = m * .8, ph = pw * 1.15;
  const card = new THREE.Group();
  const back = new THREE.Mesh(new THREE.BoxGeometry(pw + .05, ph + .05, .02), new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: .9 }));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: artTex(THREE, item.url, pw / ph, true), color: 0xa8a39a }));
  pic.position.z = .0115; pic.userData.show = n; showMeshes.push(pic);
  card.add(back, pic);
  card.position.set(0, g.h + ph * .12, 0); card.rotation.order = 'YXZ'; card.rotation.y = -g.ry + (n % 2 ? .22 : -.22); card.rotation.x = -.12;   // faces the room whichever way the box is turned
  grp.add(card);
  }
  const L = g.w * 1.04, t = g.h * .22, pivot = new THREE.Group();
  const lid = new THREE.Mesh(new THREE.BoxGeometry(L, t, g.d * 1.04), boxMat); lid.position.set(side * L / 2, t / 2, 0); lid.castShadow = true;
  const rib = new THREE.Mesh(new THREE.BoxGeometry(L * .14, t * 1.05, g.d * 1.06), ribbonMat); rib.position.set(side * L / 2, t / 2, 0);
  pivot.add(lid, rib); pivot.position.set(side * (g.w / 2 + .35), 0, 0); pivot.rotation.z = Math.PI / 2 + side * .3; grp.add(pivot);
}
function addPaintings(THREE, tree, envR, domEl, camera, capEl, onOpen, onHover, onGift, giftMeshes, onShow){
  const W = 0.62, H = 0.78, DROP = 0.2, LEAN = 0.4, items = [], halos = [];   // LEAN: how far the card's foot swings out from its hook, about the slope of the tree's side
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8b160, metalness: 1, roughness: 0.3 });
  const paper = new THREE.MeshBasicMaterial({ color: 0x8a857a });
  const gc = document.createElement('canvas'); gc.width = gc.height = 64; { const q = gc.getContext('2d'), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,214,140,1)'); gr.addColorStop(.25, 'rgba(255,190,100,.45)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); }
  const glowT = new THREE.CanvasTexture(gc); glowT.colorSpace = THREE.SRGBColorSpace;
  const bulbGeo = new THREE.SphereGeometry(0.016, 10, 8);
  const geo = new THREE.BoxGeometry(W, H, 0.018);
  ART.forEach((a, i) => {
    const cv = document.createElement('canvas'); cv.width = 416; cv.height = 528;
    const g = cv.getContext('2d'); g.scale(2, 2);
    const drawMat = () => {
      g.fillStyle = '#fffdf9'; g.fillRect(0, 0, 208, 264);
      g.strokeStyle = '#e5ddd1'; g.lineWidth = 2; g.strokeRect(22, 22, 164, 164);
      g.fillStyle = '#efe6d6'; g.fillRect(24, 24, 160, 160);
      if (a.s) footer();
      else { g.lineCap = 'round'; g.strokeStyle = '#d9ceba'; g.lineWidth = 6; g.beginPath(); g.moveTo(48, 224); g.lineTo(160, 224); g.stroke();
        g.strokeStyle = '#e5ddd1'; g.beginPath(); g.moveTo(64, 240); g.lineTo(144, 240); g.stroke(); }
    };
    // The strip under the photo: the seller's logo (their first letter on green until it loads, or if it never does) and their name.
    let logo: HTMLImageElement | null = null, logoOk = false;
    const footer = () => {
      const cx = 42, cy = 224, r = 17;
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
      if (logoOk) { const k = Math.max(2 * r / logo.width, 2 * r / logo.height); g.fillStyle = '#fffdf9'; g.fillRect(cx - r, cy - r, 2 * r, 2 * r); g.drawImage(logo, cx - logo.width * k / 2, cy - logo.height * k / 2, logo.width * k, logo.height * k); }
      else { g.fillStyle = '#405746'; g.fillRect(cx - r, cy - r, 2 * r, 2 * r); g.fillStyle = '#fffdf9'; g.font = `700 18px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.s.trim().charAt(0).toUpperCase(), cx, cy + 1); }
      g.restore();
      g.strokeStyle = '#e5ddd1'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#252a24'; g.font = `700 14px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
      let name = a.s.trim(); const room = 208 - 70 - 14;
      while (name.length > 1 && g.measureText(name).width > room) name = name.slice(0, -1);
      g.fillText(name === a.s.trim() ? name : name.trimEnd() + '…', 70, cy + 1);
    };
    if (a.s && a.l) loadPhoto(a.l, true, (im, warm) => { logo = im; logoOk = true; if (!warm) redraw(); }); // a host that does not allow it just fails to load: the letter stays
    drawMat();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    let img: HTMLImageElement | null = null;
    // Every card starts as an empty mat, the same as the still image the page shows first. A photo is drawn in once the scene is on screen,
    // one card after another, each fading up over half a second, so nothing pops.
    let alpha = 0, shown = false;
    const redraw = () => {
      drawMat();
      if (shown && img) {
        g.globalAlpha = alpha; drawCover(g, img, 24, 24, 160, 160); g.globalAlpha = 1;
        const pool = g.createRadialGradient(104, 18, 2, 104, 18, 120); pool.addColorStop(0, 'rgba(255,214,150,.30)'); pool.addColorStop(1, 'rgba(255,214,150,0)'); g.fillStyle = pool; g.fillRect(0, 0, 208, 264);
      }
      tex.needsUpdate = true;
    };
    const paintPhoto = (a) => { alpha = a; shown = true; redraw(); };
    const fadeIn = () => whenReadyP.then(() => fadeInSlot(done => {
      const t0 = performance.now();
      const step = () => { const k = Math.min(1, (performance.now() - t0) / FADE_MS); paintPhoto(reducedMotion ? 1 : k); if (k < 1 && !reducedMotion) requestAnimationFrame(step); else done(); };
      step();
    }));
    // A photo this tab has already loaded is drawn at once; a new one fades in when its turn comes.
    if (a.u) loadPhoto(a.u, false, (im, warm) => { img = im; if (warm) paintPhoto(1); else fadeIn(); });
    const front = new THREE.MeshBasicMaterial({ map: tex, color: 0xb0aba2 });
    const card = new THREE.Mesh(geo, [paper, paper, paper, paper, front, paper]);
    card.castShadow = true; card.position.set(0, -(DROP + H / 2), 0);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, DROP, 5), gold); str.position.y = -DROP / 2;
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.03), gold); clip.position.y = -DROP - 0.02;
    const bulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.3, .6), toneMapped: false })); bulb.position.set(0, -DROP - 0.075, 0.03);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); halo.scale.setScalar(0.2); halo.position.copy(bulb.position);
    const grp = new THREE.Group(); grp.add(card, str, clip, bulb, halo); halos.push(halo);
    // The card hangs from a hook on a branch: the hook sits in the needles at the tree's edge at the hook's own height (the tree is narrower up there than
    // at the card's middle), and the card lies back against the slope of the tree below it, so nothing floats in the air.
    const t = i / (ART.length - 1), y = 1.7 + t * 2.15, ang = i * 2.39996 + 0.4;
    const ay = y + H / 2 + DROP, r = envR(ay) * 0.9 + 0.02;
    grp.position.set(Math.cos(ang) * r, ay, Math.sin(ang) * r);
    grp.rotation.order = 'YXZ';   // turn to face outwards first, then lean: the lean is then towards the tree's axis for every card, not only the one facing the camera
    grp.rotation.y = Math.PI / 2 - ang + (i % 2 ? 0.06 : -0.06); grp.rotation.x = -LEAN;
    grp.userData = { i, ph: i * 1.7, s: 1, tgt: 1 };
    card.userData.p = grp; tree.add(grp); items.push({ grp, card });
  });
  const ray = new THREE.Raycaster(), v = new THREE.Vector2(); let down = null, sel = -1;
  const meshes = items.map(o => o.card);
  function pick(e){
    const r = domEl.getBoundingClientRect(); v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v, camera); const h = ray.intersectObjects(meshes.concat(onGift ? giftMeshes : [], onShow ? showMeshes : []), false)[0];   // the nearest thing hit: a card in front of a gift hides it
    if (!h) return -1;
    return h.object.userData.show !== undefined ? SHOWN + h.object.userData.show : h.object.userData.p ? h.object.userData.p.userData.i : GIFT;
  }
  domEl.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  domEl.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; }
    down = null; const k = pick(e);
    if (onOpen) { if (k >= SHOWN) onShow(k - SHOWN); else if (k === GIFT) onGift(); else if (k >= 0) onOpen(k); return; }   // a tap on a card opens its product page; a tap on a named product (wall, gift box, table) opens that one; a tap on a gift box opens a random product
    sel = k === sel ? -1 : k;
    items.forEach((o, j) => { o.grp.userData.tgt = j === sel ? 1.22 : 1; });
    if (capEl) { capEl.textContent = sel >= 0 ? ART[sel].n : ''; capEl.style.display = sel >= 0 ? 'block' : 'none'; }
  });
  // Which card the pointer is over (a mouse or pen; a finger has no hover, it taps). Dragging the room clears it. It is cleared only when the pointer leaves the whole
  // box, not the canvas, so moving onto the Click To Shop pill (a sibling of the canvas) keeps it.
  let lastMove = 0, hov = -1;
  const setHover = k => { if (k !== hov) { hov = k; onHover && onHover(k); } };
  domEl.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    if (e.buttons) { setHover(-1); return; }
    const n = performance.now(); if (n - lastMove < 40) return; lastMove = n;
    const k = pick(e); domEl.style.cursor = k >= 0 ? 'pointer' : 'grab'; setHover(k === GIFT || k >= SHOWN ? -1 : k);   // a gift, and a product outside the tree, has no pill
  });
  (domEl.parentElement || domEl).addEventListener('pointerleave', () => setHover(-1));
  // Where each hanging card is on screen (pixels from the top left of the box), and whether its picture faces the visitor, so a label can sit over it.
  const wp = new THREE.Vector3(), nv = new THREE.Vector3(), cv3 = new THREE.Vector3();
  function project(w, h){
    camera.updateMatrixWorld();
    return items.map(o => {
      o.card.getWorldPosition(wp);
      nv.set(0, 0, 1).transformDirection(o.card.matrixWorld);          // the painted face is the card's +z side
      cv3.copy(camera.position).sub(wp).normalize();
      wp.project(camera);
      const on = nv.dot(cv3) > 0.35 && wp.z < 1 && Math.abs(wp.x) < 1.05 && Math.abs(wp.y) < 1.05;
      return { x: (wp.x + 1) / 2 * w, y: (1 - wp.y) / 2 * h, on };
    });
  }
  return { project, update(t, still){
    halos.forEach((h, k) => { h.material.opacity = still ? .5 : .45 + Math.sin(t * 1.6 + k * 1.9) * .1; });
    items.forEach(o => { const u = o.grp.userData; u.s += (u.tgt - u.s) * 0.18; o.grp.scale.setScalar(u.s); o.grp.rotation.z = still ? 0 : Math.sin(t * 0.8 + u.ph) * 0.04; });
  } };
}

// ---------- living room (shared) ----------
/** The picture of wall frame `i`, `aspect` wide for its height: a painting is stretched to fit as before, a named product is cropped to fit. */
const artSquare = (THREE, i, aspect = 1) => artTex(THREE, WALL[i]?.u, aspect, WALL[i]?.show !== undefined);
/** A texture that starts as an empty mat and fades the photo at `url` in once the scene is on screen, after the tree's own cards. */
function artTex(THREE, url, aspect, cover){
  const cw = 256, ch = Math.round(256 / aspect);
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d'); g.fillStyle = '#efe6d6'; g.fillRect(0, 0, cw, ch);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  // The wall frames come after the cards on the tree: the tree is what the visitor is looking at. A photo this tab already has is drawn at once.
  const draw = (img, k) => { g.fillStyle = '#efe6d6'; g.fillRect(0, 0, cw, ch); g.globalAlpha = k; if (cover) drawCover(g, img, 0, 0, cw, ch); else g.drawImage(img, 0, 0, cw, ch); g.globalAlpha = 1; tex.needsUpdate = true; };
  const fadeIn = img => whenReadyP.then(() => setTimeout(() => fadeInSlot(done => {
    const t0 = performance.now();
    const step = () => { const k = Math.min(1, (performance.now() - t0) / FADE_MS); draw(img, reducedMotion ? 1 : k); if (k < 1 && !reducedMotion) requestAnimationFrame(step); else done(); };
    step();
  }), WALL_AFTER_MS));
  if (url) loadPhoto(url, false, (img, warm) => { if (warm) draw(img, 1); else fadeIn(img); });
  return tex;
}
function buildRoom(C){
  const { THREE, scene, R, rr, canvasTex, glowTex, woodTex, RBox } = C;
  const HX = 14, HZ = 14, HY = 8.6, tw = [];
  const std = o => new THREE.MeshStandardMaterial(o);
  const add = (p, m, x, y, z, cast) => { m.position.set(x, y, z); m.castShadow = !!cast; m.receiveShadow = true; p.add(m); return m; };
  const bx = (p, w, h, d, mat, x, y, z, cast) => add(p, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z, cast);
  const rb = (p, w, h, d, r, mat, x, y, z, cast) => add(p, new THREE.Mesh(new RBox(w, h, d, 4, r), mat), x, y, z, cast);

  // textures
  const paperTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5b1c24'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64){ g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, 0, 32, h); }
    g.fillStyle = 'rgba(224,180,110,.2)';
    for (let y = 0; y < h; y += 128) for (let x = 0; x < w; x += 128){
      for (const [ox, oy] of [[0, 0], [64, 64]]){
        const cx = x + ox + 32, cy = y + oy + 32;
        g.beginPath(); g.moveTo(cx, cy - 26); g.quadraticCurveTo(cx + 6, cy, cx + 22, cy); g.quadraticCurveTo(cx + 6, cy, cx, cy + 26); g.quadraticCurveTo(cx - 6, cy, cx - 22, cy); g.quadraticCurveTo(cx - 6, cy, cx, cy - 26); g.fill();
        g.beginPath(); g.arc(cx, cy, 3.2, 0, 7); g.fill();
      }
    }
    for (let i = 0; i < 9000; i++){ g.fillStyle = `rgba(255,230,200,${R() * .05})`; g.fillRect(R() * w, R() * h, 1.5, 1.5); }
  }, [11, 2.4]);
  const panelTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e6dcc8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(90,70,40,.35)'; g.lineWidth = 3; g.strokeRect(24, 22, w - 48, h - 44);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.strokeRect(27, 25, w - 54, h - 50);
    g.strokeStyle = 'rgba(90,70,40,.2)'; g.strokeRect(40, 38, w - 80, h - 76);
    for (let i = 0; i < 4000; i++){ g.fillStyle = `rgba(80,60,30,${R() * .04})`; g.fillRect(R() * w, R() * h, 2, 2); }
  }, [12.7, 1]);
  const brickTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3a2c25'; g.fillRect(0, 0, w, h);
    const bh = 32, bw = 64;
    for (let r = 0; r < h / bh; r++) for (let c = -1; c < w / bw + 1; c++){
      const x = c * bw + (r % 2 ? bw / 2 : 0), v = 80 + R() * 40;
      g.fillStyle = `rgb(${v + 70},${v * .55 + 22},${v * .42 + 14})`; g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
      for (let k = 0; k < 30; k++){ g.fillStyle = `rgba(0,0,0,${R() * .18})`; g.fillRect(x + R() * bw, r * bh + R() * bh, 2, 2); }
    }
  }, [2.4, 1.6]);
  const nightTex = canvasTex(256, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#060b1f'); gr.addColorStop(.6, '#162750'); gr.addColorStop(1, '#2b3d6e');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++){ g.fillStyle = `rgba(255,255,255,${.3 + R() * .6})`; g.fillRect(R() * w, R() * h * .6, 1.4, 1.4); }
    g.fillStyle = '#f3ecd2'; g.beginPath(); g.arc(190, 70, 20, 0, 7); g.fill(); g.fillStyle = '#162750'; g.beginPath(); g.arc(198, 64, 18, 0, 7); g.fill();
    g.fillStyle = '#dfe8f5'; g.beginPath(); g.moveTo(0, h * .78); g.quadraticCurveTo(80, h * .72, 150, h * .77); g.quadraticCurveTo(210, h * .8, w, h * .74); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = '#0b1a22';
    for (let i = 0; i < 9; i++){ const x = 12 + i * 28 + R() * 10, y = h * .76 + R() * 12, s = 24 + R() * 26; g.beginPath(); g.moveTo(x, y - s * 1.6); g.lineTo(x + s * .45, y); g.lineTo(x - s * .45, y); g.fill(); }
    g.fillStyle = '#2a2230'; g.fillRect(40, h * .7, 54, 30); g.beginPath(); g.moveTo(34, h * .7); g.lineTo(67, h * .7 - 22); g.lineTo(100, h * .7); g.fill();
    g.fillStyle = '#ffcf7a'; g.fillRect(50, h * .7 + 8, 9, 10); g.fillRect(74, h * .7 + 8, 9, 10);
    for (let i = 0; i < 70; i++){ g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(R() * w, R() * h, .8 + R() * 1.6, 0, 7); g.fill(); }
  }, null);
  const flameTex = canvasTex(64, 128, (g, w, h) => {
    const gr = g.createRadialGradient(32, 84, 2, 32, 84, 50); gr.addColorStop(0, 'rgba(255,250,200,1)'); gr.addColorStop(.3, 'rgba(255,190,70,.9)'); gr.addColorStop(.7, 'rgba(255,90,20,.35)'); gr.addColorStop(1, 'rgba(255,60,10,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(60, 50, 64, 90, 32, 124); g.bezierCurveTo(0, 90, 4, 50, 32, 4); g.fill();
  }, null, false);

  // shell
  const room = new THREE.Group(); scene.add(room);
  const floorM = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), std({ map: woodTex, roughness: 0.5, metalness: 0.02 }));
  woodTex.repeat.set(4.5, 4.5); floorM.rotation.x = -Math.PI / 2; floorM.receiveShadow = true; room.add(floorM);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), std({ color: 0x2c1d16, roughness: 1 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = HY; room.add(ceil);
  const beamM = std({ color: 0x3b2517, roughness: 0.7 });
  for (const z of [-9.5, -3.2, 3.2, 9.5]) bx(room, HX * 2, 0.42, 0.55, beamM, 0, HY - 0.21, z);
  const paperM = std({ map: paperTex, roughness: 0.92 }), panelM = std({ map: panelTex, roughness: 0.7 });
  const trimM = std({ color: 0xece3d0, roughness: 0.55 }), goldM = std({ color: 0xd8b160, metalness: 1, roughness: 0.28 });
  const woodM = std({ color: 0x4a2c1a, roughness: 0.5, metalness: 0.05 }), darkM = std({ color: 0x120b08, roughness: 1 });
  const walls = {};
  [['back', 0, -HZ, 0], ['front', 0, HZ, Math.PI], ['left', -HX, 0, Math.PI / 2], ['right', HX, 0, -Math.PI / 2]].forEach(([n, x, z, ry]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; room.add(g); walls[n] = g;
    const up = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HY - 2.7), paperM); up.position.set(0, 2.7 + (HY - 2.7) / 2, 0); up.receiveShadow = true; g.add(up);
    const lo = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, 2.7), panelM); lo.position.set(0, 1.35, 0.001); lo.receiveShadow = true; g.add(lo);
    bx(g, HX * 2, 0.12, 0.1, trimM, 0, 2.74, 0.05); bx(g, HX * 2, 0.36, 0.1, trimM, 0, 0.18, 0.05); bx(g, HX * 2, 0.3, 0.2, trimM, 0, HY - 0.15, 0.1);
  });
  [[-HX, -HZ], [HX, -HZ], [-HX, HZ], [HX, HZ]].forEach(([x, z]) => bx(room, 0.3, HY, 0.3, trimM, x + Math.sign(-x) * 0.15, HY / 2, z + Math.sign(-z) * 0.15));

  // ---- flames and swags helpers ----
  const flames = [];
  function flame(p, x, y, z, s){ const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.position.set(x, y, z); sp.scale.set(s * .5, s, 1); p.add(sp); flames.push({ sp, s, ph: R() * 6, y }); return sp; }
  function swag(p, x0, x1, y, sag, z, bulbs){
    const pts = []; for (let i = 0; i <= 24; i++){ const t = i / 24; pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y - Math.sin(t * Math.PI) * sag, z)); }
    const cu = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(cu, 60, 0.1, 8, false), std({ color: 0x1f4d2b, roughness: 0.9 })); tube.castShadow = false; p.add(tube);
    for (let i = 0; i < 40; i++){ const pt = cu.getPointAt(i / 39), a = R() * 6.28; const sph = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), std({ color: 0x1f4d2b, roughness: 1 })); sph.scale.set(1, .6, 1); sph.position.set(pt.x, pt.y + Math.sin(a) * .04, pt.z + Math.cos(a) * .05); p.add(sph); }
    for (let i = 0; i < bulbs; i++){ const pt = cu.getPointAt((i + .5) / bulbs); const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, .55), toneMapped: false })); m.position.copy(pt).add(new THREE.Vector3(0, -0.09, 0.08)); p.add(m);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb85a, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); gl.scale.setScalar(.34); gl.position.copy(m.position); p.add(gl); tw.push({ m: gl.material, ph: R() * 6, sp: rr(1, 2.2) }); }
    for (let i = 0; i < 7; i++){ const pt = cu.getPointAt((i + .5) / 7), b = new THREE.Mesh(new THREE.SphereGeometry(.1, 16, 12), std({ color: i % 2 ? 0xc8102e : 0xd8b160, metalness: .9, roughness: .2 })); b.position.copy(pt).add(new THREE.Vector3(0, -.14, .1)); p.add(b); }
  }
  function frameArt(p, i, w, h, x, y, z){
    const g = new THREE.Group(); g.position.set(x, y, z);
    bx(g, w + .3, h + .3, .08, goldM, 0, 0, .04, false);
    bx(g, w + .12, h + .12, .09, std({ color: 0xf3ead8, roughness: .8 }), 0, 0, .045, false);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: artSquare(THREE, i, w / h), roughness: .6 })); pic.position.z = .095; pic.receiveShadow = true; g.add(pic);
    if (WALL[i]?.show !== undefined) { pic.userData.show = WALL[i].show; showMeshes.push(pic); }   // a named product: a tap on the picture opens it
    p.add(g); return g;
  }
  function wreath(p, x, y, z, s){
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s);
    const t = new THREE.Mesh(new THREE.TorusGeometry(.5, .13, 14, 40), std({ color: 0x1f4d2b, roughness: 1 })); t.scale.z = .9; g.add(t);
    for (let i = 0; i < 40; i++){ const a = R() * 6.28; const n = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), std({ color: i % 5 ? 0x2b6a39 : 0xc8102e, roughness: .8 })); n.position.set(Math.cos(a) * .5, Math.sin(a) * .5, .1 + R() * .05); g.add(n); }
    const bm = std({ color: 0xa5101f, roughness: .5 });
    for (const sgn of [-1, 1]){ const l = new THREE.Mesh(new THREE.TorusGeometry(.12, .035, 8, 20), bm); l.scale.set(1, 1.4, .6); l.rotation.z = sgn * 1.0; l.position.set(sgn * .13, -.48, .18); g.add(l); }
    const k = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), bm); k.position.set(0, -.5, .2); g.add(k);
    p.add(g);
  }

  // ---- BACK wall: fireplace ----
  { const g = walls.back, FX = 4.6;
    bx(g, 5.6, HY, 0.5, std({ color: 0xd6c8ad, roughness: .95 }), FX, HY / 2, .25);
    bx(g, 4.7, 3.35, .8, std({ map: brickTex, roughness: .9 }), FX, 1.68, .4, true);
    add(g, new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.25), darkM), FX, 1.3, .805);
    for (const [dx, dz, r] of [[-.5, .18, .15], [.35, .24, .13], [0, .5, .14]]){ const lg = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .9, 1.6, 10), std({ color: 0x2a190e, roughness: 1, emissive: 0x401400, emissiveIntensity: .8 })); lg.rotation.z = Math.PI / 2; lg.position.set(FX + dx * .5, .3 + dz * .3, .95 + dz * .5); g.add(lg); }
    for (let i = 0; i < 6; i++) flame(g, FX + (i - 2.5) * .34, .95 + (i % 2) * .06, 1.0 + (i % 3) * .03, 1.0 + R() * .55);
    const fire = new THREE.PointLight(0xff7a2c, 16, 12, 2); fire.position.set(FX, 1.0, 1.6); g.add(fire); tw.fire = fire;
    bx(g, 6.0, .12, 1.5, std({ color: 0x6b6258, roughness: .6 }), FX, .06, .75, false);
    bx(g, 6.4, .24, 1.1, woodM, FX, 3.55, .55, true); bx(g, 6.0, .14, .9, woodM, FX, 3.38, .52);
    frameArt(g, 4, 2.0, 2.0, FX, 5.7, .52).scale.setScalar(1);
    frameArt(g, 9, 1.0, 1.0, -9.4, 4.6, 0);
    swag(g, FX - 3.0, FX + 3.0, 3.6, .55, 1.12, 9);
    [[FX - 2.3], [FX - .6], [FX + 1.5]].forEach(([sx], k) => {
      const st = new THREE.Group(); st.position.set(sx, 3.35, 1.1);
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(.4, 0); sh.lineTo(.4, -.8); sh.quadraticCurveTo(.5, -1.1, .85, -1.15); sh.quadraticCurveTo(1.0, -1.35, .75, -1.4); sh.lineTo(.1, -1.3); sh.quadraticCurveTo(-.05, -1.1, 0, -.8); sh.closePath();
      const sg = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .1, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2 }), std({ color: [0xb5101f, 0x1f5a3c, 0xa5101f][k], roughness: .85 })); sg.position.x = -.2; sg.castShadow = true; st.add(sg);
      const cuf = new THREE.Mesh(new THREE.BoxGeometry(.5, .22, .15), std({ color: 0xf6f0e2, roughness: 1 })); cuf.position.set(.05, -.04, .06); st.add(cuf);
      g.add(st);
    });
    for (const cx of [FX + 2.6, FX + 2.95, FX - 2.7]){ const ch = [.55, .7, .6][Math.abs(Math.round(cx)) % 3]; const c = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, ch, 12), std({ color: 0xf3ead0, roughness: .6, emissive: 0x442200, emissiveIntensity: .25 })); c.position.set(cx, 3.67 + ch / 2, .6); g.add(c); flame(g, cx, 3.67 + ch + .16, .6, .3); }
    frameArt(g, 1, .9, 1.2, -5.6, 5.0, 0); frameArt(g, 2, .9, 1.2, -7.4, 5.0, 0); frameArt(g, 7, .9, 1.2, -6.5, 3.5, 0);   // left of the tree, which hides the wall just behind it
    swag(g, -7.5, -1.5, 8.0, .5, .12, 8);
  }
  // ---- LEFT wall: window, curtains, sofa ----
  { const g = walls.left, WX = 1.0, WY = 5.3;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 4.7), new THREE.MeshBasicMaterial({ map: nightTex, toneMapped: false, fog: false })); pane.position.set(WX, WY, .02); g.add(pane);
    for (const [w, h, x, y] of [[3.7, .22, 0, 2.36], [3.7, .22, 0, -2.36], [.22, 5.0, 1.74, 0], [.22, 5.0, -1.74, 0], [.07, 4.7, 0, 0], [3.3, .07, 0, .8], [3.3, .07, 0, -.8]]) bx(g, w, h, .2, trimM, WX + x, WY + y, .1);
    bx(g, 4.2, .14, .5, trimM, WX, WY - 2.5, .22); tw.winL = new THREE.PointLight(0x8fa7ff, 5, 9, 2); tw.winL.position.set(WX, WY, 1.2); g.add(tw.winL);
    const curt = col => { const cg = new THREE.PlaneGeometry(1.5, 6.3, 28, 1); const p = cg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 13) * .13 + .22); cg.computeVertexNormals(); return new THREE.Mesh(cg, std({ color: col, roughness: .88, side: THREE.DoubleSide })); };
    add(g, curt(0x7a1526), WX - 2.55, 4.85, .15, true); add(g, curt(0x7a1526), WX + 2.55, 4.85, .15, true);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, 6.8, 10), goldM); rod.rotation.z = Math.PI / 2; rod.position.set(WX, 8.05, .3); g.add(rod);
    for (const s of [-1, 1]){ const f = new THREE.Mesh(new THREE.SphereGeometry(.1, 12, 10), goldM); f.position.set(WX + s * 3.4, 8.05, .3); g.add(f); }
    swag(g, WX - 3.4, WX + 3.4, 8.2, .45, .45, 10);
    frameArt(g, 0, 1.2, 1.6, -7, 5.0, 0); frameArt(g, 3, 1.2, 1.6, 9.2, 5.0, 0);
  }
  // ---- RIGHT wall: bookshelf, lamp ----
  { const g = walls.right, sw = 5.4, sh = 6.2;
    const bm = std({ color: 0x3d2416, roughness: .6 });
    bx(g, .2, sh, .62, bm, -sw / 2, sh / 2 + .3, .31, true); bx(g, .2, sh, .62, bm, sw / 2, sh / 2 + .3, .31, true); bx(g, sw, .05, .02, darkM, 0, sh / 2 + .3, .02);
    bx(g, sw, sh, .05, std({ color: 0x24150c, roughness: 1 }), 0, sh / 2 + .3, .03);
    const shelves = [.4, 1.7, 3.0, 4.3, 5.6, 6.5]; shelves.forEach(y => bx(g, sw, .16, .62, bm, 0, y, .31));
    const cols = [0x7a1526, 0x1f4d2b, 0x23406e, 0xb8862b, 0xe7dcc4, 0x5b2a40, 0x2f5f56, 0x8a5a2c];
    const books = []; for (let s = 0; s < 5; s++){ let x = -sw / 2 + .2; while (x < sw / 2 - .35){ const w = .12 + R() * .14, h = .75 + R() * .4; if (R() < .12){ x += .3 + R() * .3; continue; } books.push({ x: x + w / 2, y: shelves[s] + .08 + h / 2, w, h, c: cols[Math.floor(R() * cols.length)] }); x += w + .01; } }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std({ color: 0xffffff, roughness: .75 }), books.length); const o = new THREE.Object3D(), c = new THREE.Color();
    books.forEach((b, i) => { o.position.set(b.x, b.y, .3); o.scale.set(b.w, b.h, .38); o.updateMatrix(); im.setMatrixAt(i, o.matrix); c.setHex(b.c).offsetHSL(0, 0, (R() - .5) * .06); im.setColorAt(i, c); }); im.receiveShadow = true; g.add(im);
    for (const [x, s] of [[-1.5, 4.3], [1.3, 3.0]]){ const b = new THREE.Mesh(new THREE.SphereGeometry(.14, 20, 14), goldM); b.position.set(x, s + .24, .3); g.add(b); }
    const lx = 5.2; bx(g, .9, .06, .9, woodM, lx, 1.95, .9, true); bx(g, .08, 1.9, .08, woodM, lx, .95, .9); bx(g, .7, .05, .7, woodM, lx, .02, .9);
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(.13, .17, .4, 14), std({ color: 0xd8b160, metalness: .9, roughness: .3 })), lx, 2.2, .9);
    const sd = new THREE.Mesh(new THREE.CylinderGeometry(.28, .42, .5, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xf5e2bc, emissive: 0xffc070, emissiveIntensity: 1.3, side: THREE.DoubleSide, roughness: 1 })); sd.position.set(lx, 2.65, .9); g.add(sd);
    const lamp = new THREE.PointLight(0xffc478, 9, 10, 2); lamp.position.set(lx, 2.7, 1.1); g.add(lamp);
    frameArt(g, 6, 1.0, 1.0, -7.5, 4.6, 0); frameArt(g, 8, 1.0, 1.0, 8.2, 4.6, 0);
  }
  // ---- FRONT wall: door, wreath, pictures ----
  { const g = walls.front;
    bx(g, 3.2, 6.9, .22, trimM, -3.5, 3.45, .11); bx(g, 2.8, 6.5, .12, std({ color: 0x1f3a2c, roughness: .6 }), -3.5, 3.25, .2);
    for (const [y, h] of [[1.6, 1.8], [4.6, 2.0]]){ bx(g, 2.0, h, .05, std({ color: 0x17302a, roughness: .6 }), -3.5, y, .27); }
    const kn = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 10), goldM); kn.position.set(-2.4, 3.2, .3); g.add(kn);
    wreath(g, -3.5, 5.0, .34, 1.15);
    frameArt(g, 5, 1.3, 1.3, 2.0, 5.0, 0); frameArt(g, 10, 1.0, 1.4, 4.2, 5.0, 0); frameArt(g, 8, 1.3, 1.3, 6.5, 5.0, 0);
    swag(g, -9, -6, 7.9, .4, .15, 5);
  }
  // furniture
  function sofa(x, z, ry){
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; room.add(g);
    const fab = std({ color: 0xdccfb4, roughness: 1 });
    rb(g, 3.8, .45, 1.75, .12, fab, 0, .55, 0, true); rb(g, 3.8, 1.35, .45, .15, fab, 0, 1.15, -.75, true);
    rb(g, .5, .95, 1.75, .15, fab, -1.9, .78, 0, true); rb(g, .5, .95, 1.75, .15, fab, 1.9, .78, 0, true);
    for (const lx of [-1.4, 1.4]) bx(g, .08, .32, .08, woodM, lx, .16, .7);
    rb(g, .55, .55, .22, .08, std({ color: 0x9b1b2a, roughness: 1 }), -1.2, 1.0, -.2, true).rotation.set(-.2, .3, .1);
    rb(g, .5, .5, .2, .08, std({ color: 0x2f6b4a, roughness: 1 }), 1.1, 1.0, -.25, true).rotation.set(-.2, -.4, -.1);
    const throwM = new THREE.Mesh(new THREE.BoxGeometry(1.4, .06, .9), std({ color: 0x8a1a2b, roughness: 1 })); throwM.position.set(.2, .82, .25); throwM.rotation.y = .15; g.add(throwM);
  }
  function chair(x, z, ry){
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; room.add(g);
    const fab = std({ color: 0x2f4a3a, roughness: 1 });
    rb(g, 1.5, .45, 1.4, .12, fab, 0, .5, 0, true); rb(g, 1.5, 1.4, .4, .15, fab, 0, 1.1, -.62, true);
    rb(g, .4, .9, 1.4, .13, fab, -.8, .78, 0, true); rb(g, .4, .9, 1.4, .13, fab, .8, .78, 0, true);
    for (const [lx, lz] of [[-.6, .5], [.6, .5], [-.6, -.5], [.6, -.5]]) bx(g, .07, .3, .07, woodM, lx, .15, lz);
    rb(g, .5, .5, .2, .08, std({ color: 0xb3182b, roughness: 1 }), .1, .95, -.3, true).rotation.set(-.25, .2, .1);
  }
  // A console table against the back wall with the shop's cake: a vanilla cake with pineapple on the left and, like it, the cake of the photo (white with pink rosettes on a gold board) on the right.
  // Only when there is a cake to show; a tap on either cake opens it.
  function cakeTable(x, z){
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(1.3); room.add(g);
    rb(g, 2.9, .12, 1.0, .05, woodM, 0, 1.1, 0, true);
    for (const [lx, lz] of [[-1.3, -.4], [1.3, -.4], [-1.3, .4], [1.3, .4]]) bx(g, .1, 1.05, .1, woodM, lx, .55, lz, true);
    bx(g, 2.7, .015, .85, std({ color: 0x8a1a2b, roughness: 1 }), 0, 1.168, 0);
    const cake = [];
    const part = (geo, mat, px, py, pz) => { const o = new THREE.Mesh(geo, mat); o.position.set(px, py, pz); o.castShadow = true; g.add(o); cake.push(o); return o; };
    const cyl = (r, h, mat, cx, y) => part(new THREE.CylinderGeometry(r, r, h, 40), mat, cx, y, 0);
    const plate = std({ color: 0xf1e8d6, roughness: .35 });
    const stand = cx => {
      part(new THREE.CylinderGeometry(.3, .32, .03, 32), plate, cx, 1.19, 0);
      part(new THREE.CylinderGeometry(.04, .05, .2, 12), plate, cx, 1.3, 0);
      part(new THREE.CylinderGeometry(.5, .5, .03, 40), plate, cx, 1.42, 0);
    };
    // left: vanilla sponge, a cream layer, white frosting and pineapple pieces with a cherry
    stand(-.7);
    cyl(.38, .34, std({ color: 0xf4e3b8, roughness: .9 }), -.7, 1.605);
    cyl(.385, .035, std({ color: 0xe3c27a, roughness: .9 }), -.7, 1.6);
    cyl(.39, .05, std({ color: 0xfff8e6, roughness: .7 }), -.7, 1.79);
    const pine = std({ color: 0xf2c230, roughness: .6 });
    for (let i = 0; i < 9; i++){ const a = i / 9 * Math.PI * 2; part(new THREE.BoxGeometry(.09, .06, .09), pine, -.7 + Math.cos(a) * .28, 1.84, Math.sin(a) * .28).rotation.y = a; }
    part(new THREE.SphereGeometry(.05, 12, 10), std({ color: 0xb3182b, roughness: .4 }), -.7, 1.86, 0);
    // right: white buttercream on a gold board, pink rosettes with green leaves round the top edge and a dotted pink border at the foot
    stand(.7);
    cyl(.47, .02, std({ color: 0xd9b25a, metalness: .6, roughness: .35 }), .7, 1.445);
    cyl(.38, .34, std({ color: 0xfff6ea, roughness: .8 }), .7, 1.625);
    cyl(.385, .03, std({ color: 0xfffaf2, roughness: .7 }), .7, 1.8);
    const pink = std({ color: 0xe8809a, roughness: .6 }), leaf = std({ color: 0x5e9a4a, roughness: .8 });
    for (let i = 0; i < 10; i++){
      const a = i / 10 * Math.PI * 2, rx = .7 + Math.cos(a) * .3, rz = Math.sin(a) * .3;
      part(new THREE.SphereGeometry(.05, 10, 8), pink, rx, 1.83, rz).scale.y = .8;
      const lf = part(new THREE.SphereGeometry(.035, 8, 6), leaf, .7 + Math.cos(a + .16) * .3, 1.82, Math.sin(a + .16) * .3); lf.scale.set(1.4, .4, .8); lf.rotation.y = -a;
    }
    for (let i = 0; i < 3; i++) part(new THREE.SphereGeometry(.045, 10, 8), pink, .7 + Math.cos(i * 2.1) * .06, 1.83, Math.sin(i * 2.1) * .06).scale.y = .8;
    for (let i = 0; i < 24; i++){ const a = i / 24 * Math.PI * 2; part(new THREE.SphereGeometry(.028, 8, 6), pink, .7 + Math.cos(a) * .385, 1.47, Math.sin(a) * .385); }
    for (let i = 0; i < 8; i++){ const a = i / 8 * Math.PI * 2 + .2; part(new THREE.SphereGeometry(.035, 8, 6), pink, .7 + Math.cos(a) * .385, 1.68, Math.sin(a) * .385).scale.y = .8; }
    cake.forEach(o => { o.userData.show = SHOW_TABLE_AT; showMeshes.push(o); });
  }
  if (SHOW_TABLE) cakeTable(-7.6, -13.3);
  sofa(-11.9, 1.5, Math.PI / 2); chair(10.2, -9.2, -0.5);
  return { update(t){
    tw.forEach(o => { o.m.opacity = .4 + .3 * Math.sin(t * o.sp + o.ph); });
    flames.forEach(f => { const k = .85 + .25 * Math.sin(t * 9 + f.ph) * Math.sin(t * 5.3 + f.ph * 2); f.sp.scale.set(f.s * .5 * (2 - k), f.s * k, 1); f.sp.position.y = f.y + (k - 1) * .1; });
    if (tw.fire) tw.fire.intensity = 15 + 4 * Math.sin(t * 8) * Math.sin(t * 3.1);
  } };
}

export function createChristmasRoom(canvas: HTMLCanvasElement, root: HTMLElement, opts: RoomOptions): RoomApi | null {
  setCacheVersion(opts.cacheVersion ?? '');
  showMeshes = [];
  setArt(opts.paintings, opts.wall, opts.showcase);
  let markReady: () => void = () => {};
  slotAt = 0; whenReadyP = new Promise<void>(res => { markReady = res; });

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
FONT = getComputedStyle(document.body).getPropertyValue('--font-sans').trim() || 'system-ui, sans-serif'; // the site's one font (DM Sans), by its token
const W0 = root.clientWidth || 480, H0 = root.clientHeight || 528;
const small = W0 < 420;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) { canvas.style.display = 'none'; return null; }
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.setSize(W0, H0, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x15100e);
scene.fog = new THREE.FogExp2(0x17100d, 0.012);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.32;

const camera = new THREE.PerspectiveCamera(38, W0 / H0, 0.1, 80);
const aspect0 = W0 / H0;
const dist0 = Math.min(13.1, Math.max(12.6, 9.6 / aspect0));
camera.position.set(dist0 * 0.17, 3.3, dist0 * 0.98);
// A hero sits on the page's scroll path: the wheel only zooms the room with Ctrl or Cmd held (a trackpad pinch sends that too).
canvas.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation(); }, { capture: true });
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.2, 0);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.minDistance = 4.5; controls.maxDistance = 13.2;
controls.maxPolarAngle = Math.PI / 2 - 0.03; controls.minPolarAngle = 0.6;
controls.enablePan = false;
controls.autoRotate = !reduce && opts.spin !== false; controls.autoRotateSpeed = 0.55;
canvas.style.touchAction = 'pan-y'; // a vertical swipe scrolls the page; a sideways drag turns the room
controls.update();

// ---------- seeded random ----------
function rng(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(1225);
const rr = (a, b) => a + (b - a) * R();

// ---------- canvas textures ----------
function canvasTex(w, h, draw, repeat, srgb = true){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const woodTex = canvasTex(1024, 1024, (g, w, h) => {
  const n = 8, ph = h / n;
  for (let i = 0; i < n; i++){
    const base = 70 + R() * 26;
    g.fillStyle = `rgb(${base + 38},${base + 12},${base - 18})`; g.fillRect(0, i * ph, w, ph);
    for (let k = 0; k < 90; k++){
      const y = i * ph + R() * ph, a = 0.05 + R() * 0.12;
      g.strokeStyle = `rgba(${R() < .5 ? '40,20,8' : '150,100,60'},${a})`; g.lineWidth = 0.6 + R() * 1.6;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * .01 + k) * 2.4 + (R() - .5) * 1.2);
      g.stroke();
    }
    g.fillStyle = 'rgba(20,8,2,.7)'; g.fillRect(0, i * ph, w, 2.2);
    const seam = R() * w; g.fillRect(seam, i * ph, 2, ph);
  }
}, [3, 3]);
const rugTex = canvasTex(1024, 1024, (g, w, h) => {
  const cx = w / 2, cy = h / 2;
  const ring = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); };
  ring(512, '#e8dcc2'); ring(492, '#6d1220'); ring(430, '#e8dcc2'); ring(418, '#8a1a2b');
  for (let i = 0; i < 26000; i++){
    const a = R() * 6.283, r = Math.sqrt(R()) * 505, v = R();
    g.fillStyle = `rgba(${v < .5 ? '0,0,0' : '255,230,210'},${.03 + R() * .05})`;
    g.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, 2);
  }
  g.strokeStyle = '#e8dcc2'; g.lineWidth = 3;
  for (let i = 0; i < 24; i++){
    const a = i / 24 * 6.283; g.beginPath(); g.arc(cx + Math.cos(a) * 455, cy + Math.sin(a) * 455, 14, 0, 7); g.stroke();
  }
  g.fillStyle = '#3f6b4c'; g.beginPath(); g.arc(cx, cy, 310, 0, 7); g.fill();
  g.fillStyle = '#7a1424'; g.beginPath(); g.arc(cx, cy, 290, 0, 7); g.fill();
});
const wallTex = canvasTex(512, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a1c18'); gr.addColorStop(1, '#3a2620');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 64){ g.fillStyle = 'rgba(255,220,180,.035)'; g.fillRect(x, 0, 30, h); }
  for (let i = 0; i < 9000; i++){ g.fillStyle = `rgba(255,235,210,${R() * .05})`; g.fillRect(R() * w, R() * h, 2, 2); }
}, [6, 1]);
function paperTex(base, pat, accent){
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.fillStyle = accent; g.strokeStyle = accent; g.lineWidth = 8;
    if (pat === 'stripe'){ for (let x = -h; x < w; x += 44){ g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.stroke(); } }
    if (pat === 'dots'){ for (let y = 20; y < h; y += 44) for (let x = (y / 44 % 2 ? 0 : 22) + 20; x < w; x += 44){ g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } }
    if (pat === 'star'){ for (let y = 30; y < h; y += 64) for (let x = (y / 64 % 2 ? 0 : 32) + 30; x < w; x += 64){ g.save(); g.translate(x, y); g.beginPath(); for (let k = 0; k < 10; k++){ const r = k % 2 ? 6 : 14, a = k / 10 * 6.283 - 1.57; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.restore(); } }
    for (let i = 0; i < 1800; i++){ g.fillStyle = `rgba(255,255,255,${R() * .06})`; g.fillRect(R() * w, R() * h, 2, 1); }
  }, [1, 1]);
}
function dotTex(){ return canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }, null, false); }
const glowTex = dotTex();
const flakeTex = canvasTex(64, 64, g => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }, null, false);

// ---------- room ----------
const roomBuild = buildRoom({ THREE, scene, R, rr, canvasTex, glowTex, woodTex, RBox: RoundedBoxGeometry });
const rug = new THREE.Mesh(new THREE.CircleGeometry(3.6, 96), new THREE.MeshStandardMaterial({ map: rugTex, color: 0xb9ab98, roughness: 1 }));
rug.rotation.x = -Math.PI / 2; rug.position.y = 0.008; rug.receiveShadow = true; scene.add(rug);

// ---------- room lights ----------
scene.add(new THREE.HemisphereLight(0xffe2c0, 0x3a2418, 0.9));
const key = new THREE.SpotLight(0xffe7cc, 300, 40, 0.5, 0.7, 1.4);
key.position.set(-7, 7.8, 8); key.target.position.set(0, 2.4, 0);
key.castShadow = true; key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 4;
key.shadow.camera.near = 4; key.shadow.camera.far = 30;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0x8fa7ff, 0.5); rim.position.set(6, 5, -6); scene.add(rim);

// ---------- tree ----------
const tree = new THREE.Group(); scene.add(tree);
const TREE_TOP = 5.0;
function envR(y){ const t = THREE.MathUtils.clamp((y - 0.75) / (TREE_TOP - 0.75), 0, 1); return 1.75 * Math.pow(1 - t, 0.92) + 0.06; }

// trunk + stand
const barkTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#4a3020'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++){ g.strokeStyle = `rgba(${R() < .5 ? '20,10,4' : '120,84,54'},${.15 + R() * .3})`; g.lineWidth = 1 + R() * 3; const x = R() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (R() - .5) * 14, h); g.stroke(); }
}, [2, 3]);
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 4.75, 14), new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95 }));
trunk.position.y = 2.65; trunk.castShadow = true; tree.add(trunk);
const standMat = new THREE.MeshPhysicalMaterial({ color: 0xa5101f, roughness: 0.32, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.46, 0.46, 48, 1, true), standMat); bucket.material.side = THREE.DoubleSide;
bucket.position.y = 0.26; bucket.castShadow = bucket.receiveShadow = true; tree.add(bucket);
const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 12, 48), standMat); rimT.rotation.x = Math.PI / 2; rimT.position.y = 0.49; tree.add(rimT);
const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.46, 40), standMat); bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.04; tree.add(bottom);
const soil = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40), new THREE.MeshStandardMaterial({ color: 0x241812, roughness: 1 })); soil.rotation.x = -Math.PI / 2; soil.position.y = 0.43; tree.add(soil);
for (let i = 0; i < 3; i++){
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 10), standMat);
  const a = i / 3 * 6.283 + .5; leg.position.set(Math.cos(a) * .42, .07, Math.sin(a) * .42); leg.castShadow = true; tree.add(leg);
}
// dark core so there are no see-through gaps
const core = new THREE.Mesh(new THREE.ConeGeometry(1.12, 4.35, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x0f2a18, roughness: 1, side: THREE.DoubleSide }));
core.position.y = 0.72 + 4.35 / 2; core.castShadow = true; tree.add(core);

// needles
const needles = [];        // {p, d, len, col}
const tips = [];           // {p, s, y} branch tips for baubles
const tmpV = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const TIERS = 17;
for (let i = 0; i < TIERS; i++){
  const t = i / (TIERS - 1), y0 = 0.82 + t * (TREE_TOP - 0.82 - 0.35), Rt = envR(y0 + 0.2);
  const nb = Math.round(8 + 10 * Rt / 1.75), off = R() * 6.283;
  const droop = 0.62 - 0.32 * t;
  for (let b = 0; b < nb; b++){
    const th = off + b / nb * 6.283 + (R() - .5) * 0.35;
    const L = Rt * rr(0.88, 1.12);
    const ch = Math.cos(th), sh = Math.sin(th);
    const P = s => new THREE.Vector3(ch * L * s, y0 + L * (0.26 * s - droop * s * s) + 0.0, sh * L * s);
    const nN = Math.round(70 + 120 * (Rt / 1.75) + 30 * R());
    const V = new THREE.Vector3(-sh, 0, ch);
    for (let k = 0; k < nN; k++){
      const s = 0.1 + 0.9 * Math.pow(R(), 0.75);
      const p = P(s), T = P(Math.min(1, s + 0.02)).sub(p).normalize();
      const U = new THREE.Vector3().crossVectors(T, V).normalize();
      const phi = R() * 6.283, al = rr(0.75, 1.15);
      const d = T.clone().multiplyScalar(Math.cos(al)).addScaledVector(U, Math.sin(al) * Math.cos(phi)).addScaledVector(V, Math.sin(al) * Math.sin(phi));
      d.y += 0.22; d.normalize();
      const len = rr(0.2, 0.36) * (1 - 0.35 * s) * (0.75 + 0.35 * Rt / 1.75 + 0.1);
      const sh2 = R();
      needles.push({ p, d, len, g: 0.7 + 0.5 * s + sh2 * 0.25 });
    }
    for (let k = 0; k < 9; k++){            // tip tuft
      const p = P(1), T = P(1).sub(P(0.97)).normalize();
      const d = T.clone().add(new THREE.Vector3(rr(-.45, .45), rr(-.2, .5), rr(-.45, .45))).normalize();
      needles.push({ p, d, len: rr(0.22, 0.34), g: 1.2 + R() * .2 });
    }
    if (t > .12 && R() < 0.55) tips.push({ p: P(rr(0.82, 0.97)), y: y0, t, th });
  }
}
for (let k = 0; k < 160; k++){              // crown
  const a = R() * 6.283, h = TREE_TOP - 0.55 + R() * 0.55;
  const w = (TREE_TOP - h) * 0.22 + 0.02;
  needles.push({ p: new THREE.Vector3(Math.cos(a) * w * .6, h, Math.sin(a) * w * .6), d: new THREE.Vector3(Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45).normalize(), len: rr(.2, .34), g: 1 + R() * .3 });
}
{
  const geo = new THREE.ConeGeometry(0.0125, 1, 3, 1); geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, envMapIntensity: 0.6 });
  const mesh = new THREE.InstancedMesh(geo, mat, needles.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  needles.forEach((n, i) => {
    o.position.copy(n.p); o.quaternion.setFromUnitVectors(up, n.d); o.scale.set(1, n.len, 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
    c.setRGB(0.03, 0.14, 0.05).lerp(new THREE.Color(0.08, 0.3, 0.1), Math.min(1, (n.g - .6) * .8)); c.offsetHSL((R() - .5) * 0.02, 0, (R() - .5) * 0.04);
    mesh.setColorAt(i, c);
  });
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; tree.add(mesh);
}

// star
const starShape = new THREE.Shape();
for (let i = 0; i < 10; i++){ const r = i % 2 ? 0.115 : 0.29, a = i / 10 * 6.283 + Math.PI / 2; (i ? starShape.lineTo : starShape.moveTo).call(starShape, Math.cos(a) * r, Math.sin(a) * r); }
starShape.closePath();
const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3 }); starGeo.center();
const starMat = new THREE.MeshStandardMaterial({ color: 0xf2c25a, metalness: 0.95, roughness: 0.22, emissive: 0xffa21a, emissiveIntensity: 0.3 });
const star = new THREE.Mesh(starGeo, starMat); star.position.y = TREE_TOP + 0.22; star.castShadow = true; tree.add(star);
const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffc96a, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
starGlow.scale.setScalar(0.95); starGlow.position.copy(star.position); tree.add(starGlow);
const starLight = new THREE.PointLight(0xffc46a, 2.2, 3.5, 2); starLight.position.set(0, TREE_TOP - 0.1, 0.2); tree.add(starLight);

// ---------- fairy lights ----------
const LM = {
  warm: ['#ffb54a', '#ffc766', '#ff9f3a', '#ffd488'],
  multi: ['#ff3b3b', '#38d070', '#4aa3ff', '#ffd23b', '#ff6bd6'],
  cool: ['#dfeaff', '#c4dcff', '#eaf2ff']
};
const bulbs = [];
{
  const turns = 7.5, steps = 900, ptsW = [];
  for (let s = 0; s <= steps; s++){
    const f = s / steps, y = 0.95 + f * (TREE_TOP - 0.7 - 0.95), r = envR(y) * 0.82 + 0.06, a = f * turns * 6.283;
    ptsW.push(new THREE.Vector3(Math.cos(a) * r, y - 0.07 * Math.sin(f * 6.283 * turns * 4), Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(ptsW);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 900, 0.008, 5, false), new THREE.MeshStandardMaterial({ color: 0x0b1a10, roughness: .8 }));
  wire.castShadow = false; tree.add(wire);
  const len = curve.getLength(), n = Math.floor(len / 0.3);
  for (let i = 0; i < n; i++){ const u = (i + 0.5) / n; bulbs.push({ p: curve.getPointAt(u), ph: R() * 6.283, sp: rr(1.1, 2.4), ci: Math.floor(R() * 5) }); }
}
const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), bulbs.length);
bulbs.forEach((b, i) => { const o = new THREE.Object3D(); o.position.copy(b.p); o.updateMatrix(); bulbMesh.setMatrixAt(i, o.matrix); bulbMesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
bulbMesh.frustumCulled = false; tree.add(bulbMesh);
const glowPos = new Float32Array(bulbs.length * 3), glowCol = new Float32Array(bulbs.length * 3);
bulbs.forEach((b, i) => glowPos.set([b.p.x, b.p.y, b.p.z], i * 3));
const glowGeo = new THREE.BufferGeometry(); glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3)); glowGeo.setAttribute('color', new THREE.BufferAttribute(glowCol, 3));
const glowPts = new THREE.Points(glowGeo, new THREE.PointsMaterial({ size: 0.2, map: glowTex, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
glowPts.frustumCulled = false; tree.add(glowPts);
const treeLights = [];
for (let i = 0; i < 7; i++){
  const y = 1.4 + i * 0.58, a = i * 2.4, l = new THREE.PointLight(0xffb060, 3.2, 3.6, 2);
  l.position.set(Math.cos(a) * envR(y) * 0.55, y, Math.sin(a) * envR(y) * 0.55); tree.add(l); treeLights.push(l);
}
let lightMode = 'warm';
const palC = {}; for (const k in LM) palC[k] = LM[k].map(h => new THREE.Color(h));
const tmpC = new THREE.Color();
function updateLights(t){
  const pal = palC[lightMode];
  for (let i = 0; i < bulbs.length; i++){
    const b = bulbs[i], tw = reduce ? 0.85 : 0.62 + 0.38 * Math.sin(t * b.sp + b.ph) * (0.6 + 0.4 * Math.sin(t * 0.37 + b.ph * 3));
    const c = pal[(lightMode === 'multi' ? b.ci : i) % pal.length];
    tmpC.copy(c).multiplyScalar(0.8 + 1.1 * tw); bulbMesh.setColorAt(i, tmpC);
    tmpC.copy(c).multiplyScalar(0.25 + 0.75 * tw); glowCol[i * 3] = tmpC.r; glowCol[i * 3 + 1] = tmpC.g; glowCol[i * 3 + 2] = tmpC.b;
  }
  bulbMesh.instanceColor.needsUpdate = true; glowGeo.attributes.color.needsUpdate = true;
}
function setLightMode(m){
  lightMode = m;
  const base = { warm: 0xffa851, multi: 0xffe0c0, cool: 0xcfe0ff }[m];
  treeLights.forEach((l, i) => l.color.set(m === 'multi' ? LM.multi[i % 5] : base));
}

// ---------- baubles ----------
const PAL = {
  red: ['#c8102e', '#e23a4d', '#8f0d22'], gold: ['#d9a441', '#f3cb6e', '#b8862b'], silver: ['#cfd6dc', '#eef2f5', '#98a4ad'],
  blue: ['#1f4e9c', '#3d7bd6', '#16356d'], mixed: ['#c8102e', '#d9a441', '#cfd6dc', '#2f64b8', '#2e7d4f', '#f3cb6e']
};
const baubles = [];
const capMat = new THREE.MeshStandardMaterial({ color: 0xd8b160, metalness: 1, roughness: 0.25 });
const strMat = new THREE.MeshStandardMaterial({ color: 0xd8b160, metalness: 1, roughness: 0.3 });
const picks = tips.filter((_, i) => i % 3 !== 1).sort(() => R() - 0.5).slice(0, small ? 28 : 42);
picks.forEach((tp, i) => {
  const r = rr(0.14, 0.22) * (1.1 - tp.t * 0.35), kind = i % 4 === 0 ? 'glass' : i % 4 === 2 ? 'matte' : 'metal';
  const mat = kind === 'glass'
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transmission: 0.95, thickness: 0.5, ior: 1.5, attenuationDistance: 0.35, envMapIntensity: 2.2, clearcoat: 1, specularIntensity: 1 })
    : kind === 'matte'
      ? new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.25, envMapIntensity: 1 })
      : new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 1, envMapIntensity: 2.6 });
  const grp = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), mat); ball.castShadow = true; ball.position.y = -r;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.26, r * 0.28, 12), capMat); cap.position.y = r * 0.12 - r * 0.02 + 0.0;
  cap.position.y = 0.0 + r * 0.12;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.14, r * 0.03, 6, 14), capMat); ring.position.y = r * 0.36;
  const hang = 0.07 + R() * 0.08, str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, hang, 5), strMat); str.position.y = r * 0.36 + hang / 2;
  grp.add(ball, cap, ring, str);
  grp.position.copy(tp.p); grp.position.y -= hang + r * 0.3 + 0.03;
  grp.position.x *= 1.0; tree.add(grp);
  baubles.push({ grp, mat, kind, idx: i, ph: R() * 6.283 });
});
let baubleSet = 'red';
function setBaubles(k){
  baubleSet = k; const pal = PAL[k];
  baubles.forEach(b => {
    const c = new THREE.Color(pal[b.idx % pal.length]);
    b.mat.color.copy(c);
    if (b.kind === 'glass'){ b.mat.attenuationColor.copy(c); b.mat.color.lerp(new THREE.Color(1, 1, 1), 0.45); }
  });
}

const giftMeshes = [];   // every part of every gift box, filled below, so a tap on one can be told from a tap on the room
const paint = addPaintings(THREE, tree, envR, canvas, camera, root.querySelector('[data-t3cap]'), opts.onOpen, k => { controls.autoRotate = k < 0 && !reduce && opts.spin !== false; opts.onHover && opts.onHover(k); }, opts.onGift, giftMeshes, opts.onShow); // the room holds still while a card is hovered, so its pill stays under the pointer
// ---------- presents ----------
const presents = new THREE.Group(); scene.add(presents);
const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xd9ae55, metalness: 0.7, roughness: 0.3 });
const gifts = [
  { x: -1.5, z: 1.7, w: 1.0, h: 0.7, d: .9, ry: .3, base: '#8a1a2b', pat: 'star', acc: '#e8c98a', rib: 0xd9ae55 },
  { x: -.4, z: 2.2, w: .6, h: .5, d: .6, ry: -.3, base: '#1f5a3c', pat: 'dots', acc: '#f1e6c9', rib: 0xb8242f },
  { x: 1.3, z: 1.9, w: .95, h: .6, d: .95, ry: .5, base: '#efe6d3', pat: 'stripe', acc: '#c8283b', rib: 0xb8242f },
  { x: 2.3, z: .7, w: .7, h: .9, d: .7, ry: -.4, base: '#27468a', pat: 'star', acc: '#cfd8ef', rib: 0xd9ae55 },
  { x: -2.7, z: .6, w: .75, h: .55, d: .75, ry: .7, base: '#c8283b', pat: 'dots', acc: '#f5ebd3', rib: 0xefe6d3 },
  { x: .6, z: 2.8, w: .5, h: .4, d: .5, ry: .2, base: '#d9ae55', pat: 'stripe', acc: '#8a1a2b', rib: 0x8a1a2b },
  { x: -2.0, z: -1.5, w: 1.1, h: .8, d: 1.0, ry: -.5, base: '#2f6b57', pat: 'stripe', acc: '#e8dcc0', rib: 0xd9ae55 }
];
gifts.forEach((g, gi) => {
  const grp = new THREE.Group();
  const tex = paperTex(g.base, g.pat, g.acc); tex.repeat.set(g.w * 1.4, g.h * 1.4);
  const box = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.05 }));
  box.position.y = g.h / 2; box.castShadow = box.receiveShadow = true; grp.add(box);
  const rm = new THREE.MeshStandardMaterial({ color: g.rib, metalness: 0.25, roughness: 0.35 });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(g.w * 0.14, g.h * 1.01, g.d * 1.02), rm); r1.position.y = g.h / 2; r1.castShadow = true;
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(g.w * 1.02, g.h * 1.01, g.d * 0.14), rm); r2.position.y = g.h / 2; r2.castShadow = true;
  grp.add(r1, r2);
  const openAt = OPEN_GIFTS.indexOf(gi), openItem = SHOW_GIFTS[openAt];   // a box in OPEN_GIFTS with a product to show is left half open instead of tied
  if (openItem) openGift(THREE, grp, g, openItem, SHOW_GIFT_AT + openAt, box.material, rm, LID_SIDES[openAt]);
  else for (const sgn of [-1, 1]){
    const loop = new THREE.Mesh(new THREE.TorusGeometry(Math.min(g.w, g.d) * 0.17, Math.min(g.w, g.d) * 0.04, 8, 24), rm);
    loop.scale.set(1, 1.35, 0.6); loop.rotation.set(Math.PI / 2 * 0.2, 0, sgn * 0.9); loop.position.set(sgn * Math.min(g.w, g.d) * 0.17, g.h + Math.min(g.w, g.d) * 0.13, 0); loop.castShadow = true; grp.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(Math.min(g.w, g.d) * 0.07, 12, 10), rm); knot.position.y = g.h + Math.min(g.w, g.d) * 0.06; knot.visible = !openItem; grp.add(knot);
  grp.position.set(g.x, 0.008, g.z); grp.rotation.y = g.ry; presents.add(grp);
  grp.traverse(o => { if (o.isMesh) giftMeshes.push(o); });
});

// ---------- snow ----------
const NS = small ? 900 : 1700, snowPos = new Float32Array(NS * 3), snowV = new Float32Array(NS * 2);
for (let i = 0; i < NS; i++){ snowPos.set([rr(-10, 10), rr(0, 8.2), rr(-8, 9)], i * 3); snowV[i * 2] = rr(.35, .9); snowV[i * 2 + 1] = R() * 6.283; }
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.075, map: flakeTex, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
snow.frustumCulled = false; scene.add(snow);

// ---------- post ----------
const size = new THREE.Vector2(); renderer.getSize(size);
const rt = new THREE.WebGLRenderTarget(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: small ? 0 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.38, 0.5, 0.95);
composer.addPass(bloom); composer.addPass(new OutputPass());

// ---------- API ----------
/**
 * With `cover`, the camera frames the scene exactly as the still image is framed by `object-fit: cover` (the image is `cover.aspect` wide, `cover.x` is
 * how far across it the crop sits, `cover.shift` how far the room was slid sideways when it was photographed). Whatever the size of the box, the live
 * scene then starts on the very picture the visitor is already looking at.
 */
function frameCamera(w, h){
  const c = opts.cover;
  if (c) {
    const fullW = Math.max(w, h * c.aspect), fullH = fullW / c.aspect;
    camera.aspect = c.aspect;
    const cx = typeof c.x === 'function' ? c.x(w, h) : c.x;
    camera.setViewOffset(fullW, fullH, (fullW - w) * cx - fullW * (c.shift ?? 0), (fullH - h) / 2, w, h);
  } else {
    camera.aspect = w / h; const SH = opts.shift ?? 0; if (SH) camera.setViewOffset(w, h, -w * SH, 0, w, h); else camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}
const api = {
  setLights: v => setLightMode(v),
  setBaubles: v => setBaubles(v),
  setSnow: on => { snow.visible = on; },
  setSpin: on => { controls.autoRotate = on; },
  resize(){
    const w = root.clientWidth || W0, h = root.clientHeight || H0;
    frameCamera(w, h);
    renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
  },
  dispose(){ stopped = true; ro.disconnect(); io.disconnect(); controls.dispose(); renderer.dispose(); }
};
setLightMode(opts.lights ?? 'multi'); setBaubles(opts.baubles ?? 'mixed');
api.resize();
const clock = new THREE.Clock();
let stopped = false, visible = true, running = false;
const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && !running) loop(); }, { threshold: 0.01 });
io.observe(root);
function frame(){
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  controls.update();
  camera.position.y = Math.min(camera.position.y, 7.6);
  roomBuild.update(t);
  updateLights(t);
  paint.update(t, reduce);
  star.rotation.y = t * 0.6; starGlow.material.opacity = 0.4 + 0.1 * Math.sin(t * 2.1);
  if (!reduce) baubles.forEach(b => { b.grp.rotation.z = Math.sin(t * 0.9 + b.ph) * 0.035; b.grp.rotation.x = Math.cos(t * 0.7 + b.ph) * 0.03; });
  if (snow.visible && !reduce){
    const p = snowGeo.attributes.position.array;
    for (let i = 0; i < NS; i++){
      p[i * 3 + 1] -= snowV[i * 2] * dt * 1.1; p[i * 3] += Math.sin(t * .6 + snowV[i * 2 + 1]) * dt * 0.18;
      if (p[i * 3 + 1] < 0.02){ p[i * 3 + 1] = 8.2; p[i * 3] = rr(-10, 10); p[i * 3 + 2] = rr(-8, 9); }
    }
    snowGeo.attributes.position.needsUpdate = true;
  }
  if (opts.onLabels) opts.onLabels(paint.project(root.clientWidth || W0, root.clientHeight || H0));
  composer.render();
  if (++framesDrawn === 3) { markReady(); opts.onReady?.(); }
}
let framesDrawn = 0;
function loop(){
  if (stopped) return;
  if (!canvas.isConnected){ api.dispose(); io.disconnect(); return; }
  if (!visible){ running = false; return; }
  running = true;
  frame();
  requestAnimationFrame(loop);
}
const ro = new ResizeObserver(() => api.resize()); ro.observe(root);
loop();
api.ready = true;
return api;

}


export type RoomOptions = {
  /** Photos for the twelve hanging cards and the wall frames; `url` must be on this site (or send CORS headers) so WebGL may read it. */
  paintings: { name: string; url: string; seller?: string; logo?: string }[];
  /** The paintings of the wall frames (the biggest frames first); with none, the wall shows the tree's photos. */
  wall?: { name: string; url: string }[];
  /** The admin's "refresh paintings" counter: photos loaded under another value are dropped, so a change shows at once. */
  cacheVersion?: string;
  lights?: 'warm' | 'multi' | 'cool';
  baubles?: 'red' | 'gold' | 'silver' | 'blue' | 'mixed';
  /** Slides the 3D scene sideways by this fraction of the width, leaving room for text on the left. */
  shift?: number;
  spin?: boolean;
  /** Frame the scene like a still image of this shape shown with `object-fit: cover`; see frameCamera in the scene. */
  cover?: { aspect: number; x: number | ((w: number, h: number) => number); shift?: number };
  /** Called once, after the first frames are drawn: the moment to fade the still image out. */
  onReady?: () => void;
  /** Every frame: where each of the twelve hanging cards is in the box, and whether its picture faces the visitor (for the Click To Shop labels). */
  /** A tap on a hanging card (its number, 0 to 8): the room opens that product. */
  onOpen?: (card: number) => void;
  /** The card under the pointer (0 to 11), or -1 when there is none. The room stops turning while there is one. */
  onHover?: (card: number) => void;
  /** A tap on a gift box under the tree: the room opens a random product. */
  onGift?: () => void;
  /** The named products around the room: on the wall frames, half out of gift boxes, on the table (see Showcase). */
  showcase?: Showcase;
  /** A tap on one of them, by its number: the wall's are 0 to 4, the gift boxes' 5 to 8, the table's 9. */
  onShow?: (n: number) => void;
  onLabels?: (cards: { x: number; y: number; on: boolean }[]) => void;
};
export type RoomApi = { setLights(v: string): void; setBaubles(v: string): void; setSnow(on: boolean): void; setSpin(on: boolean): void; resize(): void; dispose(): void };
