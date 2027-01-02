import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const raw = readFileSync('src/components/SellerAnalytics.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = raw.replace(/\s+/g, ' ');
const site = readFileSync('src/app/globals.css', 'utf8').replace(/\s+/g, ' ');
const rule = (src: string, selector: string) => new RegExp(`(?:^|[ }])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(src)?.[1] ?? '';
const SCALE = new Set([9, 10, 11, 12, 13, 14, 18, 22]);

describe('SellerAnalytics.css follows the design rules', () => {
  it('uses only sizes from the type scale', () => {
    const sizes = [...raw.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g), ...raw.matchAll(/(?<![\w-])font:\s*(?:(?:italic|normal|bold|\d{3})\s+)*(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(5);
    for (const s of sizes) expect(SCALE.has(s), `${s}px is not in the type scale`).toBe(true);
  });
  it('has no hex colours (the theme tokens only) and no rgb()', () => {
    expect(raw).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(raw).not.toMatch(/rgba?\(/);
  });
  it('names no font family: text goes through the font tokens', () => {
    expect(raw).not.toMatch(/font-family/);
    for (const m of raw.matchAll(/font:\s*([^;}]*)/g)) expect(m[1]).toMatch(/var\(--font-(sans|display)\)/);
  });
  it('uses only the 3px, 6px and 30px radii (or 50% for dots)', () => {
    const radii = [...raw.matchAll(/border-radius:\s*([^;}]*)/g)].map(m => m[1].trim());
    expect(radii.length).toBeGreaterThan(0);
    for (const r of radii) expect(['3px', '6px', '30px', '50%']).toContain(r);
  });
  it('never restyles the global select arrow', () => {
    expect(raw).not.toMatch(/appearance/);
    expect(raw).not.toMatch(/background-image/);
    expect(css).not.toMatch(/select[^{]*\{[^}]*background:/);
  });
  it('controls share the site height, border and radius; card titles are the site 18px display face', () => {
    expect(rule(css, '.an-compare select')).toMatch(/height: var\(--control-h\)/);
    expect(rule(css, '.an-compare select')).toMatch(/border: 1px solid var\(--control-border\)/);
    expect(rule(css, '.an-compare select')).toMatch(/border-radius: 3px/);
    expect(rule(css, '.an-metrics button')).toMatch(/border: 1px solid var\(--control-border\)/);
    expect(rule(css, '.an-metrics button')).toMatch(/border-radius: 3px/);
    expect(rule(site, '.workshop-card h3')).toMatch(/font: 500 18px var\(--font-display\)/);
    expect(rule(css, '.an-card h2')).toMatch(/font: 500 18px var\(--font-display\)/);
  });
  it('collapses to one column at 900px and the table scrolls inside its own wrapper', () => {
    expect(css).toMatch(/@media \(max-width: 900px\)/);
    expect(rule(css, '.an-table-wrap')).toMatch(/overflow-x: auto/);
  });
  it('colours the change with the green and danger tokens', () => {
    expect(rule(css, '.an-up')).toMatch(/color: var\(--green-d\)/);
    expect(rule(css, '.an-down')).toMatch(/color: var\(--danger\)/);
  });
  it('on a phone (up to 640px, where the six columns stop fitting) the listing table has no sideways scroll: rows become blocks, cells are named from data-label, the header row is only hidden visually', () => {
    const m = /@media \(max-width: 640px\) \{(.*?)\} @media/.exec(css)![1];
    expect(rule(m, '.an-table-wrap')).toMatch(/overflow-x: visible/);
    expect(rule(m, '.an-table-wrap table, .an-table-wrap tbody')).toMatch(/display: block/);
    expect(rule(m, '.an-table-wrap tbody tr')).toMatch(/display: grid/);
    expect(rule(m, '.an-table-wrap thead')).toMatch(/clip-path: inset\(50%\)/);
    expect(rule(m, '.an-table-wrap thead')).not.toMatch(/display: none/); // still there for screen readers
    expect(rule(m, '.an-table-wrap td[data-label]::before')).toMatch(/content: attr\(data-label\)/);
    expect(rule(m, '.an-table-wrap td[data-label]::before')).toMatch(/font-size: 10px/);
    expect(rule(m, '.an-table-wrap td[data-label]')).toMatch(/font-size: 12px/);
    expect(m).toMatch(/\.an-table-wrap td:first-child \{ grid-column: 1 \/ -1; \}/);
    // above 640px it is the real table again
    expect(rule(css, '.an-table-wrap table')).toMatch(/border-collapse: collapse/);
    expect(rule(css, '.an-table-wrap')).toMatch(/overflow-x: auto/);
  });
  it('the admin preview row: the viewing line sits in the tab row beside Compare, the link looks like a link, and a phone puts a gap above Compare', () => {
    expect(rule(css, '.an-viewing a')).toMatch(/color: var\(--green\)/);
    expect(rule(css, '.an-viewing a')).toMatch(/text-decoration: underline/);
    expect(rule(css, '.an-tabrow:has(> .an-viewing)')).toMatch(/padding: 18px 8\.5% 0/);
    expect(rule(css, '.an-tabrow > .an-viewing')).toMatch(/flex: 1 1 220px/);
    const m = /@media \(max-width: 600px\) \{(.*)$/.exec(css)![1];
    expect(rule(m, '.an-tabrow > .an-viewing')).toMatch(/flex-basis: 100%/);
    expect(rule(m, '.an-tabrow > .an-viewing + .an-compare')).toMatch(/padding: 10px 5% 0/);
  });
  it('on a phone the "Back to Users" link is padded to a tap target of at least 36px without changing the line', () => {
    const m = /@media \(max-width: 600px\) \{(.*)$/.exec(css)![1];
    const pad = /padding: (\d+)px 0/.exec(rule(m, '.an-viewing a'));
    expect(pad, 'vertical padding on the link').not.toBeNull();
    // the link text is a 12px font on a line of at least 15px; 15 + 2 x padding must reach 36
    expect(15 + 2 * Number(pad![1])).toBeGreaterThanOrEqual(36);
    expect(rule(m, '.an-viewing a')).not.toMatch(/display:\s*(inline-)?(block|flex)/); // stays an inline box, so the line's height is unchanged
  });
});
