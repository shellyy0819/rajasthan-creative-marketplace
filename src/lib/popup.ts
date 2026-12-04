/**
 * The engagement popup: who gets which one, where, and what it says. No React, no browser globals (storage is passed in), so every rule is testable.
 * It offers no savings: each popup invites a person to do something (see workshops, host one, open a stall, see what is trending).
 */
export const POPUP_IDS = ['workshops', 'maker_invite', 'customer_welcome'] as const;
export type PopupId = (typeof POPUP_IDS)[number];
export type PopupRole = 'visitor' | 'customer' | 'seller' | 'admin';
/** `audience` in the analytics events. Sellers and admins never see a popup yet. */
export const POPUP_AUDIENCE: Record<PopupId, 'visitor' | 'customer'> = { workshops: 'visitor', maker_invite: 'visitor', customer_welcome: 'customer' };

/** After any close or click the popup stays quiet this long. */
export const QUIET_MS = 7 * 86_400_000;
/** First page of a visit: wait 20 seconds. From the second page on: 2 seconds. */
export const popupDelayMs = (pageViews: number): number => (pageViews >= 2 ? 2_000 : 20_000);

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/** Pages where the person is already doing something, or that are not for visitors. */
const NEVER = ['/workshops', '/fair', '/signin', '/sell', '/seller-access', '/contact', '/privacy', '/terms', '/dashboard', '/admin', '/api'];
const BROWSE = ['/products', '/shop', '/categories', '/cities', '/artists', '/trending', '/blogs'];
const ABOUT = ['/about', '/help'];

export type PopupMemory = { until?: number; last?: PopupId };

export function popupFor(i: { path: string; role: PopupRole; now: number; memory: PopupMemory }): PopupId | null {
  const { path, role, now, memory } = i;
  if (role === 'seller' || role === 'admin') return null;
  if (NEVER.some(b => under(path, b))) return null;
  if (memory.until !== undefined && now < memory.until) return null;
  if (role === 'customer') return path === '/' || path === '/products' ? 'customer_welcome' : null;
  if (ABOUT.some(b => under(path, b))) return 'maker_invite';
  if (path === '/' || BROWSE.some(b => under(path, b))) return memory.last === 'workshops' ? 'maker_invite' : 'workshops';
  return null;
}

const KEY = 'craftofy:popup';
type StoreLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readPopupMemory(s: StoreLike): PopupMemory {
  try {
    const raw = s.getItem(KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as { until?: unknown; last?: unknown };
    const out: PopupMemory = {};
    if (typeof v.until === 'number' && Number.isFinite(v.until)) out.until = v.until;
    if (typeof v.last === 'string' && (POPUP_IDS as readonly string[]).includes(v.last)) out.last = v.last as PopupId;
    return out;
  } catch { return {}; }
}

/** Called on any close or click: quiet for seven days, and the next browse page gets the other popup. */
export function rememberPopup(s: StoreLike, id: PopupId, now: number): void {
  try { s.setItem(KEY, JSON.stringify({ until: now + QUIET_MS, last: id })); } catch { /* storage blocked: it may show again next visit */ }
}

export type PopupCta = { id: string; label: string; href: string; kind: 'primary' | 'outline' };
export type PopupCopy = { eyebrow?: string; title: string; lead: string; ctas: PopupCta[]; dismiss: string };

/**
 * `workshopsActive: false` (no workshop is on right now) makes the workshops popup about hosting: its headline and line change, "Host a workshop" is the
 * main button on top and "See upcoming workshops" sits below it. No other popup changes.
 */
export function popupCopy(id: PopupId, name?: string, opts: { workshopsActive?: boolean } = {}): PopupCopy {
  if (id === 'maker_invite') {
    return {
      eyebrow: 'For makers', title: 'Do you make something by hand?',
      lead: 'Sign in with Google, add your pieces and let buyers find your stall on Craftofy.',
      ctas: [{ id: 'open_stall', label: 'Open your stall', href: '/sell', kind: 'primary' }], dismiss: 'No thanks',
    };
  }
  if (id === 'customer_welcome') {
    const first = (name ?? '').trim().split(/\s+/)[0];
    return {
      eyebrow: 'This week', title: first ? `Welcome back, ${first}` : 'Welcome back',
      lead: 'See what is trending in crafts this week, or find a workshop to join.',
      ctas: [
        { id: 'see_trending', label: 'See what is trending', href: '/trending', kind: 'primary' },
        { id: 'browse_workshops', label: 'Browse workshops', href: '/workshops', kind: 'outline' },
      ],
      dismiss: 'No thanks',
    };
  }
  const none = opts.workshopsActive === false;
  const see: PopupCta = { id: 'see_workshops', label: 'See upcoming workshops', href: '/workshops', kind: none ? 'outline' : 'primary' };
  const host: PopupCta = { id: 'host_workshop', label: 'Host a workshop', href: '/workshops?type=in-person', kind: none ? 'primary' : 'outline' };
  return {
    eyebrow: 'Workshops',
    // With none on, the words lead with hosting too. "Help you get it listed" matches the host form's own confirmation: a request is read before it is listed.
    title: none ? 'Want to host a workshop?' : 'Interested in a workshop?',
    lead: none
      ? 'Tell us about the workshop, class or meetup you would like to run, and we will help you get it listed.'
      : 'See the upcoming workshops, or tell us about one you would like to host.',
    ctas: none ? [host, see] : [see, host],
    dismiss: 'No thanks',
  };
}
