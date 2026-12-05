import Link from 'next/link';
import { HostProfileLink } from './HostProfileLink';
import { InstructorBio } from './InstructorBio';
import { ReserveButton } from '@/components/ReserveButton';
import { clock12, contactChannels, artKind, startsIn, KIND, fullDate, weekday, initials } from '@/lib/class-page';
import { formatDay } from '@/lib/format';
import { money } from '@/lib/money';
import type { Workshop } from '@/lib/types';
import { LEVEL_LABEL } from '@/lib/workshop-support';
import { ChannelIcon } from './ChannelIcon';
import { ClassIllustration } from './ClassIllustration';
import { PhotoStack } from './PhotoStack';
import { WorkshopTrackedLink } from '../WorkshopTrackedLink';
import { gaWorkshopType } from '@/lib/ga-events';
import '@/components/WorkshopListings.css';
import './ClassDetail.css';
import './CraftDetail.css';
import './CraftDetailTaped.css';

/** Seat dots up to this many seats; above it the plain bar. */
const MAX_DOTS = 24;

/** The marigold garland: a rope with beads and a leaf, repeated across the band. Decoration, the same on every page. */
function Garland() {
  return (
    <svg className="ct-garland" width="100%" height="64">
      <defs>
        <pattern id="ct-toran" width="160" height="64" patternUnits="userSpaceOnUse">
          <path className="ct-rope" d="M0 4 Q80 54 160 4" />
          {[[10, 11, 7], [28, 24, 7.5], [48, 33, 8], [68, 38, 8], [80, 39, 8.5], [92, 38, 8], [112, 33, 8], [132, 24, 7.5], [150, 11, 7]].map(([cx, cy, r], i) => (
            <circle key={cx} className={i % 2 ? 'ct-bead-b' : 'ct-bead-a'} cx={cx} cy={cy} r={r} />
          ))}
          <path className="ct-leaf" d="M74 48 C70 56 74 62 80 64 C86 62 90 56 86 48Z" />
          <circle className="ct-bead-c" cx="80" cy="39" r="3" />
        </pattern>
      </defs>
      <rect width="100%" height="64" fill="url(#ct-toran)" />
    </svg>
  );
}

/** One swaying tassel hanging from the garland. */
function Tassel({ flip }: { flip?: boolean }) {
  return (
    <svg className="ct-tassel" width="18" height="80" viewBox="0 0 18 80">
      <path className="ct-cord" d="M9 0 V50" />
      <circle className={flip ? 'ct-bead-a' : 'ct-bead-b'} cx="9" cy="12" r="5" />
      <circle className={flip ? 'ct-bead-b' : 'ct-bead-a'} cx="9" cy="27" r="5" />
      <path className="ct-bead-a" d="M3 50 Q9 42 15 50 L13 64 H5Z" />
    </svg>
  );
}

/** A row of small arches, at the foot of the band and of the page. */
function Frieze({ id, className }: { id: string; className: string }) {
  return (
    <svg className={`ct-frieze ${className}`} aria-hidden="true" width="100%" height="22">
      <defs>
        <pattern id={id} width="28" height="22" patternUnits="userSpaceOnUse">
          <path d="M2 22 V12 Q2 2 14 2 Q26 2 26 12 V22" />
          <circle cx="14" cy="12" r="2" />
        </pattern>
      </defs>
      <rect width="100%" height="22" fill={`url(#${id})`} />
    </svg>
  );
}

/** The foot of an ended listing's band: plain paper-coloured scallops cut into the band, in place of the outlined arches. */
function Scallop() {
  return (
    <svg className="ct-scallop" aria-hidden="true" width="100%" height="14">
      <defs>
        <pattern id="ct-scallop" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 14 A14 14 0 0 1 28 14 Z" /></pattern>
      </defs>
      <rect width="100%" height="14" fill="url(#ct-scallop)" />
    </svg>
  );
}

/**
 * The in-person listing page in the "taped haveli" design: a green band with a marigold garland, the title and the photos taped up
 * like prints, a taped booking card, a bento of facts and taped notes of what people make. Same props as CraftDetail and built only
 * from what the host entered; a part is left out when its data is missing.
 */
export function CraftDetailTaped({ w, ended, now = new Date(), share }: { w: Workshop; ended: boolean; now?: Date; /** The Share button, when this viewer may see it (decided by the page). */ share?: React.ReactNode }) {
  const ch = contactChannels(w);
  const d = formatDay(w.date);
  const seats = w.seats;
  const left = seats === null ? null : Math.max(0, seats - w.booked);
  const bookable = !ended && seats !== null && left !== null && left > 0;
  const where = [w.venue, w.city].filter(Boolean).join(', ');
  const when = `${fullDate(w.date)}, ${clock12(w.time)}${w.endsOn && w.endsOn !== w.date ? ` to ${fullDate(w.endsOn)}` : ''}`;
  const soon = ended ? null : startsIn(w.date, now);
  const free = w.type === 'FREE';
  const topic = w.topic?.name.toUpperCase();
  const level = w.level ? (w.level === 'beginner' ? 'Beginners' : LEVEL_LABEL[w.level]) : '';
  const languages = w.languages.join(', ');
  const age = w.minAge ? `Ages ${w.minAge} and over` : '';
  // With no seat count there is no group tile, so the age goes in the For tile and is not lost.
  const forAge = seats === null ? age : '';
  const hasFor = !!(level || languages || forAge);
  const row1 = where ? 2 : 1;
  const row2 = 1 + (hasFor ? 1 : 0) + (seats !== null ? 1 : 0);
  const seatsLabel = left === null ? '' : left > 0 ? `${left} of ${seats} seats left` : 'Full';
  const main = bookable
    ? <div className="cr-reserve"><ReserveButton workshop={w} /></div>
    : !ended && ch.primary
      ? <WorkshopTrackedLink workshopId={w.id} method={ch.primary.kind} placement="page" category={w.topic?.name} contentType={gaWorkshopType(w)} className="button cd-btn primary cr-reserve" href={ch.primary.href} target="_blank" rel="noopener noreferrer"><ChannelIcon kind={ch.primary.kind} onGreen />{ch.primary.label}</WorkshopTrackedLink>
      : null;

  return (
    <div className="ct">
      <section className={ended ? 'ct-band ct-band-end' : 'ct-band'} aria-labelledby="ct-h1">
        <div className="ct-deco" aria-hidden="true">
          <Garland />
          <Tassel />
          <Tassel flip />
          <Tassel />
        </div>
        <div className="ct-wrap ct-hero">
          <div className="ct-hero-text">
            <p className="ct-eyebrow">{KIND[w.kind] ?? 'WORKSHOP'}{topic && <> · <span className="ct-squiggle">{topic}<svg aria-hidden="true" viewBox="0 0 80 10" preserveAspectRatio="none"><path d="M2 6 C12 1 20 9 30 5 S48 1 58 5 S72 8 78 3" /></svg></span></>}{w.city ? ` · ${w.city.toUpperCase()}` : ''}</p>
            <h1 id="ct-h1">{w.title}</h1>
            {ended && <p className="ws-ended ct-ended" role="status">This event has ended. <Link href="/workshops">See upcoming workshops</Link></p>}
            {ended && share && <div className="share-slot">{share}</div>}
            <p className="ct-lead">{w.description}</p>
          </div>
          <div className="ct-media">
            {ended && <span className="ct-stamp" aria-hidden="true">Ended</span>}
            {w.images.length
              ? <PhotoStack key={w.images.join('|')} images={w.images} title={w.title} />
              : (
                <div className="ct-stack" data-count="1">
                  <div className="ct-arch" aria-hidden="true" />
                  <div className="ct-photo ct-photo-art" data-slot="front"><span className="ct-tape" aria-hidden="true" /><ClassIllustration title={w.title} kind={artKind(w)} /></div>
                </div>
              )}
          </div>
        </div>
        {ended ? <Scallop /> : <Frieze id="ct-frieze-band" className="ct-frieze-band" />}
      </section>

      <div className="ct-wrap ct-body">
        {!ended && (
          <section className="ct-book" aria-label="Price and booking">
            <span className="ct-tape-strip" aria-hidden="true" />
            <div className="ct-price">{free ? <b>Free</b> : <><b>{money(w.pricePaise)}</b><span>per person</span></>}</div>
            {seats !== null && left !== null && (
              <div className="ct-places">
                <div className="ct-left">{seatsLabel}</div>
                {seats <= MAX_DOTS
                  ? <div className="ct-dots" role="img" aria-label={seatsLabel}>{Array.from({ length: seats }, (_, i) => <span key={i} className={i < seats - left ? 'ct-seat taken' : 'ct-seat'} />)}</div>
                  : <div className="cr-bar" role="img" aria-label={seatsLabel}><div style={{ width: `${Math.min(100, Math.round((w.booked / seats) * 100))}%` }} /></div>}
              </div>
            )}
            {main
              ? <div className="ct-actions">{main}{share && <div className="share-slot">{share}</div>}</div>
              : share && <div className="share-slot">{share}</div>}
            <p className="ct-nopay">No payment is collected on Craftofy. You reserve here, and the host confirms and takes payment.</p>
          </section>
        )}

        <section className="ct-bento ct-rise" aria-label="Workshop at a glance" data-row1={row1} data-row2={row2}>
          <div className="ct-tile ct-when">
            <div className="ct-date" aria-hidden="true"><span>{weekday(w.date)}</span><b>{d.day}</b><span>{d.month.toUpperCase()}</span></div>
            <div><span className="ct-label">WHEN</span><span className="ct-v"><time dateTime={`${w.date}T${w.time}+05:30`}>{when}</time></span>{soon && <span className="ct-s">{soon}</span>}</div>
          </div>
          {where && (
            <div className="ct-tile ct-where">
              <svg className="ct-tile-arch" aria-hidden="true" width="120" height="120" viewBox="0 0 120 120"><path d="M10 120 V60 Q10 10 60 10 Q110 10 110 60 V120" strokeWidth="6" /><path d="M30 120 V64 Q30 30 60 30 Q90 30 90 64 V120" strokeWidth="2" /></svg>
              <div className="ct-pin" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></div>
              <div className="ct-where-text"><span className="ct-label">WHERE</span><span className="ct-v">{w.venue}{w.venue && w.city ? ', ' : ''}{w.city && w.citySlug ? <Link href={`/cities/${w.citySlug}`}>{w.city}</Link> : w.city}</span><a className="ct-maps" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noopener noreferrer">Open in Maps</a></div>
            </div>
          )}
          <div className="ct-tile ct-b2 ct-host">
            <div className="ct-avatar" aria-hidden="true">{initials(w.host)}</div>
            <div className="ct-host-text">
              <span className="ct-label">YOUR HOST</span>
              <span className="ct-v ct-name">{w.hostSlug ? <Link href={`/artists/${w.hostSlug}`}>{w.host}</Link> : w.host}</span>
              <InstructorBio experience={w.experience} certifications={w.certifications} who="host" />
              {(ch.icons.length > 0 || w.hostSlug) && <span className="cd-icons">{w.hostSlug && <HostProfileLink slug={w.hostSlug} host={w.host} />}{ch.icons.map(c => <WorkshopTrackedLink key={c.kind} workshopId={w.id} method={c.kind} placement="page" category={w.topic?.name} contentType={gaWorkshopType(w)} href={c.href} aria-label={c.short} {...(c.kind === 'call' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}><ChannelIcon kind={c.kind} /></WorkshopTrackedLink>)}</span>}
            </div>
          </div>
          {hasFor && (
            <div className="ct-tile ct-b2 ct-for">
              <span className="ct-label">FOR</span>
              {level && <span className="ct-v">{level}</span>}
              {languages && <span className={level ? 'ct-s' : 'ct-v'}>{languages}</span>}
              {forAge && <span className={level || languages ? 'ct-s' : 'ct-v'}>{forAge}</span>}
            </div>
          )}
          {seats !== null && (
            <div className="ct-tile ct-b2 ct-group">
              <span className="ct-label">GROUP</span>
              <span className="ct-v">{seats} people at most</span>
              {age && <span className="ct-s">{age}</span>}
            </div>
          )}
        </section>

        {w.makes.length > 0 && (
          <section className="ct-makes ct-rise" aria-labelledby="ct-make-h">
            <h2 id="ct-make-h">What you will make</h2>
            <div className="ct-notes">
              {w.makes.map((m, i) => <div key={i} className="ct-note"><strong>{m.title}</strong>{m.text && <p>{m.text}</p>}</div>)}
            </div>
          </section>
        )}

        {(w.included.length > 0 || w.bring.length > 0) && (
          <section className="ct-lists ct-rise">
            {w.included.length > 0 && <div className="ct-arch-card"><h2>Included</h2><ul>{w.included.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {w.bring.length > 0 && <div className="ct-arch-card"><h2>What to bring</h2><ul>{w.bring.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          </section>
        )}
      </div>
      <Frieze id="ct-frieze-foot" className="ct-frieze-foot" />
    </div>
  );
}
