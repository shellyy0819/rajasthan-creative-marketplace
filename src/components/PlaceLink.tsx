import Link from 'next/link';
import { PlaceIcon } from './PlaceIcon';

/**
 * One pill of a link row: the place's picture, then "<lead> in <name>" (for example "Finds & workshops in Mumbai").
 * On phones only "In Mumbai" shows, so two fit on a line; the lead stays in the page for screen readers and search engines (see `.lr-lead`).
 * `slug` is the city's or the state's page address; it picks the place's own picture (a map pin when it has none yet).
 */
export function PlaceLink({ href, lead, name, slug }: { href: string; lead: string; name: string; slug: string }) {
  return (
    <Link href={href}>
      <PlaceIcon slug={slug} />
      <span className="lr-label"><span className="lr-lead">{`${lead} `}</span><span className="lr-in">in</span>{` ${name}`}</span>
    </Link>
  );
}
