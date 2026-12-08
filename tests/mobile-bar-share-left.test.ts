import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (name: string) => readFileSync(`src/components/class/${name}.css`, 'utf8');

/** On a phone the fixed bottom bar reads Share (left), main button (right) on every workshop and class layout, the same as the ended pages. */
describe('the phone bar puts Share on the left and the main button on the right', () => {
  const cases: [string, string, string][] = [
    ['CraftDetail', '.cr-actions', 'position: fixed'],
    ['CraftDetailTaped', '.ct-actions', 'position: fixed'],
    ['ClassDetail', '.cd-aside-row', '.cd-aside { display: flex'],
  ];
  for (const [file, bar, anchor] of cases) {
    it(`${file}: Share is ordered first inside the phone bar`, () => {
      const text = css(file);
      const at = text.indexOf(anchor);
      expect(at, `${file} has no phone bar`).toBeGreaterThan(-1);
      const rule = new RegExp(`${bar.replace('.', '\\.')} \\.share-slot\\s*\\{[^}]*order:\\s*-1`);
      expect(text.slice(at)).toMatch(rule);
    });
  }
  it('the desktop rules are untouched: no ordering before the phone bar starts', () => {
    for (const [file, bar] of [['CraftDetail', '.cr-actions'], ['CraftDetailTaped', '.ct-actions'], ['ClassDetail', '.cd-aside-row']]) {
      const text = css(file);
      const firstOrder = text.search(new RegExp(`${bar.replace('.', '\\.')} \\.share-slot\\s*\\{[^}]*order:`));
      const media = text.indexOf('@media (max-width');
      expect(firstOrder).toBeGreaterThan(media);
    }
  });
});
