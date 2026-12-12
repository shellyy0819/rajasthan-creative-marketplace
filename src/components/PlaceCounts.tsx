import type { ReactNode } from 'react';

const finds = (n: number) => `${n} ${n === 1 ? 'find' : 'finds'}`;
const workshops = (n: number) => `${n} ${n === 1 ? 'workshop' : 'workshops'}`;

/**
 * The count line under a city or state title ("36 finds" or "36 finds · 2 workshops"). With both lists on the page each count jumps to its list.
 * Nothing shows for a place with neither.
 */
export function PlaceCounts({ finds: f, workshops: w, shopId, workshopsId }: { finds: number; workshops: number; shopId: string; workshopsId: string }) {
  if (f === 0 && w === 0) return null;
  const both = f > 0 && w > 0;
  return (
    <p className="page-count">
      {f > 0 && (both ? <a href={`#${shopId}`}>{finds(f)}</a> : <span>{finds(f)}</span>)}
      {both && <span aria-hidden="true">·</span>}
      {w > 0 && (both ? <a href={`#${workshopsId}`}>{workshops(w)}</a> : <span>{workshops(w)}</span>)}
    </p>
  );
}

/** A section's title. With both lists on the page it is shown, to tell them apart; with one it stays for screen readers only, because the page title already says it. */
export function SectionTitle({ id, both, children }: { id: string; both: boolean; children: ReactNode }) {
  return both
    ? <div className="section-heading"><h2 id={id}>{children}</h2></div>
    : <h2 id={id} className="sr-only">{children}</h2>;
}
