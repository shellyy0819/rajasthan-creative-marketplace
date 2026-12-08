// Client-safe (no db imports). The words a workshop is found by in search: what kind of session it is, when, where (city and country) and for how much.
import { clock12 } from './class-page';
import { placeLine } from './place-line';
import { describeSchedule } from './workshop-listing';
import type { Workshop } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TITLE_SUFFIX = ' | Craftofy';
const TITLE_MAX = 62; // longer titles are cut off in search results

const parts = (date: string) => { const [y, m, d] = date.split('-').map(Number); return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };
/** "20 Dec" from "2026-12-20". */
export const shortDay = (date: string) => { const p = parts(date); return `${p.d} ${MONTHS[p.m - 1]}`; };
/** "Sun 20 Dec 2026" from "2026-12-20" (the weekday comes from the date itself, so no time zone can move it). */
export const longDay = (date: string) => { const p = parts(date); return `${WEEKDAYS[p.wd]} ${p.d} ${MONTHS[p.m - 1]} ${p.y}`; };

type Listing = Pick<Workshop, 'title' | 'description' | 'kind' | 'mode' | 'platform' | 'host' | 'city' | 'cityState' | 'venue' | 'date' | 'time' | 'endsOn' | 'schedule'>;
export const isOnlineListing = (w: Pick<Workshop, 'kind' | 'mode'>) => w.kind === 'class' || w.mode === 'online';

/** The page title (the site name is added by the page template). A one-off in-person workshop carries its date when it still fits. */
export function workshopTitle(w: Listing): string {
  if (isOnlineListing(w)) return `${w.title} — online class`;
  const base = `${w.title} — ${w.mode === 'hybrid' ? 'in-person and online workshop' : 'in-person workshop'}${w.city ? ` in ${w.city}` : ''}`;
  if (w.schedule || !w.date) return base;
  const dated = `${base}, ${shortDay(w.date)}`;
  return dated.length + TITLE_SUFFIX.length <= TITLE_MAX ? dated : base;
}

/** A cafe is named only when the host's venue says so (the venue is free text), never assumed. */
export const isCafeVenue = (venue: string | null | undefined) => !!venue && /\bcaf[eé]s?(?![a-z])|\bcoffee (shop|house)\b/i.test(venue);

/** The facts people search by come first, because the description is cut at 160 characters; the host's own text follows. */
export function workshopDescription(w: Listing, price: string): string {
  const online = isOnlineListing(w);
  // "Offline" and "in a cafe" are what people type for a session that is not on Zoom; the cafe only when the venue is one.
  const kind = online ? `Online class${w.platform ? ` on ${w.platform}` : ''}` : w.mode === 'hybrid' ? 'In person and online' : `Offline in-person workshop${isCafeVenue(w.venue) ? ' in a cafe' : ''}`;
  const when = w.schedule ? describeSchedule(w.schedule)
    : w.date ? `${longDay(w.date)}${w.time ? `, ${clock12(w.time)}` : ''}${w.endsOn && w.endsOn !== w.date ? ` to ${shortDay(w.endsOn)}` : ''}` : '';
  const place = online ? '' : placeLine(w.venue, w.city, w.cityState);
  const facts = [kind, when, place ? `${place}, India` : '', price, `Hosted by ${w.host}`].filter(Boolean).join(' · ');
  return `${facts}. ${w.description}`;
}
