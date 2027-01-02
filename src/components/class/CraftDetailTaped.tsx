import Link from 'next/link';
import { HostProfileLink } from './HostProfileLink';
import { InstructorBio } from './InstructorBio';
import { ReserveButton } from '@/components/ReserveButton';
import { clock12, contactChannels, artKind, startsIn, KIND, fullDate, initials } from '@/lib/class-page';
import { money } from '@/lib/money';
import type { Workshop } from '@/lib/types';
import { LEVEL_LABEL } from '@/lib/workshop-support';
import { ChannelIcon } from './ChannelIcon';
import { ClassIllustration } from './ClassIllustration';
import { Deco, Frieze, Scallop, Squiggle } from './tapedParts';
import { PhotoStack } from './PhotoStack';
import { WorkshopTrackedLink } from '../WorkshopTrackedLink';
import { WorkshopOffer } from '../WorkshopOffer';
import { gaWorkshopType } from '@/lib/ga-events';
import '@/components/WorkshopListings.css';
import './ClassDetail.css';
import './CraftDetail.css';
import './CraftDetailTaped.css';
import { EndedActions } from './EndedActions'; // after the page's own stylesheets so its bar rules win
import { placeLine, venueWithoutCity } from '@/lib/place-line';

/** Seat dots up to this many seats; above it the plain bar. */
const MAX_DOTS = 24;

/**
 * The in-person listing page in the "taped haveli" design: a green band with a marigold garland, the title and the photos taped up
 * like prints, a taped booking card, a bento of facts and taped notes of what people make. Same props as CraftDetail and built only
 * from what the host entered; a part is left out when its data is missing.
 */
export function CraftDetailTaped({ w, ended, now = new Date(), share, crumbs }: { w: Workshop; ended: boolean; now?: Date; /** The breadcrumb trail, drawn on the green under the garland (the page leaves it out while an admin previews). */ crumbs?: React.ReactNode; /** The Share button, when this viewer may see it (decided by the page). */ share?: React.ReactNode }) {
  const ch = contactChannels(w);
  const seats = w.seats;
  const left = seats === null ? null : Math.max(0, seats - w.booked);
  const bookable = !ended && seats !== null && left !== null && left > 0;
  const where = placeLine(w.venue, w.city, w.cityState);
  const when = `${fullDate(w.date)}, ${clock12(w.time)}${w.endsOn && w.endsOn !== w.date ? ` to ${fullDate(w.endsOn)}` : ''}`;
  const soon = ended ? null : startsIn(w.date, now);
  const free = w.type === 'FREE';
  const topic = w.topic?.name.toUpperCase();
  const kindLabel = w.kind !== 'workshop' ? KIND[w.kind] : undefined;
  const level = w.level ? (w.level === 'beginner' ? 'Beginners' : LEVEL_LABEL[w.level]) : '';
  const languages = w.languages.join(', ');
  const age = w.minAge ? `Ages ${w.minAge} and over` : '';
  // With no seat count there is no group tile, so the age goes in the For tile and is not lost.
  const forAge = seats === null ? age : '';
  const hasFor = !!(level || languages || forAge);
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
        <Deco />
        {crumbs && <div className="ct-wrap ct-crumbs">{crumbs}</div>}
        <div className="ct-wrap ct-hero">
          <div className="ct-hero-text">
            {/* Only what the top of the page does not already say: the breadcrumb says Workshops and the WHERE tile says the city, so the eyebrow is the topic, plus the kind when it is not a plain workshop. */}
            {(kindLabel || topic) && <p className="ct-eyebrow">{kindLabel}{kindLabel && topic ? ' · ' : ''}{topic && <Squiggle>{topic}</Squiggle>}</p>}
            <h1 id="ct-h1">{w.title}</h1>
            {ended && <p className="ws-ended ct-ended" role="status">This event has ended. <Link href="/workshops">See upcoming workshops</Link></p>}
            {ended && <EndedActions w={w} share={share} />}
            <p className="ct-lead">{w.description}</p>
            {/* The place and the date, here and nowhere else on the page: the two things that decide whether someone can come. */}
            <ul className="ct-glance" aria-label="Where and when">
              {where && (
                <li className="ct-glance-where">
                  <span className="ct-glance-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></span>
                  <div><span className="ct-label">WHERE</span><span className="ct-v">{venueWithoutCity(w.venue ?? '', w.city, w.cityState)}{w.venue && w.city ? ', ' : ''}{w.city && w.citySlug ? <Link href={`/cities/${w.citySlug}`}>{w.city}</Link> : w.city}{w.city ? ', India' : ''}</span><a className="ct-maps" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noopener noreferrer">Open in Maps</a></div>
                </li>
              )}
              <li className="ct-glance-when">
                <span className="ct-glance-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg></span>
                <div><span className="ct-label">WHEN</span><span className="ct-v"><time dateTime={`${w.date}T${w.time}+05:30`}>{when}</time></span>{soon && <span className="ct-s">{soon}</span>}</div>
              </li>
            </ul>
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
            <WorkshopOffer w={w} />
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

        <section className="ct-bento ct-rise" aria-label="Workshop at a glance" data-row2={row2}>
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
