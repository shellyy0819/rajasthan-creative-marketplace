import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The dark theme tokens are written twice in globals.css: once for the system preference
 * (@media (prefers-color-scheme: dark) :root:not([data-theme="light"])) and once for the manual switch (:root[data-theme="dark"]).
 * CSS cannot share one block between the two selectors, so this test keeps the copies identical: change both or the test fails.
 */
const raw = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first block that starts with `opener`, as name -> value. */
function block(opener: string): Map<string, string> {
  const start = raw.indexOf(opener);
  if (start < 0) throw new Error(`block not found: ${opener}`);
  let depth = 0;
  let i = raw.indexOf('{', start);
  const from = i + 1;
  for (; i < raw.length; i++) {
    if (raw[i] === '{') depth++;
    else if (raw[i] === '}' && --depth === 0) break;
  }
  const body = raw.slice(from, i);
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*((?:url\([^)]*\)|[^;])+);/g)) out.set(m[1], m[2].replace(/\s+/g, ' ').trim());
  return out;
}

const light = block(':root {');
const darkMedia = block(':root:not([data-theme="light"]) {');
const darkSwitch = block(':root[data-theme="dark"] {');

/** Tokens with no dark value on purpose: they read the same in both themes. */
const LIGHT_ONLY = [
  /^--font-display$/,                 // the font, not a colour
  /^--backdrop$/,                     // the modal scrim is near black in both themes
  /^--on-green$/,                     // text on a green fill is white in both themes
  /^--danger-solid$/,                 // the destructive fill is the same in both themes
  /^--stk-/,                          // the seasonal sticker artwork keeps its own fixed colours
];
/** Tokens that exist only in dark, because light falls back to another token or sets them later in the file. */
const DARK_ONLY = new Set(['--banner-bg' /* light: var(--banner-bg, var(--green)) */, '--chevron' /* light value is set in a later :root block */]);

describe('dark theme tokens', () => {
  it('finds the three blocks', () => {
    expect(light.size).toBeGreaterThan(40);
    expect(darkMedia.size).toBeGreaterThan(40);
  });
  it('the system-preference block and the manual-switch block hold the same tokens with the same values', () => {
    expect([...darkMedia.keys()].sort()).toEqual([...darkSwitch.keys()].sort());
    for (const [name, value] of darkMedia) expect(darkSwitch.get(name), name).toBe(value);
  });
  it('every light token has a dark value, unless it is listed as the same in both themes', () => {
    const missing = [...light.keys()].filter(n => !darkMedia.has(n) && !LIGHT_ONLY.some(r => r.test(n)));
    expect(missing, `add a dark value for these tokens (or list them in LIGHT_ONLY with a reason): ${missing.join(', ')}`).toEqual([]);
  });
  it('the exceptions are real: every LIGHT_ONLY pattern matches a light token that really has no dark value', () => {
    for (const r of LIGHT_ONLY) {
      const hits = [...light.keys()].filter(n => r.test(n));
      expect(hits.length, `${r} matches no light token: remove it from LIGHT_ONLY`).toBeGreaterThan(0);
      for (const n of hits) expect(darkMedia.has(n), `${n} now has a dark value: remove it from LIGHT_ONLY`).toBe(false);
    }
  });
  it('a token defined only in dark is listed, so nobody adds one by accident', () => {
    const extra = [...darkMedia.keys()].filter(n => !light.has(n) && !DARK_ONLY.has(n));
    expect(extra, `these tokens exist only in dark: ${extra.join(', ')}`).toEqual([]);
  });
});
