import path from 'node:path';
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// One static HTML document per theme (Everyday + every key of PRESETS), rendered by plain tsx.
const root = path.resolve(__dirname, '..');
const pages: Record<string, string> = JSON.parse(
  execFileSync(path.join(root, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(root, 'tsconfig.json'), '-r', path.join(__dirname, 'ignore-css.cjs'), path.join(__dirname, 'render-all.tsx')], { cwd: root, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' }),
);

const VIEWPORTS = [
  { name: 'desktop 1280x800', width: 1280, height: 800 },
  { name: 'mobile 390x844', width: 390, height: 844 },
];
// Blocks that must not move or resize when the theme changes.
const BLOCKS = { banner: '.festive-banner', header: 'header.topbar', 'hero copy': '.hero-copy', 'hero art': '.hero-art' };

type Box = { x: number; y: number; width: number; height: number };

test.describe('festive themes never shift the layout', () => {
  for (const vp of VIEWPORTS) {
    test(vp.name, async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      const boxes: Record<string, Record<string, Box>> = {};
      for (const [preset, html] of Object.entries(pages)) {
        await page.setContent(html, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        boxes[preset] = {};
        for (const [name, sel] of Object.entries(BLOCKS)) {
          const loc = page.locator(sel);
          expect(await loc.count(), `${preset}: ${name} (${sel}) must exist exactly once`).toBe(1);
          const b = (await loc.boundingBox())!;
          boxes[preset][name] = { x: b.x, y: b.y, width: b.width, height: b.height };
        }
      }
      await page.close();

      const base = boxes.everyday;
      for (const [preset, byBlock] of Object.entries(boxes)) {
        for (const name of Object.keys(BLOCKS)) {
          // Christmas is the one theme that changes the hero's layout on purpose (the 3D room fills the section behind the words); see the test below.
          if (preset === 'christmas' && (name === 'hero copy' || name === 'hero art')) continue;
          expect(byBlock[name], `${name} under "${preset}" differs from Everyday at ${vp.name}`).toEqual(base[name]);
        }
      }
    });
  }
});

// The documented exception: while Christmas is live the hero art is the 3D room, drawn behind the words and buttons. It is still decided on the
// server, before the first paint, so nothing moves after load; here we only check the new arrangement holds together.
test.describe('the Christmas hero holds together', () => {
  for (const vp of VIEWPORTS) {
    test(vp.name, async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.setContent(pages.christmas, { waitUntil: 'load' });
      const hero = (await page.locator('section.hero').boundingBox())!;
      const art = (await page.locator('.hero-art').boundingBox())!;
      const copy = (await page.locator('.hero-copy').boundingBox())!;
      expect(art.width, 'the room is as wide as the page').toBeCloseTo(vp.width, 0);
      expect(art.height, 'the room has a real height').toBeGreaterThan(300);
      expect(copy.x, 'the words start inside the page').toBeGreaterThanOrEqual(0);
      expect(copy.x + copy.width, 'the words stay inside the page').toBeLessThanOrEqual(vp.width + 1);
      if (vp.width > 900) expect(art.height, 'on wide screens the room fills the hero').toBeCloseTo(hero.height, 0);
      await page.close();
    });
  }
});
