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
  pending.clear();
  current = version;
}

/** How long to wait before asking again for a photo that failed to load, once for each retry (so each photo is asked for at most three times). */
const RETRY_AFTER_MS = [2000, 6000];

/** Photos on their way: whoever asks for one that is still loading joins the same request, instead of starting a second. */
const pending = new Map<string, ((img: HTMLImageElement, warm: boolean) => void)[]>();

/**
 * Hands over the picture at `url`. `warm` is true when it was already here (the callback then runs at once) and false when it had to load first.
 * `cors` asks for an anonymous request: a picture used by WebGL or a canvas from another host needs the host's say-so. A picture that fails to load is not kept.
 */
export function loadPhoto(url: string, cors: boolean, done: (img: HTMLImageElement, warm: boolean) => void): void {
  const key = `${cors ? 'c' : 'n'}|${url}`;
  const hit = loaded.get(key);
  if (hit) { loaded.delete(key); loaded.set(key, hit); done(hit, true); return; }   // re-set: the most recently used is the last to go
  const waiting = pending.get(key);
  if (waiting) { waiting.push(done); return; }
  const callbacks = [done];
  pending.set(key, callbacks);
  const version = current;
  const settle = () => { if (pending.get(key) === callbacks) pending.delete(key); };
  const attempt = (n: number) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => {
      settle();
      if (version === current) {            // not after the admin refreshed the paintings: that photo may be the old one
        loaded.set(key, img);
        if (loaded.size > MAX) loaded.delete(loaded.keys().next().value as string);
      }
      callbacks.forEach(cb => cb(img, false));
    };
    // The photo route asks to be left alone for a few seconds when it is busy or the visitor's address has asked for a lot (503, 429), and a browser cannot see the status:
    // so a photo that fails is asked for again, after a pause. Everyone waiting for it shares the retries.
    img.onerror = () => { if (n < RETRY_AFTER_MS.length && version === current) setTimeout(() => { if (version === current) attempt(n + 1); }, RETRY_AFTER_MS[n]); else settle(); };
    img.src = url;
  };
  attempt(0);
}

/** Starts loading a photo the room will need soon, so that it is here (and drawn at once) by the time the scene asks for it. */
export const prefetchPhoto = (url: string, cors: boolean): void => loadPhoto(url, cors, () => {});

/** For tests. */
export const cachedPhotoCount = () => loaded.size;
