import Link from 'next/link';
import { PlaceIcon } from './PlaceIcon';

/**
 * One pill of a link row: the place's picture, then "<lead> in <name>" (for example "Finds & workshops in Mumbai").
 * Only "In Mumbai" shows; the lead stays in the page, clipped, for screen readers and search engines (see `.lr-lead`).
 * `bare` is for a group heading: only the name shows ("Maharashtra"), with "<lead> in" clipped in front of it.
 * `slug` is the city's or the state's page address; it picks the place's own picture (a map pin when it has none yet).
 */
export function PlaceLink({ href, lead, name, slug, bare }: { href: string; lead: string; name: string; slug: string; bare?: boolean }) {
  return (
    <Link href={href}>
      <PlaceIcon slug={slug} />
      {bare
        ? <span className="lr-label"><span className="lr-lead">{`${lead} in `}</span>{name}</span>
        : <span className="lr-label"><span className="lr-lead">{`${lead} `}</span><span className="lr-in">in</span>{` ${name}`}</span>}
    </Link>
  );
}
