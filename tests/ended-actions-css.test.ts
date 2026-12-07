import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SCALE = [9, 10, 11, 12, 13, 14, 18, 22];
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const files = ['src/components/class/EndedActions.css', 'src/components/PreBookButton.css', 'src/components/MailDraftDialog.css'];

describe.each(files)('%s', file => {
  const css = strip(readFileSync(file, 'utf8'));
  it('uses only sizes from the site type scale', () => {
    const sizes = [...css.matchAll(/font(?:-size)?: (?:[\w. ]+ )?(\d+)px/g)].map(m => Number(m[1]));
    for (const s of sizes) expect(SCALE).toContain(s);
  });
  it('has no hex colour: tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('the ended page bar', () => {
  const css = strip(readFileSync('src/components/class/EndedActions.css', 'utf8')).replace(/\s+/g, ' ').trim();
  it('is fixed to the bottom at 900px and below, with room left under the page', () => {
    const phone = /@media \(max-width: 900px\) \{(.*)\}$/.exec(css)?.[1] ?? '';
    expect(phone).toContain('position: fixed');
    expect(phone).toContain('bottom: 0');
    expect(phone).toContain('body:has(.ended-actions) { padding-bottom: calc(73px + env(safe-area-inset-bottom))');
    expect(phone).toContain('.ended-actions .share-slot { order: -1; }');
  });
  it('is not fixed above 900px', () => {
    expect(css.split('@media')[0]).not.toContain('position: fixed');
  });
});

describe('the hero button', () => {
  const css = strip(readFileSync('src/components/class/EndedActions.css', 'utf8')).replace(/\s+/g, ' ');
  it('is light on green only above 900px, where the controls are in the hero', () => {
    expect(css).toContain('@media (min-width: 901px)');
    expect(css).not.toContain('761px');
  });
});

describe('the dialog', () => {
  const css = strip(readFileSync('src/components/PreBookButton.css', 'utf8')).replace(/\s+/g, ' ');
  it('is centred by the browser and becomes a bottom sheet on phones', () => {
    expect(css.split('@media')[0]).not.toMatch(/margin: auto 0 0/);
    expect(css).toMatch(/@media \(max-width: 760px\) \{[^@]*dialog\.prebook \{ margin: auto 0 0; width: 100%; max-width: none; border-radius: 12px 12px 0 0/);
  });
  it('the confirm heading and the title beat the page own h2 rules, and the title and choice card use the scale from the spec', () => {
    expect(css).toMatch(/dialog\.prebook \.dialog-head h2, dialog\.prebook \.prebook-h2 \{ margin: 0; font: 500 22px var\(--font-display\)/);
    expect(css).toMatch(/\.prebook-choice b \{ font-size: 13px;/);
  });
});
