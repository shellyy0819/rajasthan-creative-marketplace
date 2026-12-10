import './PlaceIcon.css';

export type PlaceKind =
  // cities
  | 'hawa' | 'palace' | 'fort' | 'thread' | 'gateway' | 'caves' | 'charminar' | 'nets' | 'palm' | 'bridge' | 'hand' | 'bat' | 'grain'
  // states
  | 'dunes' | 'warli' | 'bathukamma' | 'boat' | 'tea' | 'golden' | 'taj'
  | 'pin';

/** Each city's own picture, by its page address (the city's slug): a landmark or what the city is known for. No two places share one. */
const CITY: Record<string, PlaceKind> = {
  jaipur: 'hawa',                       // Hawa Mahal
  udaipur: 'palace',                    // City Palace on the lake
  jodhpur: 'fort',                      // Mehrangarh
  bhilwara: 'thread',                   // the textile city
  mumbai: 'gateway',                    // Gateway of India
  'chhatrapati-sambhajinagar': 'caves', // Ajanta and Ellora caves
  hyderabad: 'charminar', 'hyderabad-shaikpet': 'charminar', // Charminar
  kochi: 'nets',                        // Chinese fishing nets
  puthanathani: 'palm',                 // coconut palm
  kolkata: 'bridge',                    // Howrah Bridge
  chandigarh: 'hand',                   // the Open Hand
  meerut: 'bat',                        // sports goods: the cricket bat
  mansa: 'grain',                       // wheat country
};
/** Each state's own picture, by its page address (the state's slug); none repeats a city's. */
const STATE: Record<string, PlaceKind> = {
  rajasthan: 'dunes',                   // the Thar desert
  maharashtra: 'warli',                 // Warli painting
  telangana: 'bathukamma',              // the Bathukamma flower stack
  kerala: 'boat',                       // the backwater houseboat
  'west-bengal': 'tea',                 // Darjeeling tea
  punjab: 'golden',                     // the Golden Temple
  'uttar-pradesh': 'taj',               // the Taj Mahal
};

/**
 * Which little picture a place gets. `slug` is the city's or the state's page address.
 * A place with no picture of its own yet gets a map pin: it never borrows another place's, so every picture means one place
 * (add a city or a state to the lists above with its own drawing below).
 */
export function placeIconKind(slug: string): PlaceKind {
  return CITY[slug] ?? STATE[slug] ?? 'pin';
}

const ART: Record<PlaceKind, React.ReactNode> = {
  pin: <>
    <path className="c-clay" d="M20 4c-6.600 0-11 4.600-11 10.400C9 22 20 36 20 36s11-14 11-21.600C31 8.600 26.600 4 20 4Z" />
    <circle className="c-sand" cx="20" cy="14.500" r="4.200" />
  </>,
  hawa: <>
    <rect className="c-clay" x="7" y="28" width="26" height="8" rx="1" />
    <rect className="c-clay" x="10" y="21" width="20" height="7" />
    <rect className="c-clay" x="13" y="14" width="14" height="7" />
    <path className="c-orange" d="M16 14v-3l4-6 4 6v3Z" />
    <path className="c-sand" d="M10 31h3v3h-3zM15 31h3v3h-3zM22 31h3v3h-3zM27 31h3v3h-3zM13 24h3v2h-3zM24 24h3v2h-3zM17 17h2.500v2H17zM20.500 17H23v2h-2.500z" />
  </>,
  palace: <>
    <rect className="c-clay" x="9" y="14" width="22" height="15" />
    <rect className="c-clay" x="5" y="10" width="7" height="19" />
    <rect className="c-clay" x="28" y="10" width="7" height="19" />
    <path className="c-orange" d="M5 10a3.500 3.500 0 0 1 7 0ZM28 10a3.500 3.500 0 0 1 7 0ZM15 14a5 5 0 0 1 10 0Z" />
    <path className="c-sand" d="M17 29v-6a3 3 0 0 1 6 0v6Z" />
    <rect className="c-sage" x="3" y="29" width="34" height="7" rx="2.500" />
    <path className="c-line-sand" d="M8 32.500h8M22 34h10" />
  </>,
  fort: <>
    <path className="c-clay" d="M6 34V15h4v-4h4v4h4v-4h4v4h4v-4h4v4h4v19Z" />
    <path className="c-sand" d="M17 34v-8a3 3 0 0 1 6 0v8Z" />
    <circle className="c-orange" cx="11.500" cy="23" r="1.700" />
    <circle className="c-orange" cx="28.500" cy="23" r="1.700" />
  </>,
  thread: <>
    <rect className="c-clay" x="11" y="8" width="18" height="4.500" rx="1.800" />
    <rect className="c-clay" x="11" y="27.500" width="18" height="4.500" rx="1.800" />
    <rect className="c-orange" x="13" y="12.500" width="14" height="15" />
    <path className="c-line-sand" d="M13 17l14 3.500M13 22l14 3.500" />
    <path className="c-line" d="M27 25c5 1 7 4 8 9" />
  </>,
  gateway: <>
    <rect className="c-clay" x="6" y="15" width="28" height="19" />
    <path className="c-sand" d="M14 34V24a6 6 0 0 1 12 0v10Z" />
    <rect className="c-clay" x="16" y="9" width="8" height="6" />
    <path className="c-orange" d="M15 9a5 5 0 0 1 10 0ZM6 15a3 3 0 0 1 6 0ZM28 15a3 3 0 0 1 6 0Z" />
  </>,
  caves: <>
    <path className="c-clay" d="M3 34c3-14 9-21 17-21s14 7 17 21Z" />
    <path className="c-sand" d="M10 34v-6a3 3 0 0 1 6 0v6ZM17 34v-9a3 3 0 0 1 6 0v9ZM24 34v-6a3 3 0 0 1 6 0v6Z" />
    <circle className="c-orange" cx="20" cy="11" r="2" />
  </>,
  charminar: <>
    <rect className="c-clay" x="10" y="17" width="20" height="17" />
    <rect className="c-clay" x="6" y="9" width="5" height="25" />
    <rect className="c-clay" x="29" y="9" width="5" height="25" />
    <path className="c-orange" d="M6 9a2.500 2.500 0 0 1 5 0ZM29 9a2.500 2.500 0 0 1 5 0ZM16 17a4 4 0 0 1 8 0Z" />
    <path className="c-sand" d="M16 34v-8a4 4 0 0 1 8 0v8Z" />
  </>,
  nets: <>
    <path className="c-line" d="M6 33L19 7" />
    <path className="c-sage" d="M11 19h20l-3.500 9h-13Z" />
    <path className="c-line-sand" d="M14 23.500h14M17.500 19v9M21 19v9M24.500 19v9" />
    <rect className="c-sage-d" x="3" y="32" width="34" height="4" rx="2" />
  </>,
  palm: <>
    <path className="c-clay" d="M18.500 36c1-8 1-15 3.500-23h2.500c-1.500 8-1.500 15-1.500 23Z" />
    <path className="c-green" d="M23 13c-4-5-10-5-14-1 5-1.500 9-1 14 1ZM23.500 13c4-5 10-5 14-1-5-1.500-9-1-14 1ZM23.200 12.500c-2-5 0-8 3-9-1 3-.8 6-3 9Z" />
    <circle className="c-orange" cx="22" cy="15.500" r="1.800" />
    <circle className="c-orange" cx="25.500" cy="15" r="1.500" />
  </>,
  bridge: <>
    <rect className="c-green" x="8" y="9" width="3.500" height="21" />
    <rect className="c-green" x="28.500" y="9" width="3.500" height="21" />
    <path className="c-line" d="M4 30h32M4 30C8 21 10 14 9.700 9M9.700 9C15 22 25 22 30.300 9M30.300 9C30 14 32 21 36 30" />
    <rect className="c-sage" x="3" y="32" width="34" height="4" rx="2" />
  </>,
  hand: <>
    <rect className="c-clay" x="9" y="10" width="4.500" height="14" rx="2.200" />
    <rect className="c-clay" x="14.500" y="5" width="4.500" height="19" rx="2.200" />
    <rect className="c-clay" x="20" y="5" width="4.500" height="19" rx="2.200" />
    <rect className="c-clay" x="25.500" y="10" width="4.500" height="14" rx="2.200" />
    <rect className="c-orange" x="9" y="19" width="21" height="14" rx="6" />
    <rect className="c-clay" x="29" y="22" width="7" height="4.500" rx="2.200" />
  </>,
  bat: <>
    <g transform="rotate(40 20 20)">
      <rect className="c-orange" x="18" y="3" width="4" height="12" rx="1.800" />
      <rect className="c-clay" x="14.500" y="13" width="11" height="22" rx="3" />
      <path className="c-line-sand" d="M20 17v14" />
    </g>
    <circle className="c-orange" cx="31" cy="31" r="4.500" />
    <path className="c-line-sand" d="M27.500 29c2 .5 3.500 2 4 4" />
  </>,
  grain: <>
    <path className="c-line" d="M20 36V9" />
    <ellipse className="c-clay" cx="20" cy="7" rx="2.200" ry="4" />
    {[13, 19, 25].map(y => <g key={y}>
      <ellipse className="c-clay" cx="15.500" cy={y} rx="2.200" ry="4" transform={`rotate(-30 15.500 ${y})`} />
      <ellipse className="c-clay" cx="24.500" cy={y} rx="2.200" ry="4" transform={`rotate(30 24.500 ${y})`} />
    </g>)}
  </>,
  dunes: <>
    <circle className="c-orange" cx="28" cy="13" r="6" />
    <path className="c-clay" d="M3 31c6-10 13-12 19-6 4 4 9 3 15-3v14H3Z" />
    <path className="c-sand" d="M3 37v-3c6-6 13-7 20-2 5 3 10 3 14 0v5Z" />
  </>,
  warli: <>
    <rect className="c-clay" x="5" y="5" width="30" height="30" rx="5" />
    <circle className="c-sand" cx="20" cy="12" r="2.600" />
    <path className="c-sand" d="M15 16h10l-5 7ZM15 31h10l-5-8Z" />
    <path className="c-line-sand" d="M12 14l4.500 3M28 14l-4.500 3" />
    <circle className="c-sand" cx="9.500" cy="30" r="1.100" />
    <circle className="c-sand" cx="30.500" cy="30" r="1.100" />
  </>,
  bathukamma: <>
    <rect className="c-sage" x="5" y="33" width="30" height="3" rx="1.500" />
    <ellipse className="c-orange" cx="20" cy="30" rx="15" ry="4.500" />
    <ellipse className="c-clay" cx="20" cy="25.500" rx="12" ry="4" />
    <ellipse className="c-orange" cx="20" cy="21.500" rx="9" ry="3.600" />
    <ellipse className="c-clay" cx="20" cy="17.800" rx="6.500" ry="3.200" />
    <ellipse className="c-orange" cx="20" cy="14.500" rx="4" ry="2.800" />
    <circle className="c-sand" cx="20" cy="10.500" r="2.200" />
  </>,
  boat: <>
    <path className="c-clay" d="M4 28h32l-4 7H8Z" />
    <rect className="c-sand" x="10" y="21" width="20" height="7" />
    <path className="c-orange" d="M8 21a12 8 0 0 1 24 0Z" />
    <path className="c-line" d="M15 21v7M20 21v7M25 21v7" />
  </>,
  tea: <>
    <path className="c-green" d="M20 34c-8-4-11-12-8-22 8 2 12 9 8 22Z" />
    <path className="c-sage" d="M20 34c8-4 11-12 8-22-8 2-12 9-8 22Z" />
    <path className="c-line-sand" d="M20 34V15M20 27l-5-5M20 23l5-5" />
    <path className="c-orange" d="M20 14c-2.500-3-2.500-6 0-8.500 2.500 2.500 2.500 5.500 0 8.500Z" />
  </>,
  golden: <>
    <rect className="c-sage" x="3" y="30" width="34" height="6" rx="2.500" />
    <rect className="c-clay" x="11" y="21" width="18" height="9" />
    <path className="c-orange" d="M11 21a9 9 0 0 1 18 0Z" />
    <rect className="c-orange" x="19.300" y="6" width="1.400" height="6" />
    <path className="c-sand" d="M17 30v-4a3 3 0 0 1 6 0v4Z" />
  </>,
  taj: <>
    <rect className="c-sage" x="4" y="31" width="32" height="4" rx="1" />
    <rect className="c-clay" x="12" y="19" width="16" height="12" />
    <rect className="c-sage-d" x="5" y="14" width="3.500" height="17" />
    <rect className="c-sage-d" x="31.500" y="14" width="3.500" height="17" />
    <path className="c-orange" d="M12.500 19a7.500 8 0 0 1 15 0Z" />
    <rect className="c-orange" x="19.400" y="7" width="1.200" height="5" />
    <path className="c-sand" d="M17.500 31v-6a2.500 2.500 0 0 1 5 0v6Z" />
  </>,
};

/** A small flat landmark in front of a city's or a state's name, in the stall's colours. Decorative: the name is always next to it. */
export function PlaceIcon({ slug }: { slug: string }) {
  const kind = placeIconKind(slug);
  return <svg className="place-ic" data-kind={kind} viewBox="0 0 40 40" aria-hidden="true" focusable="false">{ART[kind]}</svg>;
}
