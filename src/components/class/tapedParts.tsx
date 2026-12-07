/* The decorative pieces of the "taped haveli" band, shared by the in-person page (CraftDetailTaped) and the online class page (ClassDetailTaped). Styles are in CraftDetailTaped.css. */

/** The marigold garland: a rope with beads and a leaf, repeated across the band. Decoration, the same on every page. */
function Garland() {
  return (
    <svg className="ct-garland" width="100%" height="64">
      <defs>
        <pattern id="ct-toran" width="160" height="64" patternUnits="userSpaceOnUse">
          <path className="ct-cloth" d="M0 4 Q80 54 160 4 V64 H0 Z" />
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
export function Frieze({ id, className }: { id: string; className: string }) {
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
export function Scallop() {
  return (
    <svg className="ct-scallop" aria-hidden="true" width="100%" height="14">
      <defs>
        <pattern id="ct-scallop" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 14 A14 14 0 0 1 28 14 Z" /></pattern>
      </defs>
      <rect width="100%" height="14" fill="url(#ct-scallop)" />
    </svg>
  );
}

/** The top of the band: the garland with its three tassels. Decoration only. */
export function Deco() {
  return (
    <div className="ct-deco" aria-hidden="true">
      <Garland />
      <Tassel />
      <Tassel flip />
      <Tassel />
    </div>
  );
}

/** The topic in the eyebrow, with the hand-drawn marigold squiggle under it. */
export function Squiggle({ children }: { children: React.ReactNode }) {
  return <span className="ct-squiggle">{children}<svg aria-hidden="true" viewBox="0 0 80 10" preserveAspectRatio="none"><path d="M2 6 C12 1 20 9 30 5 S48 1 58 5 S72 8 78 3" /></svg></span>;
}
