import { describe, it, expect } from 'vitest';
import {
  QUIET_MS, POPUP_IDS, popupCopy, popupFor, popupDelayMs, readPopupMemory, rememberPopup, type PopupMemory,
} from '@/lib/popup';

const NOW = 1_800_000_000_000;
const ask = (over: Partial<Parameters<typeof popupFor>[0]> = {}) =>
  popupFor({ path: '/', role: 'visitor', now: NOW, memory: {}, ...over });

/** A Storage stand-in: only the three methods the module may use. */
function store(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = v; },
    removeItem: (k: string) => { delete data[k]; },
  };
}

describe('which popup a person gets', () => {
  it('a signed-out visitor on the home page gets the workshops popup', () => {
    expect(ask()).toBe('workshops');
  });
  it('browse pages and their sub-pages count, a lookalike path does not', () => {
    for (const p of ['/products', '/products/abc', '/shop', '/categories/pottery', '/cities', '/artists/x', '/trending', '/blogs/a-post']) expect(ask({ path: p }), p).toBe('workshops');
    expect(ask({ path: '/productsX' })).toBeNull();
  });
  it('never on pages where the person is already doing something', () => {
    for (const p of ['/workshops', '/workshops/w12', '/fair', '/fair/play', '/signin', '/sell', '/seller-access', '/contact', '/privacy', '/terms', '/dashboard', '/dashboard/posts', '/admin', '/api/x'])
      expect(ask({ path: p }), p).toBeNull();
  });
  it('sellers and admins never get one (the maker popup waits for the enquiries inbox)', () => {
    expect(ask({ role: 'seller' })).toBeNull();
    expect(ask({ role: 'admin' })).toBeNull();
  });
  it('a visitor on about or help is invited to open a stall', () => {
    expect(ask({ path: '/about' })).toBe('maker_invite');
    expect(ask({ path: '/help' })).toBe('maker_invite');
    expect(ask({ path: '/about', memory: { last: 'maker_invite' } })).toBe('maker_invite');
  });
  it('browse pages alternate: after the workshops popup comes the maker invite, and back', () => {
    expect(ask({ memory: { last: 'workshops' } })).toBe('maker_invite');
    expect(ask({ memory: { last: 'maker_invite' } })).toBe('workshops');
  });
  it('a signed-in customer is welcomed on the home page and the product list only', () => {
    expect(ask({ role: 'customer', path: '/' })).toBe('customer_welcome');
    expect(ask({ role: 'customer', path: '/products' })).toBe('customer_welcome');
    expect(ask({ role: 'customer', path: '/shop' })).toBeNull();
    expect(ask({ role: 'customer', path: '/about' })).toBeNull();
  });
  it('stays quiet for seven days after a dismiss or a click, then speaks again', () => {
    const memory: PopupMemory = { until: NOW + 1 };
    expect(ask({ memory })).toBeNull();
    expect(ask({ memory: { until: NOW } })).toBe('workshops');
    expect(QUIET_MS).toBe(7 * 86_400_000);
  });
});

describe('when it appears', () => {
  it('on the first page of a visit after 20 seconds, on the second page after 2', () => {
    expect(popupDelayMs(1)).toBe(20_000);
    expect(popupDelayMs(2)).toBe(2_000);
    expect(popupDelayMs(9)).toBe(2_000);
  });
});

describe('what the browser remembers', () => {
  it('writes the quiet-until time and which popup it was', () => {
    const s = store();
    rememberPopup(s, 'workshops', NOW);
    expect(readPopupMemory(s)).toEqual({ until: NOW + QUIET_MS, last: 'workshops' });
  });
  it('reads nothing from nothing, from junk or from a blocked store', () => {
    expect(readPopupMemory(store())).toEqual({});
    expect(readPopupMemory(store({ 'craftofy:popup': '{not json' }))).toEqual({});
    expect(readPopupMemory(store({ 'craftofy:popup': JSON.stringify({ until: 'soon', last: 'nope' }) }))).toEqual({});
    const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => undefined };
    expect(readPopupMemory(blocked)).toEqual({});
    expect(() => rememberPopup(blocked, 'workshops', NOW)).not.toThrow();
  });
});

describe('the words', () => {
  it('names the customer by first name, and still reads well without one', () => {
    expect(popupCopy('customer_welcome', 'Anika Rao').title).toBe('Welcome back, Anika');
    expect(popupCopy('customer_welcome').title).toBe('Welcome back');
    expect(popupCopy('customer_welcome', '   ').title).toBe('Welcome back');
  });
  it('every popup has one main button and a different id for each button', () => {
    for (const id of POPUP_IDS) {
      const c = popupCopy(id);
      expect(c.ctas.filter(x => x.kind === 'primary'), id).toHaveLength(1);
      expect(new Set(c.ctas.map(x => x.id)).size).toBe(c.ctas.length);
    }
  });
  it('with workshops on, seeing them is the main button and hosting comes second', () => {
    for (const c of [popupCopy('workshops'), popupCopy('workshops', undefined, { workshopsActive: true })])
      expect(c.ctas.map(x => [x.id, x.kind])).toEqual([['see_workshops', 'primary'], ['host_workshop', 'outline']]);
  });
  it('with no workshop on, hosting one is the main button on top and seeing them goes below', () => {
    const c = popupCopy('workshops', undefined, { workshopsActive: false });
    expect(c.ctas.map(x => [x.id, x.kind, x.href])).toEqual([
      ['host_workshop', 'primary', '/workshops?type=in-person'],
      ['see_workshops', 'outline', '/workshops'],
    ]);
  });
  it('with no workshop on, the headline and line talk about hosting, and promise nothing that is not there', () => {
    const none = popupCopy('workshops', undefined, { workshopsActive: false });
    expect(none.title).toBe('Want to host a workshop?');
    expect(none.lead).toBe('Tell us about the workshop, class or meetup you would like to run, and we will help you get it listed.');
    expect(none.lead).not.toMatch(/upcoming|see the/i);
    expect(none.eyebrow).toBe('Workshops');
  });
  it('with workshops on, the headline and line are unchanged', () => {
    const on = popupCopy('workshops', undefined, { workshopsActive: true });
    expect(on.title).toBe('Interested in a workshop?');
    expect(on.lead).toBe('See the upcoming workshops, or tell us about one you would like to host.');
  });
  it('whether workshops are on changes only the workshops popup', () => {
    expect(popupCopy('maker_invite', undefined, { workshopsActive: false })).toEqual(popupCopy('maker_invite'));
    expect(popupCopy('customer_welcome', 'Anika', { workshopsActive: false })).toEqual(popupCopy('customer_welcome', 'Anika'));
  });
  it('sends the buttons to the right pages', () => {
    const hrefs = (id: Parameters<typeof popupCopy>[0]) => Object.fromEntries(popupCopy(id).ctas.map(x => [x.id, x.href]));
    expect(hrefs('workshops')).toEqual({ see_workshops: '/workshops', host_workshop: '/workshops?type=in-person' });
    expect(hrefs('maker_invite')).toEqual({ open_stall: '/sell' });
    expect(hrefs('customer_welcome')).toEqual({ see_trending: '/trending', browse_workshops: '/workshops' });
  });
  it('offers no savings and names no region', () => {
    for (const id of POPUP_IDS) for (const workshopsActive of [true, false]) {
      const c = popupCopy(id, 'Anika', { workshopsActive });
      const all = [c.eyebrow, c.title, c.lead, c.dismiss, ...c.ctas.map(x => x.label)].filter(Boolean).join(' ');
      expect(all, id).not.toMatch(/rajasthan|discount|save|off\b|sale|deal/i);
    }
  });
});
