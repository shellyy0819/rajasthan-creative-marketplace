import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const norm = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const rawSite = readFileSync('src/app/globals.css', 'utf8');
const site = norm(rawSite);
const raw = readFileSync('src/components/class/CraftDetailTaped.css', 'utf8');
const css = norm(raw);
const rule = (src: string, selector: string) => new RegExp(`(?:^|[ }])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(src)?.[1] ?? '';

describe('the taped workshop page uses the site type scale', () => {
  it('the title is the site detail-page title, and long words wrap', () => {
    const want = /font: (500 clamp\(30px, 4vw, 44px\)\/1\.1 var\(--font-display\))/.exec(rule(site, '.detail h1'))?.[1];
    expect(want).toBeTruthy();
    const h1 = rule(css, '.ct h1');
    expect(h1).toContain(want!.replace('/1.1', ' / 1.1'));
    expect(h1).toContain('letter-spacing: -1px');
    expect(h1).toContain('overflow-wrap: anywhere');
  });
  it('the lead is the 14px / 1.8 detail lead', () => {
    expect(rule(site, '.detail .lead')).toMatch(/font-size: 14px; line-height: 1\.8/);
    expect(rule(css, '.ct-lead')).toMatch(/font-size: 14px; line-height: 1\.8/);
    expect(rule(css, '.ct-lead')).toContain('overflow-wrap: anywhere');
  });
  it('section headings, note titles, price, labels and eyebrow follow the scale', () => {
    expect(rule(css, '.ct h2')).toContain('font: 500 clamp(22px, 2.4vw, 26px) / 1.2 var(--font-display)');
    expect(rule(site, '.workshop-card h3')).toMatch(/font: 500 18px var\(--font-display\)/);
    expect(rule(css, '.ct-note strong')).toContain('font: 500 18px var(--font-display)');
    expect(rule(site, '.detail .price')).toMatch(/font-size: 22px/);
    expect(rule(css, '.ct-price b')).toMatch(/font: 600 22px/);
    expect(rule(css, '.ct-label')).toMatch(/font: 700 10px var\(--font-sans\); letter-spacing: 1px/);
    expect(rule(site, '.eyebrow')).toMatch(/font-size: 9px; letter-spacing: 2px/);
    expect(rule(css, '.ct-eyebrow')).toMatch(/font-size: 9px; letter-spacing: 2px/);
  });
  it('no text is larger than the title or smaller than the 9px eyebrow', () => {
    const sizes = [...css.matchAll(/font(?:-size)?: (?:\d+ )?(\d+)px/g)].map(m => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(9);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(26);
  });
});

describe('the taped workshop page uses tokens only', () => {
  it('has no hex colour literal', () => {
    expect(raw).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
  it('the seven decoration tokens exist in light, system dark and chosen dark', () => {
    const blocks = [
      /^:root \{([\s\S]*?)\n\}/.exec(rawSite)?.[1] ?? '',
      /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{([\s\S]*?)\n {2}\}/.exec(rawSite)?.[1] ?? '',
      /\n:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/.exec(rawSite)?.[1] ?? '',
    ];
    const want: Record<string, [string, string]> = {
      '--marigold': ['#e9a23b', '#d9973a'], '--leaf': ['#7fae7a', '#6f9a6b'], '--rose': ['#c9467a', '#c0577f'], '--indigo': ['#3d52a0', '#7183c4'],
      '--haveli': ['#405746', '#2f4636'], '--haveli-ink': ['#fffdf9', '#f1ebdd'], '--haveli-soft': ['#e3ebe0', '#b9cdbd'],
    };
    blocks.forEach((b, i) => {
      expect(b.length, `block ${i}`).toBeGreaterThan(100);
      for (const [name, [light, dark]] of Object.entries(want)) expect(b, `${name} in block ${i}`).toContain(`${name}: ${i === 0 ? light : dark};`);
    });
  });
});

describe('the taped workshop page behaviour on small screens and for reduced motion', () => {
  it('turns off every animation and transition when reduced motion is asked for', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.ct \*, \.ct \*::before, \.ct \*::after \{ animation: none !important; transition: none !important; \}/);
  });
  it('on phones the bento has two columns and the main button is a fixed bottom bar like the current page', () => {
    const phone = /@media \(max-width: 760px\) \{([\s\S]*?)\} \}/.exec(css)?.[1] ?? '';
    expect(phone).toMatch(/\.ct-bento \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
    expect(phone).toMatch(/\.ct-when, \.ct-where, \.ct-host \{ grid-column: span 2; \}/);
    expect(phone).toMatch(/\.ct-actions \{[^}]*position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;[^}]*background: var\(--paper\);/);
    expect(phone).toMatch(/body:has\(\.ct-actions\) \{ padding-bottom: calc\(73px \+ env\(safe-area-inset-bottom\)\); \}/);
  });
  it('the photo stack (also the frame of the no-photo illustration) is its own stacking context, so a photo never paints over the fixed bar', () => {
    expect(rule(css, '.ct-stack')).toContain('isolation: isolate');
    const tsx = readFileSync('src/components/class/CraftDetailTaped.tsx', 'utf8');
    expect(tsx).toMatch(/<div className="ct-stack" data-count="1">[\s\S]*?className="ct-photo ct-photo-art"/);
  });
  it('a photo can be dragged sideways without stopping the page scrolling, and follows the finger without easing', () => {
    expect(css).toMatch(/\.ct-photo \{ touch-action: pan-y;/);
    expect(rule(css, '.ct-photo[data-drag="true"]')).toMatch(/transition: none;[^}]*z-index: 3;/);
    for (const [slot, deg] of [['front', '-4'], ['back', '7'], ['back2', '-8']]) {
      expect(rule(css, `.ct-photo[data-drag="true"][data-slot="${slot}"]`)).toContain(`translateX(var(--dx, 0px)) rotate(calc(${deg}deg + var(--rot, 0deg)))`);
    }
    // After the hover rules, so a dragged back photo is not held by its hover tilt.
    expect(css.indexOf('.ct-photo[data-drag="true"] {')).toBeGreaterThan(css.indexOf('.ct-photo[data-slot="back2"]:hover'));
  });
  it('on phones the photos fill the width of the page instead of the tablet height cap', () => {
    expect(css).toMatch(/@media \(max-width: 760px\) \{[^@]*\.ct-stack \{[^}]*width: 100%[^}]*max-width: min\(100%, 420px\)[^}]*height: auto/);
  });
  it('the date and place in the band use the band tokens, so dark mode follows, and the site label and value sizes', () => {
    expect(rule(css, '.ct-glance')).toMatch(/border-top:[^;]*var\(--haveli-ink\)/);
    expect(rule(css, '.ct-glance .ct-v')).toMatch(/color: var\(--haveli-ink\)/);
    expect(css).toMatch(/\.ct-glance \.ct-label, \.ct-glance \.ct-s, \.ct-glance \.ct-maps \{[^}]*color: var\(--haveli-soft\)/);
    expect(rule(css, '.ct-glance-icon')).toMatch(/border: 1px solid[^;]*var\(--haveli-ink\)/);
    expect(css).not.toMatch(/\.ct-glance[^{]*\{[^}]*font-size: (?!1[0-4]px)/); // nothing bigger than the 14px values on this page
  });
  it('photos swap in 0.7s and the stack is height-capped on tablets and phones', () => {
    expect(rule(css, '.ct-photo')).toMatch(/transition:[^;]*\.7s cubic-bezier\(\.2, \.8, \.2, 1\)/);
    expect(css).toMatch(/@media \(max-width: 900px\) \{[^@]*\.ct-stack \{[^}]*height: clamp\(220px, 42vw, 340px\)/);
  });
});

describe('the taped workshop page order on tablets and phones', () => {
  const tablet = /@media \(max-width: 900px\) \{(.*?)\} @media/.exec(css)?.[1] ?? '';
  it('the title block steps aside so the photos sit between the title and the where/when list', () => {
    expect(tablet).toMatch(/\.ct-hero-text \{ display: contents; \}/);
    expect(tablet).toMatch(/\.ct-hero \{ flex-direction: column;/);
  });
  it('photos come first, then where and when, then the description', () => {
    const order = (sel: string) => Number(new RegExp(`${sel.replace('.', '\\.')} \\{[^}]*?order: (\\d)`).exec(tablet)?.[1]);
    expect(order('.ct-media')).toBeLessThan(order('.ct-glance'));
    expect(order('.ct-glance')).toBeLessThan(order('.ct-lead'));
  });
});
