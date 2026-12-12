import Link from 'next/link';
import { HostProfileLink } from './HostProfileLink';
import { InstructorBio } from './InstructorBio';
import { contactChannels, describeNext, artKind, nextSession, upcomingSessions, weekday, fullDate, initials, type Channel } from '@/lib/class-page';
import { formatDay } from '@/lib/format';
import { describeSchedule } from '@/lib/workshop-listing';
import { money } from '@/lib/money';
import type { Workshop } from '@/lib/types';
import { LEVEL_LABEL } from '@/lib/workshop-support';
import { ChannelIcon } from './ChannelIcon';
import { ClassIllustration } from './ClassIllustration';
import { Deco, Frieze, Scallop, Squiggle } from './tapedParts';
import { PhotoStack } from './PhotoStack';
import { PhotoButton } from '../PhotoButton';
import { WorkshopTrackedLink } from '../WorkshopTrackedLink';
import { WorkshopOffer } from '../WorkshopOffer';
import { gaWorkshopType } from '@/lib/ga-events';
import '@/components/WorkshopListings.css';
import './ClassDetail.css';
import './CraftDetail.css';
import './CraftDetailTaped.css';
import './ClassDetailTaped.css';
import { EndedActions } from './EndedActions'; // after the page's own stylesheets so its bar rules win
import { placeLine, venueWithoutCity } from '@/lib/place-line';

function Button({ c, outline, w, primary }: { c: Channel; outline?: boolean; w: Workshop; primary?: boolean }) {
  return (
    <WorkshopTrackedLink workshopId={w.id} method={c.kind} placement="page" category={w.topic?.name} contentType={gaWorkshopType(w)} className={`button cd-btn${outline ? '' : ' primary'}${primary ? ' cr-reserve' : ''}`} href={c.href} {...(c.kind === 'call' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}><ChannelIcon kind={c.kind} onGreen={!outline} />{c.label}</WorkshopTrackedLink>
  );
}

/**
 * The online class page in the "taped haveli" design: the same look as the in-person page (CraftDetailTaped), built from the same fields
 * as ClassDetail: a green band with the title and the photos taped up, a taped contact card, a bento of facts, the upcoming classes,
 * the plans and how to join. A part is left out when its data is missing, and nothing is invented.
 */
export function ClassDetailTaped({ w, ended, now = new Date(), hostPhoto, share, crumbs }: { w: Workshop; ended: boolean; now?: Date; /** The seller's profile photo (https), when the class is linked to a seller who has one. */ hostPhoto?: string; /** The Share button, when this viewer may see it (decided by the page). */ share?: React.ReactNode; /** The breadcrumb trail, drawn on the green under the garland (the page leaves it out while an admin previews). */ crumbs?: React.ReactNode }) {
  const ch = contactChannels(w);
  const next = ended ? null : nextSession(w, now);
  // The main button (and any outline buttons) already carry their channel; the icon row lists only the others, so nothing shows twice.
  const shown = new Set([ch.primary?.kind, ...ch.secondary.map(c => c.kind)].filter(Boolean));
  const icons = ended ? ch.icons : ch.icons.filter(c => !shown.has(c.kind));
  const upcoming = !ended && w.schedule ? upcomingSessions(w, now) : [];
  const free = !w.prices.length && w.type === 'FREE';
  // A free class has nothing to try first, and an ended one no longer offers it.
  const trial = !ended && !free && w.freeTrial ? (w.freeTrialDays ? `${w.freeTrialDays}-day free trial` : 'Free trial') : null;
  const topic = w.topic?.name.toUpperCase();
  const card = !ended && !!ch.primary;
  const cheapest = w.prices.length ? Math.min(...w.prices.map(p => p.amountPaise)) : null;
  // One price summary: the card carries it, and a live class with no contact channel (so no card) shows it as a tile instead.
  const summary = free ? 'Free' : cheapest !== null ? (cheapest === 0 ? 'Free' : `From ${money(cheapest)}`) : money(w.pricePaise);
  const perClassWord = !free && cheapest === null ? 'a class' : '';
  const level = w.level ? (w.level === 'beginner' ? 'Beginners' : LEVEL_LABEL[w.level]) : '';
  const languages = w.languages.join(', ');
  const live = `Live on ${w.platform ?? 'video call'}`;
  const where = w.mode !== 'online' ? placeLine(w.venue, w.city, w.cityState) : '';
  const starts = w.endsOn && w.endsOn !== w.date ? `${fullDate(w.date)} to ${fullDate(w.endsOn)}` : w.endsOn ? fullDate(w.date) : `From ${fullDate(w.date)}`;
  const perClass = (amount: number, sessions: number | null) => (sessions && sessions > 1 && amount > 0 ? `${sessions} sessions · about ${money(Math.round(amount / sessions))} a class` : sessions ? `${sessions} ${sessions === 1 ? 'session' : 'sessions'}` : '');
  // The small tiles under the instructor: each only when its data exists; the grid spreads the ones that are there (data-row2 is how many).
  const small = [
    !!(level || languages),
    !!w.schedule,
    true,
    !card && !ended,
  ].filter(Boolean).length;
  const nd = next ? formatDay(next.date) : null;

  return (
    <div className="ct ct-online">
      <section className={ended ? 'ct-band ct-band-end' : 'ct-band'} aria-labelledby="ct-h1">
        <Deco />
        {crumbs && <div className="ct-wrap ct-crumbs">{crumbs}</div>}
        <div className="ct-wrap ct-hero">
          <div className="ct-hero-text">
            <p className="ct-eyebrow">ONLINE CLASS{topic && <> · <Squiggle>{topic}</Squiggle></>}</p>
            <h1 id="ct-h1">{w.title}</h1>
            {ended && <p className="ws-ended ct-ended" role="status">This class has ended. <Link href="/workshops">See upcoming workshops</Link></p>}
            {ended ? <EndedActions w={w} share={share} /> : !card && share && <div className="share-slot">{share}</div>}
            <p className="ct-lead">{w.description}</p>
          </div>
          <div className="ct-media">
            {ended && <span className="ct-stamp" aria-hidden="true">Ended</span>}
            <div className="ct-photos">
              {w.images.length
                ? <PhotoStack key={w.images.join('|')} images={w.images} title={w.title} />
                : (
                  <div className="ct-stack" data-count="1">
                    <div className="ct-arch" aria-hidden="true" />
                    <div className="ct-photo ct-photo-art" data-slot="front"><span className="ct-tape" aria-hidden="true" /><ClassIllustration title={w.title} kind={artKind(w)} /></div>
                  </div>
                )}
              {trial && <span className="ct-trial">{trial}</span>}
            </div>
          </div>
        </div>
        {ended ? <Scallop /> : <Frieze id="ct-frieze-band" className="ct-frieze-band" />}
      </section>

      <div className="ct-wrap ct-body">
        {card && ch.primary && (
          <section className="ct-book" aria-label="Price and contact">
            <span className="ct-tape-strip" aria-hidden="true" />
            <div className="ct-price"><b>{summary}</b>{perClassWord && <span>{perClassWord}</span>}</div>
            <WorkshopOffer w={w} />
            <div className="ct-actions">
              <Button c={ch.primary} w={w} primary />
              {share && <div className="share-slot">{share}</div>}
            </div>
            {ch.secondary.length > 0 && <div className="ct-more">{ch.secondary.map(c => <Button key={c.kind} c={c} outline w={w} />)}</div>}
            {!free && <p className="ct-nopay">You pay the instructor directly. Craftofy collects no payment.</p>}
          </section>
        )}

        <section className="ct-bento ct-rise" aria-label="Class at a glance" data-row1={next ? 2 : 1} data-row2={small}>
          {next && nd && (
            <div className="ct-tile ct-when">
              <div className="ct-date" aria-hidden="true"><span>{weekday(next.date)}</span><b>{nd.day}</b><span>{nd.month.toUpperCase()}</span></div>
              <div><span className="ct-label">NEXT CLASS</span><span className="ct-v">{describeNext(next, now)}</span></div>
            </div>
          )}
          <div className="ct-tile ct-where">
            <svg className="ct-tile-arch" aria-hidden="true" width="120" height="120" viewBox="0 0 120 120"><path d="M10 120 V60 Q10 10 60 10 Q110 10 110 60 V120" strokeWidth="6" /><path d="M30 120 V64 Q30 30 60 30 Q90 30 90 64 V120" strokeWidth="2" /></svg>
            <div className="ct-pin" aria-hidden="true">
              {where
                ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
                : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="14" height="12" rx="3" /><path d="M16 10l6-3v10l-6-3z" /></svg>}
            </div>
            <div className="ct-where-text">
              <span className="ct-label">WHERE</span>
              <span className="ct-v">{where ? <>{venueWithoutCity(w.venue ?? '', w.city, w.cityState)}{w.venue && w.city ? ', ' : ''}{w.city && w.citySlug ? <Link href={`/cities/${w.citySlug}`}>{w.city}</Link> : w.city}{w.city ? ', India' : ''}</> : live}</span>
              {where
                ? <><a className="ct-maps" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noopener noreferrer">Open in Maps</a>{w.mode === 'hybrid' && <span className="ct-s">Also live on {w.platform ?? 'video call'}</span>}</>
                : <span className="ct-s">The meeting link is sent to you privately.</span>}
            </div>
          </div>
          <div className="ct-tile ct-host">
            <div className="ct-avatar" {...(hostPhoto ? {} : { 'aria-hidden': true })}>{hostPhoto ? <PhotoButton images={[hostPhoto]} label={w.host}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={hostPhoto} alt="" referrerPolicy="no-referrer" /></PhotoButton> : initials(w.host)}</div>
            <div className="ct-host-text">
              <span className="ct-label">YOUR INSTRUCTOR</span>
              <span className="ct-v ct-name">{w.hostSlug ? <Link href={`/artists/${w.hostSlug}`}>{w.host}</Link> : w.host}</span>
              <InstructorBio experience={w.experience} certifications={w.certifications} who="instructor" />
              {(icons.length > 0 || w.hostSlug) && <span className="cd-icons">{w.hostSlug && <HostProfileLink slug={w.hostSlug} host={w.host} />}{icons.map(c => <WorkshopTrackedLink key={c.kind} workshopId={w.id} method={c.kind} placement="page" category={w.topic?.name} contentType={gaWorkshopType(w)} href={c.href} aria-label={c.short} {...(c.kind === 'call' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}><ChannelIcon kind={c.kind} /></WorkshopTrackedLink>)}</span>}
            </div>
          </div>
          {(level || languages) && (
            <div className="ct-tile ct-b2 ct-for">
              <span className="ct-label">FOR</span>
              {level && <span className="ct-v">{level}</span>}
              {languages && <span className={level ? 'ct-s' : 'ct-v'}>{languages}</span>}
            </div>
          )}
          {w.schedule && (
            <div className="ct-tile ct-b2 ct-fact">
              <span className="ct-label">EACH CLASS</span>
              <span className="ct-v">{w.schedule.durationMin} minutes</span>
            </div>
          )}
          <div className="ct-tile ct-b2 ct-fact">
            <span className="ct-label">STARTS</span>
            <span className="ct-v">{starts}</span>
          </div>
          {!card && !ended && (
            <div className="ct-tile ct-b2 ct-fact">
              <span className="ct-label">PRICE</span>
              <span className="ct-v">{summary}</span>
              {perClassWord && <span className="ct-s">{perClassWord}</span>}
            </div>
          )}
        </section>

        {upcoming.length > 0 && (
          <section className="ct-sec ct-rise" aria-labelledby="ct-up-h">
            <h2 id="ct-up-h">Upcoming classes</h2>
            <p className="ct-sec-note">{w.schedule ? `${describeSchedule(w.schedule)}. ` : ''}Times are India time (IST).</p>
            <ol className="ct-notes ct-up">
              {upcoming.map(u => (
                <li key={u.date} className={`ct-note ct-session${u.first ? ' ct-session-first' : ''}`}>
                  <span className="ct-tag">{u.tag}</span>
                  <span className="ct-session-body">
                    <span className="ct-date" aria-hidden="true"><span>{u.dow}</span><b>{u.dom}</b><span>{u.month.toUpperCase()}</span></span>
                    <span className="ct-session-text"><strong>{u.dayName}</strong><span className="ct-s">{u.time} IST</span></span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {free ? (
          <section className="ct-sec ct-rise" aria-labelledby="ct-price-h">
            <h2 id="ct-price-h">Price</h2>
            <div className="ct-notes">
              <div className="ct-note"><strong>Free</strong><p>Every class is free. There is nothing to pay.</p></div>
            </div>
          </section>
        ) : (
          <section className="ct-sec ct-rise" aria-labelledby="ct-plans-h">
            <h2 id="ct-plans-h">Plans</h2>
            {!card && <p className="ct-sec-note">You pay the instructor directly. Craftofy collects no payment.</p>}
            <WorkshopOffer w={w} />
            <div className="ct-notes">
              {!w.prices.length && <div className="ct-note"><strong>Per class</strong><span className="ct-plan-price">{money(w.pricePaise)}</span></div>}
              {w.prices.map(p => (
                <div key={p.label} className="ct-note">
                  <strong>{p.label}</strong>
                  <span className="ct-plan-price">{p.amountPaise === 0 ? 'Free' : money(p.amountPaise)}</span>
                  {perClass(p.amountPaise, p.sessions) && <p>{perClass(p.amountPaise, p.sessions)}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {card && ch.primary && (
          <section className="ct-sec ct-rise" aria-labelledby="ct-join-h">
            <h2 id="ct-join-h">How to join</h2>
            <ol className="ct-notes ct-steps">
              <li className="ct-note"><b className="ct-step-n">1</b><strong>Contact the host</strong><p>Use {ch.primary.kind === 'whatsapp' ? 'WhatsApp' : ch.primary.kind === 'call' ? 'the phone number' : ch.primary.short} and pick your start day.</p></li>
              <li className="ct-note"><b className="ct-step-n">2</b><strong>Get the {w.platform ?? 'meeting'} link</strong><p>The meeting link is sent to you privately, never posted here.</p></li>
              {trial && <li className="ct-note"><b className="ct-step-n">3</b><strong>Try the free class</strong><p>Join, then choose a plan only if you like it.</p></li>}
            </ol>
          </section>
        )}
      </div>
      <Frieze id="ct-frieze-foot" className="ct-frieze-foot" />
    </div>
  );
}
