import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const css = strip(fs.readFileSync('src/components/WorkshopListings.css', 'utf8'));
const page = fs.readFileSync('src/app/workshops/page.tsx', 'utf8');
const loading = fs.readFileSync('src/app/workshops/loading.tsx', 'utf8');
/** The body of the phone block that holds the first-screen rules. */
const phone = css.slice(css.indexOf('@media (max-width: 700px) { .ws-has-list'));

describe('/workshops on a phone shows workshops on the first screen', () => {
  it('keeps the intro once in the markup, in the header, and orders it after the list on phones only', () => {
    expect(page.match(/Planning a trip to India\?/g)).toHaveLength(1);
    expect(page).toMatch(/className=\{noneListed \? 'ws-page' : 'ws-page ws-has-list'\}/);
    expect(phone).toMatch(/\.ws-has-list > \.ws-head \{ display: contents; \}/);
    expect(phone).toMatch(/\.ws-has-list > \.ws-head > h1 \{ order: 1;/);
    expect(phone).toMatch(/\.ws-has-list > \.ws-head > \.ws-head-cta \{ order: 2;/);
    expect(phone).toMatch(/\.ws-has-list > \.ws-list-band \{ order: 3; \}/);
    expect(phone).toMatch(/\.ws-has-list > \.ws-head > p:not\(\.ws-supports\) \{ order: 4;/);
  });
  it('scopes the header rules to the page header, so a workshop card (which also has a .ws-head) is untouched', () => {
    expect(phone).not.toMatch(/\.ws-has-list \.ws-head[ >]/);
  });
  it('drops the eyebrow and turns Host a workshop into one text link that is still 44px tall', () => {
    expect(phone).toMatch(/\.ws-has-list > \.ws-head > \.eyebrow \{ display: none; \}/);
    expect(phone).toMatch(/\.ws-has-list \.ws-head-cta \.button \{[^}]*min-height: 44px;[^}]*background: none;[^}]*text-decoration: underline;/);
  });
  it('puts the search box and the Filters button on one line and hides the Search button', () => {
    expect(phone).toMatch(/\.filters\.ws-filters \{ flex-wrap: nowrap;/);
    expect(phone).toMatch(/\.filters\.ws-filters input \{ flex: 1 1 0; min-width: 0; \}/);
    expect(phone).toMatch(/\.filters\.ws-filters \.filters-submit \{ display: none; \}/);
  });
  it('draws the sheet from tokens, with 10px labels, 18px title and a 44px done button', () => {
    expect(phone).toMatch(/\.filter-sheet-backdrop \{[^}]*background: var\(--backdrop\)/);
    expect(phone).toMatch(/\.filter-sheet-panel \{[^}]*background: var\(--paper\)/);
    expect(phone).toMatch(/\.filter-sheet-head h2 \{[^}]*font: 500 18px var\(--font-display\)/);
    expect(phone).toMatch(/\.fsel-lbl \{[^}]*font: 700 10px\/1 var\(--font-sans\);[^}]*letter-spacing: 1px/);
    expect(phone).toMatch(/\.filter-sheet-done \{[^}]*height: 44px/);
    expect(phone).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
  it('leaves laptops alone: the sheet wrappers draw no box and the labels, handle and done button are hidden', () => {
    expect(css).toMatch(/\.filter-sheet, \.filter-sheet-panel, \.filter-sheet-fields, \.fsel \{ display: contents; \}/);
    expect(css).toMatch(/\.filter-sheet-backdrop, \.filter-sheet-handle, \.filter-sheet-head, \.filter-sheet-done, \.fsel-lbl, \.filters-toggle \{ display: none; \}/);
    expect(css).toMatch(/\.filters \.fsel, \.filters \.fsel select \{ margin: 0; \}/);
  });
  it('the Filters button lets go of the 36px every .filters button gets, so it stretches to the height of the search box', () => {
    expect(css).toMatch(/\.filters\.ws-filters \.filters-toggle \{[^}]*\bheight: auto;/);
  });
  it('the host and the seats left share one centred row on a laptop card', () => {
    expect(css).toMatch(/\.workshop-card \.ws-host-row \{[^}]*align-items: center;/);
  });
  it('the loading skeleton uses the same wrapper, so the page does not jump when it is replaced', () => {
    expect(loading).toMatch(/className="ws-page ws-has-list"/);
  });
});
