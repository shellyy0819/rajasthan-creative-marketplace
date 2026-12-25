// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CONSENT_KEY, __resetAnalyticsForTests, cleanQuery, gaEvent, safeReferrer, loadGa, pageView, readConsent, setAnalyticsConsent, shouldTrack, validMeasurementId, writeConsent } from '@/lib/analytics';

beforeEach(() => {
  __resetAnalyticsForTests();
  localStorage.clear();
  document.head.innerHTML = '';
  document.cookie.split(';').forEach(c => { document.cookie = c.split('=')[0].trim() + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'; });
  for (const k of Object.keys(window)) if (k.startsWith('ga-disable') || k === 'dataLayer' || k === 'gtag') delete (window as never as Record<string, unknown>)[k];
});

describe('consent storage', () => {
  it('round-trips granted/denied and returns null for nothing or junk', () => {
    expect(readConsent()).toBeNull();
    writeConsent('granted'); expect(readConsent()).toBe('granted');
    writeConsent('denied'); expect(readConsent()).toBe('denied');
    localStorage.setItem(CONSENT_KEY, 'maybe'); expect(readConsent()).toBeNull();
  });
  it('never throws when storage is blocked (private mode)', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(readConsent()).toBeNull();
    expect(() => writeConsent('granted')).not.toThrow();
    get.mockRestore(); set.mockRestore();
  });
});

describe('validMeasurementId', () => {
  it('accepts G- ids only', () => {
    for (const ok of ['G-ABC123XYZ9', 'G-1234567890', 'G-ABCDEF']) expect(validMeasurementId(ok)).toBe(true);
    for (const bad of ['', 'UA-123456-1', 'g-abc123xyz9', 'G-ab', "G-1');alert(1)//", 'G-ABC 123', undefined, null, 5, 'G-ABCDEFGHIJKLM1'])
      expect(validMeasurementId(bad)).toBe(false);
  });
});

describe('cleanQuery: private params never reach Google', () => {
  it('drops the fair player code, sign-in redirects and tokens, keeps filters and utm', () => {
    expect(cleanQuery('code=ABC-234')).toBe('');
    expect(cleanQuery('?q=bag&code=ABC-234&utm_source=ig')).toBe('?q=bag&utm_source=ig');
    expect(cleanQuery('callbackUrl=%2Fdashboard&CODE=x&token=t&email=a%40b.com')).toBe('');
    expect(cleanQuery('category=painting&page=2')).toBe('?category=painting&page=2');
    expect(cleanQuery('')).toBe('');
  });
});

describe('safeReferrer', () => {
  it('cleans the previous URL, and is empty for none or junk', () => {
    expect(safeReferrer('https://www.example.com/fair?code=ABC-234&city=jaipur#x')).toBe('https://www.example.com/fair?city=jaipur');
    expect(safeReferrer('https://www.google.com/')).toBe('https://www.google.com/');
    expect(safeReferrer('')).toBe(''); expect(safeReferrer('not a url')).toBe('');
  });
  it('config, page_view and events carry a cleaned page_referrer, never the raw one', () => {
    Object.defineProperty(document, 'referrer', { value: 'https://www.example.com/fair?code=ABC-234', configurable: true });
    loadGa('G-ABC123XYZ9'); pageView('G-ABC123XYZ9', '/sell'); gaEvent('like', { item_id: 'p1' });
    const calls = Array.from((window as never as { dataLayer: ArrayLike<unknown>[] }).dataLayer).map(a => Array.from(a));
    expect(JSON.stringify(calls)).not.toContain('ABC-234');
    expect(calls.filter(c => JSON.stringify(c).includes('page_referrer'))).toHaveLength(3);
    expect(calls.find(c => c[1] === 'page_view')![2]).toMatchObject({ page_referrer: 'https://www.example.com/fair' });
    Object.defineProperty(document, 'referrer', { value: '', configurable: true });
  });
});

describe('shouldTrack', () => {
  it('tracks shop pages and nothing on the dashboard host or dashboard paths', () => {
    expect(shouldTrack('www.example.com', '/shop', 'dashboard.example.com')).toBe(true);
    expect(shouldTrack('www.example.com', '/', undefined)).toBe(true);
    expect(shouldTrack('dashboard.example.com', '/', 'dashboard.example.com')).toBe(false); // "/" is the dashboard there
    expect(shouldTrack('DASHBOARD.example.com:443', '/shop', 'dashboard.example.com')).toBe(false);
    for (const p of ['/dashboard', '/dashboard/posts', '/admin', '/admin/users']) expect(shouldTrack('www.example.com', p)).toBe(false);
  });
  it('look-alike paths are tracked', () => {
    expect(shouldTrack('www.example.com', '/dashboards-of-india')).toBe(true);
    expect(shouldTrack('www.example.com', '/administrators')).toBe(true);
  });
});

describe('loadGa / pageView / gaEvent / setAnalyticsConsent', () => {
  it('loadGa injects gtag.js exactly once and queues consent default (all denied), js, then config (send_page_view false)', () => {
    loadGa('G-ABC123XYZ9'); loadGa('G-ABC123XYZ9');
    const scripts = document.head.querySelectorAll('script[src*="googletagmanager.com/gtag/js"]');
    expect(scripts).toHaveLength(1);
    expect((scripts[0] as HTMLScriptElement).src).toContain('id=G-ABC123XYZ9');
    expect((scripts[0] as HTMLScriptElement).async).toBe(true);
    const queued = (window as never as { dataLayer: unknown[][] }).dataLayer.map(a => Array.from(a as ArrayLike<unknown>));
    expect(queued[0]).toEqual(['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' }]);
    expect(queued[1][0]).toBe('js');
    expect(queued[2]).toEqual(['config', 'G-ABC123XYZ9', { send_page_view: false, page_location: 'http://localhost:3000/' }]);
  });
  it('loadGa refuses an invalid id and injects nothing', () => {
    loadGa("G-1');alert(1)//");
    expect(document.head.querySelectorAll('script')).toHaveLength(0);
  });
  it('pageView queues a page_view with path and location even before the script has loaded', () => {
    loadGa('G-ABC123XYZ9');
    pageView('G-ABC123XYZ9', '/shop?q=bag');
    const last = Array.from((window as never as { dataLayer: ArrayLike<unknown>[] }).dataLayer.at(-1)!);
    expect(last[0]).toBe('event'); expect(last[1]).toBe('page_view');
    expect(last[2]).toMatchObject({ page_path: '/shop?q=bag', send_to: 'G-ABC123XYZ9' });
  });
  it('page_location on config and on events has no ?code= even when the address bar does', () => {
    window.history.replaceState(null, '', '/fair?code=ABC-234&city=jaipur#x');
    loadGa('G-ABC123XYZ9'); gaEvent('like', { item_id: 'p1' });
    const json = JSON.stringify(Array.from((window as never as { dataLayer: ArrayLike<unknown>[] }).dataLayer).map(a => Array.from(a)));
    expect(json).not.toContain('ABC-234');
    expect(json).toContain('/fair?city=jaipur');
    window.history.replaceState(null, '', '/');
  });
  it('gaEvent is a silent no-op until GA has been loaded; afterwards it queues the event', () => {
    expect(() => gaEvent('like', { item_id: 'p1' })).not.toThrow();
    expect((window as never as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();
    loadGa('G-ABC123XYZ9');
    gaEvent('like', { item_id: 'p1' });
    const last = Array.from((window as never as { dataLayer: ArrayLike<unknown>[] }).dataLayer.at(-1)!);
    expect(last.slice(0, 3)).toEqual(['event', 'like', { page_location: 'http://localhost:3000/', item_id: 'p1' }]);
  });
  it('a returning visitor who accepted is upgraded to analytics_storage granted before js and config', () => {
    loadGa('G-ABC123XYZ9', true);
    const queued = (window as never as { dataLayer: unknown[][] }).dataLayer.map(a => Array.from(a as ArrayLike<unknown>));
    expect(queued.map(q => q[0])).toEqual(['consent', 'consent', 'js', 'config']);
    expect(queued[1]).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
  });
  it('setAnalyticsConsent sends one update per change, never grants ads signals, and is a no-op before GA loads', () => {
    expect(() => setAnalyticsConsent('G-ABC123XYZ9', true)).not.toThrow();
    expect((window as never as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();
    loadGa('G-ABC123XYZ9');
    const layer = () => (window as never as { dataLayer: unknown[][] }).dataLayer.map(a => Array.from(a as ArrayLike<unknown>));
    const before = layer().length;
    setAnalyticsConsent('G-ABC123XYZ9', false);                 // already denied
    expect(layer()).toHaveLength(before);
    setAnalyticsConsent('G-ABC123XYZ9', true); setAnalyticsConsent('G-ABC123XYZ9', true);
    expect(layer().slice(before)).toEqual([['consent', 'update', { analytics_storage: 'granted' }]]);
  });
  it('withdrawing sends analytics_storage denied, deletes the _ga cookies, and events still flow as cookieless pings', () => {
    loadGa('G-ABC123XYZ9', true);
    document.cookie = '_ga=GA1.1.1.1; path=/'; document.cookie = '_ga_ABC123XYZ9=GS1.1.1; path=/'; document.cookie = 'keep=1; path=/';
    setAnalyticsConsent('G-ABC123XYZ9', false);
    expect(document.cookie).toContain('keep=1');
    expect(document.cookie).not.toContain('_ga');
    const layer = (window as never as { dataLayer: ArrayLike<unknown>[] }).dataLayer;
    expect(Array.from(layer.at(-1)!)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
    gaEvent('like', { item_id: 'p1' });
    expect(Array.from(layer.at(-1)!).slice(0, 2)).toEqual(['event', 'like']);
  });
});
