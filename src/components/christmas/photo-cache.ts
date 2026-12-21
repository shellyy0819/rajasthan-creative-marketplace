/**
 * Photos the Christmas room has already loaded in this tab, kept for as long as the tab lives (a module outlives every client-side visit to another page).
 * Going to another page and back builds the room again; with a photo here its card is drawn at once, instead of starting as an empty mat that fades the
 * photo in a moment later. The browser's own HTTP cache still serves a full reload. `version` is the admin's "refresh" counter: when it changes, everything is dropped.
 */
const MAX = 64;
const loaded = new Map<string, HTMLImageElement>();
let current = '';

/** Forgets every photo when the version is not the one the cache was filled under. */
export function setCacheVersion(version: string): void {
  if (version === current) return;
  loaded.clear();
  current = version;
}

/**
 * Hands over the picture at `url`. `warm` is true when it was already here (the callback then runs at once) and false when it had to load first.
 * `cors` asks for an anonymous request: a picture used by WebGL or a canvas from another host needs the host's say-so. A picture that fails to load is not kept.
 */
export function loadPhoto(url: string, cors: boolean, done: (img: HTMLImageElement, warm: boolean) => void): void {
  const key = `${cors ? 'c' : 'n'}|${url}`;
  const hit = loaded.get(key);
  if (hit) { loaded.delete(key); loaded.set(key, hit); done(hit, true); return; }   // re-set: the most recently used is the last to go
  const img = new Image();
  if (cors) img.crossOrigin = 'anonymous';
  img.onload = () => {
    loaded.set(key, img);
    if (loaded.size > MAX) loaded.delete(loaded.keys().next().value as string);
    done(img, false);
  };
  img.src = url;
}

/** For tests. */
export const cachedPhotoCount = () => loaded.size;
