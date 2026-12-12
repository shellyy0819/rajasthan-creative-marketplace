import type { Workshop } from '@/lib/types';
import { money } from '@/lib/money';
import { formatDay } from '@/lib/format';
import { workshopSlug } from '@/lib/catalog-shared';
import { describeSchedule, isCurrent, summarizePrices } from '@/lib/workshop-listing';
import { activeDiscount, discountUntilLabel } from '@/lib/workshop-discount';
import { LEVEL_LABEL } from '@/lib/workshop-support';
import { ClassArt } from './class/ClassIllustration';
import { artKind, clock12 } from '@/lib/class-page';
import { ReserveButton } from './ReserveButton';
import './WorkshopListings.css';
import { WorkshopContact } from './WorkshopContact';
import { WorkshopTitleLink } from './WorkshopTitleLink';
import { WorkshopHost } from './WorkshopHost';
import { gaWorkshopType } from '@/lib/ga-events';
import { placeLine } from '@/lib/place-line';

/** "Mon, Wed, Fri at 6:00 pm, 60 min": if the line has to wrap, the length ("60 min") moves down as a whole instead of splitting between "60" and "min". */
function ScheduleLine({ text }: { text: string }) {
  const i = text.lastIndexOf(', ');
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i + 1)} <span className="ws-duration">{text.slice(i + 2)}</span></>;
}

/** `hideHost`: the card sits on the host's own page, so the host line (label, photo, name) would only repeat the page heading. */
export function WorkshopCard({ w, hideHost = false }: { w: Workshop; hideHost?: boolean }) {
  const { day, month } = formatDay(w.date);
  const isClass = w.kind === 'class' || w.mode === 'online';
  // An ended listing stays in the /workshops list (after the ones still on), marked Ended, with nothing to book or contact.
  const ended = !isCurrent(w);
  const bookable = !ended && !isClass && w.seats !== null;
  const left = (w.seats ?? 0) - w.booked;
  const cover = w.images[0]; // the first photo is the cover
  // A card without a photo shows the illustration for its category (yoga, crochet, painting, food, resin, or the generic one), so every card has a picture.
  const trialChip = !ended && w.freeTrial ? (w.freeTrialDays ? `${w.freeTrialDays}-day free trial` : 'Free trial') : null;
  const chip = ended ? (isClass ? 'Ended' : `Ended · ${day} ${month}`) : isClass ? `Online${w.platform ? ` · ${w.platform}` : ''}` : `${day} ${month}`;
  const price = w.prices.length ? summarizePrices(w.prices).from : w.type === 'FREE' ? 'Free' : money(w.pricePaise);
  const offer = activeDiscount(w);
  return (
    <article className={`workshop-card with-photo${ended ? ' is-ended' : ''}`}>
      <div className="tile-col">
        {cover
          ? (
            <div className="date-tile has-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cover} alt="" loading="lazy" />
            </div>
          )
          : <div className="date-tile has-photo has-art"><ClassArt title={w.title} kind={artKind(w)} /></div>}
        <span className="tile-chip">{chip}</span>
        {trialChip && <span className="tile-trial">{trialChip}</span>}
      </div>
      <div className="ws-text">
        <div className="ws-head">
          {/* Phones show the Online / date label above the title (the photo chip is for laptops); every card has a picture. */}
          <span className="ws-eyebrow">{chip}</span>
          <h3><WorkshopTitleLink href={`/workshops/${workshopSlug(w)}`} workshopId={w.id} category={w.topic?.name} contentType={gaWorkshopType(w)}>{w.title}</WorkshopTitleLink></h3>
          {isClass
            ? <p>{w.schedule ? <ScheduleLine text={describeSchedule(w.schedule)} /> : 'Online class'}{!hideHost && <><br /><WorkshopHost label="Instructor" host={w.host} slug={w.hostSlug} logo={w.hostLogo} /></>}</p>
            : <p>{placeLine(w.venue, w.city, w.cityState)} · <time dateTime={`${w.date}T${w.time}+05:30`}>{clock12(w.time)}</time>{hideHost
              ? bookable && <><br /><span className="ws-seats-inline">{`${left} seats left`}</span></>
              : <><br /><span className="ws-host-row"><WorkshopHost label="Host" host={w.host} slug={w.hostSlug} logo={w.hostLogo} />{bookable && <span className="ws-seats-inline">{`· ${left} seats left`}</span>}</span></>}</p>}
        </div>
        {(w.level || w.languages.length > 0) && (
          <p className="ws-badges">
            {w.level && <span>{LEVEL_LABEL[w.level]}</span>}
            {w.languages.length > 0 && <span>{w.languages.join(', ')}</span>}
          </p>
        )}
      </div>
      <div className="workshop-price">
        <span className="ws-price-main">
          {offer ? <b><s className="ws-price-was">{price}</s> {money(offer.paise)}</b> : <b>{price}</b>}
          {offer?.until && <span className="ws-offer-until" data-testid="workshop-offer">till {discountUntilLabel(offer.until)}</span>}
          {offer?.condition && <span className="ws-offer-condition">{offer.condition}</span>}
          {trialChip && <span className="ws-price-trial">{trialChip}</span>}
          {bookable && <span className="ws-seats">{left} seats left</span>}
        </span>
        {/* Every card shows the host's public contact icons; a workshop with seats adds Reserve spot beside them, so a class and a workshop read the same. */}
        {!ended && (
          <div className="ws-actions">
            <WorkshopContact w={w} workshopId={w.id} category={w.topic?.name} contentType={gaWorkshopType(w)} placement="card" />
            {bookable && <ReserveButton workshop={w} />}
          </div>
        )}
      </div>
    </article>
  );
}
