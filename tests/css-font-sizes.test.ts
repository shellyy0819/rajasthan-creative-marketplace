import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every font size in the stylesheets comes from the site's type scale (see the rang-rajasthan-design skill).
 * The sizes below the scale were written before this test existed: KNOWN lists them per file, and the test is a ratchet.
 * A file may not get a new off-scale size or more of an old one, and when one is removed the number here must come down too.
 * The display headlines written as clamp(...) are documented in the skill and are not checked here.
 */
const SCALE = new Set(['9px', '10px', '11px', '12px', '13px', '14px', '18px', '22px']);

const KNOWN: Record<string, Record<string, number>> = {
  'src/app/globals.css': { '11.5px': 2, '12.5px': 5, '15px': 7, '16px': 8, '17px': 6, '20px': 9, '23px': 2, '24px': 3, '26px': 1, '27px': 2, '30px': 4, '36px': 2, '38px': 1, '39px': 1, '44px': 1, '48px': 2, '52px': 1, '57px': 1, '58px': 1, '64px': 1, '7px': 1, '76px': 1, '8px': 3 },
  'src/components/AdminTableControls.css': { '20px': 1 },
  'src/components/HostWorkshopStepper.css': { '16px': 3 },
  'src/components/RichTextField.css': { '16px': 1 },
  'src/components/WorkshopListings.css': { '15px': 1, '16px': 1, '32px': 1 },
  'src/components/WorkshopsEmptyState.css': { '15px': 1, '16px': 1 },
  'src/components/class/ClassDetail.css': { '16px': 1, '26px': 1 },
};

const cssFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? cssFiles(p) : e.name.endsWith('.css') ? [p.split(path.sep).join('/')] : [];
});

/** Pixel sizes written as font-size: Npx or inside the font shorthand, per file. */
function sizes(file: string): Record<string, number> {
  const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [...css.matchAll(/font-size:\s*([0-9.]+px)/g), ...css.matchAll(/(?<![\w-])font:\s*(?:(?:italic|oblique|normal|bold|[0-9]{3})\s+)*([0-9.]+px)/g)].map(m => m[1]);
  const out: Record<string, number> = {};
  for (const s of found) out[s] = (out[s] ?? 0) + 1;
  return out;
}

describe('font sizes follow the type scale', () => {
  const files = cssFiles('src');
  it('finds the stylesheets', () => expect(files).toContain('src/app/globals.css'));
  for (const file of files) {
    it(`${file}: no new size outside the scale`, () => {
      const off = Object.entries(sizes(file)).filter(([s]) => !SCALE.has(s));
      const known = KNOWN[file] ?? {};
      for (const [s, n] of off) expect(n, `${file} uses ${s} ${n} time(s); the scale is ${[...SCALE].join(', ')}`).toBeLessThanOrEqual(known[s] ?? 0);
      for (const [s, n] of Object.entries(known)) expect(sizes(file)[s] ?? 0, `${file}: ${s} was removed or reduced, lower KNOWN to match`).toBe(n);
    });
  }
  it('13px is part of the scale: form fields, lists and notes on app and admin screens', () => expect(SCALE.has('13px')).toBe(true));
});
