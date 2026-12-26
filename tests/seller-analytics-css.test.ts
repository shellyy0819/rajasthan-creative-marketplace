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
});
