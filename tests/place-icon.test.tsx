import fs from 'node:fs';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));

import { PlaceIcon, placeIconKind } from '@/components/PlaceIcon';
import { PlaceLink } from '@/components/PlaceLink';

const CITIES: [string, string][] = [
  ['jaipur', 'hawa'], ['udaipur', 'palace'], ['jodhpur', 'fort'], ['bhilwara', 'thread'], ['mumbai', 'gateway'], ['chhatrapati-sambhajinagar', 'caves'],
  ['hyderabad-shaikpet', 'charminar'], ['kochi', 'nets'], ['puthanathani', 'palm'], ['kolkata', 'bridge'], ['chandigarh', 'hand'], ['meerut', 'bat'], ['mansa', 'grain'],
];
const STATES: [string, string][] = [
  ['rajasthan', 'dunes'], ['maharashtra', 'warli'], ['telangana', 'bathukamma'], ['kerala', 'boat'], ['west-bengal', 'tea'], ['punjab', 'golden'], ['uttar-pradesh', 'taj'],
];

describe('placeIconKind', () => {
  it.each(CITIES)('city %s gets its own %s picture', (slug, kind) => expect(placeIconKind(slug)).toBe(kind));
  it.each(STATES)('state %s gets its own %s picture', (slug, kind) => expect(placeIconKind(slug)).toBe(kind));
  it('no two places share a picture: every city and every state is different (Rajasthan is not Jodhpur\'s fort, Maharashtra is not Mumbai\'s gateway)', () => {
    const kinds = [...CITIES, ...STATES].map(([slug]) => placeIconKind(slug));
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(kinds).not.toContain('pin');
  });
  it('a place with no picture of its own yet gets the map pin: it never borrows another place\'s', () => {
    expect(placeIconKind('ajmer')).toBe('pin');
    expect(placeIconKind('pune')).toBe('pin');
    expect(placeIconKind('somewhere')).toBe('pin');
    expect(placeIconKind('')).toBe('pin');
  });
  it('a namesake city is not the original (Udaipur, Tripura is not the Udaipur palace)', () => {
    expect(placeIconKind('udaipur-tripura')).toBe('pin');
  });
});

describe('PlaceIcon', () => {
  it('is a decorative svg (hidden from screen readers) of the right kind', () => {
    expect(renderToStaticMarkup(<PlaceIcon slug="mumbai" />)).toMatch(/<svg class="place-ic" data-kind="gateway"[^>]*aria-hidden="true"/);
  });
  it('draws every kind from the stall\'s colour classes only: no hard-coded colours, fonts or inline styles', () => {
    const src = fs.readFileSync('src/components/PlaceIcon.tsx', 'utf8');
    const kinds = [...src.matchAll(/^  (\w+): <>/gm)].map(m => m[1]);
    expect(kinds.length).toBe(21); // 13 cities, 7 states and the pin
    expect(new Set(kinds).size).toBe(21);
    const css = fs.readFileSync('src/components/PlaceIcon.css', 'utf8');
    for (const slug of [...CITIES, ...STATES].map(([x]) => x).concat('nowhere')) {
      const h = renderToStaticMarkup(<PlaceIcon slug={slug} />);
      expect(h).not.toMatch(/fill="#|stroke="#|style=|font/i);
      for (const cls of new Set([...h.matchAll(/class="(c-[\w-]+)"/g)].map(m => m[1]))) expect(css, `${slug}: .${cls}`).toContain(`.place-ic .${cls}`);
    }
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i); // tokens only, so dark mode follows
  });
});

describe('PlaceLink', () => {
  it('is the picture, then the full label; the lead has its own span so phones can show only "In Mumbai"', () => {
    const h = renderToStaticMarkup(<PlaceLink href="/cities/mumbai" lead="Finds & workshops" name="Mumbai" slug="mumbai" type="city" source="home" />);
    expect(h).toContain('href="/cities/mumbai"');
    expect(h).toMatch(/^<a [^>]*><svg [^>]*data-kind="gateway"/);
    expect(h).toContain('<span class="lr-lead">Finds &amp; workshops </span><span class="lr-in">in</span> Mumbai');
    expect(h.replace(/<[^>]+>/g, '')).toBe('Finds &amp; workshops in Mumbai'); // the whole phrase is in the text for screen readers and search engines
  });
  it('marks a long city name so a phone gives it a whole line; short names and state headings are left alone', () => {
    const pill = (name: string, bare = false) => renderToStaticMarkup(<PlaceLink href="/x" lead="Finds" name={name} slug="mumbai" type="city" source="home" bare={bare} />);
    expect(pill('Chhatrapati Sambhajinagar')).toMatch(/^<a [^>]*class="lr-wide"/);
    expect(pill('Hyderabad Shaikpet')).toMatch(/class="lr-wide"/);
    expect(pill('Puthanathani')).not.toContain('lr-wide');   // 12 letters still fit half a line at 360px
    expect(pill('Mumbai')).not.toContain('lr-wide');
    expect(pill('Chhatrapati Sambhajinagar', true)).not.toContain('lr-wide');
  });
  it('as a group heading only the name shows, with "<lead> in" clipped in front of it', () => {
    const h = renderToStaticMarkup(<PlaceLink href="/states/maharashtra" lead="Finds & workshops" name="Maharashtra" slug="maharashtra" type="state" source="home" bare />);
    expect(h).toContain('<span class="lr-lead">Finds &amp; workshops in </span>Maharashtra');
    expect(h).not.toContain('lr-in');
    expect(h).toMatch(/data-kind="warli"/);
  });
});

describe('the pill label (source contract)', () => {
  const css = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\s+/g, ' ');
  it('the lead is clipped at every width, never display: none, and "in" is capitalised so a pill reads "In Mumbai"', () => {
    const lead = /\.lr-lead \{([^}]*)\}/.exec(css);
    expect(lead, 'the .lr-lead rule').toBeTruthy();
    expect(lead![1]).toContain('clip: rect(0 0 0 0)');
    expect(lead![1]).not.toContain('display: none');
    expect(/\.lr-in \{([^}]*)\}/.exec(css)![1]).toContain('text-transform: capitalize');
  });
  it('the pill keeps a gap between the picture and the label, and is positioned for the clipped lead', () => {
    const rule = /\.link-row a \{([^}]*)\}/.exec(css)![1];
    expect(rule).toContain('gap: 8px');
    expect(rule).toContain('position: relative');
    expect(/\.place-group-title a \{([^}]*)\}/.exec(css)![1]).toContain('position: relative');
  });
  it('the state heading uses sizes from the type scale (12px, bold)', () => {
    const rule = /\.place-group-title \{([^}]*)\}/.exec(css)![1];
    expect(rule).toContain('font-size: 12px');
    expect(rule).toContain('font-weight: 700');
  });
});
