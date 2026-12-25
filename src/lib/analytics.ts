import { normalizeHost } from './hosts';

export type Consent = 'granted' | 'denied';
export const CONSENT_KEY = 'rr_consent';

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch { return null; }
}
export function writeConsent(c: Consent): void {
  try { localStorage.setItem(CONSENT_KEY, c); } catch { /* storage blocked: the banner will simply show again next visit */ }
}

export const validMeasurementId = (id: unknown): id is string => typeof id === 'string' && /^G-[A-Z0-9]{6,12}$/.test(id);

/** False on the dashboard host and under /dashboard or /admin (staff screens are never tracked). */
export function shouldTrack(host: string, path: string, dashboardHost?: string): boolean {
  if (dashboardHost && normalizeHost(host) === dashboardHost) return false;
  const under = (base: string) => path === base || path.startsWith(base + '/');
  return !(under('/dashboard') || under('/admin'));
}

/** Query keys that identify a visitor or carry a secret: never sent to Google (fair player code, sign-in redirects, tokens). */
const PRIVATE_PARAMS = ['code', 'callbackurl', 'callback_url', 'redirect', 'redirect_uri', 'token', 'access_token', 'id_token', 'state', 'session', 'sid', 'key', 'secret', 'password', 'email', 'error'];

/** The query string with private params removed, as `?a=b` or ''. */
export function cleanQuery(search: string): string {
  const q = new URLSearchParams(search);
  for (const k of Array.from(q.keys())) if (PRIVATE_PARAMS.includes(k.toLowerCase())) q.delete(k);
  const out = q.toString();
  return out ? `?${out}` : '';
}

type GaWindow = Window & { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void; [k: string]: unknown };
const w = () => window as unknown as GaWindow;
/** document.referrer minus private params and hash; a same-origin referrer carries the full previous URL (e.g. /fair?code=). Empty when there is none or it is unparseable. */
export function safeReferrer(ref: string): string {
  if (!ref) return '';
  try { const u = new URL(ref); return u.origin + u.pathname + cleanQuery(u.search); } catch { return ''; }
}
/** Spread into hit params: an explicit cleaned page_referrer when there is a referrer, nothing (so gtag has nothing to leak) when there is not. */
const referrerParam = (): { page_referrer?: string } => { const r = safeReferrer(document.referrer); return r ? { page_referrer: r } : {}; };

/** The address GA is told about: the live URL minus private params and the hash. gtag would otherwise read document.location itself. */
const safeLocation = () => window.location.origin + window.location.pathname + cleanQuery(window.location.search);
let loadedId: string | null = null;
let analyticsGranted = false;

/**
 * Loads gtag.js with Google Consent Mode v2 (advanced mode). Every storage type starts denied, so until the visitor
 * accepts, Google gets cookieless pings only (no GA cookies, modelled by Google). We run no ads, so the ad signals
 * stay denied for good. A returning visitor who accepted earlier is upgraded before the first hit.
 */
export function loadGa(id: string, granted = false): void {
  if (!validMeasurementId(id) || loadedId) return;
  loadedId = id;
  const win = w();
  win.dataLayer = win.dataLayer ?? [];
  // gtag must push the `arguments` object itself (an Array would be ignored by gtag.js)
  win.gtag = function () { (win.dataLayer as unknown[]).push(arguments); };
  win.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });
  analyticsGranted = false;
  if (granted) { win.gtag('consent', 'update', { analytics_storage: 'granted' }); analyticsGranted = true; }
  win.gtag('js', new Date());
  win.gtag('config', id, { send_page_view: false, page_location: safeLocation(), ...referrerParam() });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}

/** Moves analytics_storage to the visitor's choice. Withdrawing also deletes the GA cookies already set. */
export function setAnalyticsConsent(id: string, granted: boolean): void {
  if (!loadedId || granted === analyticsGranted) return;
  analyticsGranted = granted;
  w().gtag?.('consent', 'update', { analytics_storage: granted ? 'granted' : 'denied' });
  if (!granted) clearGaCookies(id);
}

export function pageView(id: string, path: string): void {
  if (!loadedId) return;
  w().gtag?.('event', 'page_view', { page_path: path, page_location: window.location.origin + path, ...referrerParam(), page_title: document.title, send_to: id });
}

export function gaEvent(name: string, params: Record<string, string | number | boolean> = {}): void {
  if (!loadedId) return;
  w().gtag?.('event', name, { page_location: safeLocation(), ...referrerParam(), ...params });
}

export function clearGaCookies(id: string): void {
  const suffix = id.replace(/^G-/, '');
  const hosts = ['', `; domain=${location.hostname}`, `; domain=.${location.hostname.split('.').slice(-2).join('.')}`];
  for (const name of ['_ga', `_ga_${suffix}`, '_gid'])
    for (const d of hosts) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
}

/** Test helper: forget that GA was loaded in this module instance. */
export const __resetAnalyticsForTests = () => { loadedId = null; analyticsGranted = false; };
