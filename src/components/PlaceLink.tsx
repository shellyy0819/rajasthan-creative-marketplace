'use client';
import Link from 'next/link';
import { PlaceIcon } from './PlaceIcon';
import { gaPlaceClick, type GaPlace, type GaPlaceSource } from '@/lib/ga-events';

/** A city name longer than this takes a whole line on a phone, where short ones sit two to a line (see `.lr-wide`). */
const WIDE_NAME = 12;

/**
 * One pill of a link row: the place's picture, then "<lead> in <name>" (for example "Finds & workshops in Mumbai").
 * Only "In Mumbai" shows; the lead stays in the page, clipped, for screen readers and search engines (see `.lr-lead`).
 * `bare` is for a group heading: only the name shows ("Maharashtra"), with "<lead> in" clipped in front of it.
 * `type` and `slug` say which city or state page it opens (and pick its picture; a map pin when it has none yet); `stateSlug` is a city's state.
 * A click or middle-click is sent to GA4 as `place_click` with where the link sat (`source`).
 */
export function PlaceLink({ href, lead, name, slug, type, stateSlug, source, bare }: {
  href: string; lead: string; name: string; slug: string; type: GaPlace['type']; stateSlug?: string; source: GaPlaceSource; bare?: boolean;
}) {
  const track = () => gaPlaceClick({ type, slug, name, stateSlug }, source);
  return (
    <Link href={href} className={!bare && name.length > WIDE_NAME ? 'lr-wide' : undefined} onClick={track} onAuxClick={e => { if (e.button === 1) track(); }}>
      <PlaceIcon slug={slug} />
      {bare
        ? <span className="lr-label"><span className="lr-lead">{`${lead} in `}</span>{name}</span>
        : <span className="lr-label"><span className="lr-lead">{`${lead} `}</span><span className="lr-in">in</span>{` ${name}`}</span>}
    </Link>
  );
}
