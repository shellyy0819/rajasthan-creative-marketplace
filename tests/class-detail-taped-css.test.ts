import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const norm = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const raw = readFileSync('src/components/class/ClassDetailTaped.css', 'utf8');
const css = norm(raw);
const craft = norm(readFileSync('src/components/class/CraftDetailTaped.css', 'utf8'));
const rule = (src: string, selector: string) => new RegExp(`(?:^|[ }])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(src)?.[1] ?? '';

describe('the taped online class page adds only tokens and scale sizes', () => {
  it('has no hex colour literal', () => {
    expect(raw).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
  it('every font size is on the site scale (labels 10, trial 11, price 22, body 12)', () => {
    const sizes = [...css.matchAll(/font(?:-size)?: (?:\d+ )?(\d+)px/g)].map(m => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) expect([9, 10, 11, 12, 14, 18, 22]).toContain(s);
    expect(rule(css, '.ct-plan-price')).toContain('font: 600 22px var(--font-sans)');
    expect(rule(css, '.ct-tag')).toMatch(/font: 700 10px var\(--font-sans\); letter-spacing: 1px/);
    expect(rule(css, '.ct-step-n')).toContain('font: 700 12px var(--font-sans)');
    expect(css).not.toMatch(/font-family/);
  });
  it('the trial label is a taped marigold label with readable dark-green text, not an orange pill', () => {
    const t = rule(css, '.ct-trial');
    expect(t).toContain('background: var(--marigold)');
    expect(t).toContain('color: var(--garland-ink)');
    expect(t).toContain('position: absolute');
    expect(css).toContain('.ct-trial::before');
  });
});

describe('the taped online class page layout rules', () => {
  it('the online rules that must not leak onto the in-person page are scoped to .ct-online or to new class names', () => {
    for (const sel of ['.ct-host', '.ct-avatar', '.ct-host-text', '.ct-nopay', '.ct-actions', '.ct-notes', '.ct-photos']) {
      const loose = new RegExp(`(?:^|[},] )${sel.replace('.', '\\.')}(?: |,|\\{)`);
      expect(css, sel).not.toMatch(loose);
    }
  });
  it('the wide-screen bento spans live only above 760px, so the phone rules of the in-person page keep working', () => {
    const wide = /@media \(min-width: 761px\) \{([\s\S]*?)\} \}/.exec(css)?.[1] ?? '';
    expect(wide).toContain('.ct-online .ct-host { grid-column: span 6; }');
    expect(wide).toContain('.ct-online .ct-bento[data-row1="1"] .ct-where { grid-column: span 6; }');
    expect(wide).toContain('.ct-online .ct-bento[data-row2="4"] .ct-b2 { grid-column: span 3; }');
    expect(css.replace(wide, '')).not.toContain('.ct-host { grid-column: span 6; }');
  });
  it('the main button is still the fixed phone bar of the in-person page (.ct-actions), shown once', () => {
    expect(craft).toMatch(/@media \(max-width: 760px\) \{[\s\S]*\.ct-actions \{[^}]*position: fixed;/);
    expect(rule(css, '.ct-more')).not.toContain('position: fixed');
  });
  it('photos keep the 900px height cap: the wrapper does not set a width of its own there', () => {
    expect(css).toMatch(/@media \(max-width: 900px\) \{ \.ct-online \.ct-photos \{ width: auto; max-width: 100%; \} \}/);
  });
  it('reduced motion is handled by the shared rule, and the class page adds no animation of its own', () => {
    expect(craft).toMatch(/prefers-reduced-motion: reduce\) \{ \.ct \*, \.ct \*::before, \.ct \*::after \{ animation: none !important; transition: none !important; \}/);
    expect(css).not.toMatch(/animation|@keyframes|transition/);
  });
});
