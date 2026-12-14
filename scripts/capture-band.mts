#!/usr/bin/env node
/**
 * Photograph a project's live band for its first paint, work row and
 * incoming link. Review the results before copying them to public/media/scenes.
 *   node scripts/capture-band.mts http://localhost:3520 ask-around /tmp/stills
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchFlight } from './lib/flight-chromium.mts';

const require = createRequire(import.meta.url);
const { stillSize }: typeof import('../src/components/work/stills.ts') = require('../src/components/work/stills.ts');
const sharp = createRequire(require.resolve('next/package.json'))('sharp');
const [base, scene, out] = process.argv.slice(2);
if (!base || !/^[a-z0-9-]+$/.test(scene ?? '') || !out) throw new Error('Expected base URL, project slug and output directory');
mkdirSync(out, { recursive: true });
const browser = await launchFlight(true);
try {
  for (const theme of ['light', 'dark']) {
    for (const shape of ['wide', 'tall', 'band', 'bandtall'] as const) {
      const { w, h } = stillSize(scene, shape);
      const viewport = { width: w / 2, height: h / 2 };
      const page = await browser.newPage({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce', colorScheme: theme });
      await page.goto(new URL('/work/' + scene, base).href);
      await page.addStyleTag({ content: `
        .band { height: 100vh !important; }
        .band-view { mask-image: none !important; }
        .band-view::after, .band-words, .nav, .band-still { visibility: hidden !important; }
        .band-canvas { transition: none !important; }
      ` });
      await page.waitForFunction((slug: string) => {
        const band = window.__band;
        return band?.state().scene === slug && band.state().drawn && band.engine.info.settled;
      }, scene, { timeout: 60000 });
      await page.evaluate(() => {
        const band = window.__band!;
        band.calm(false);
        band.engine.holdClock(8);
        band.engine.holdPace({ scale: 1, every: 1 });
        band.engine.holdLean(0);
        band.engine.touch();
      });
      await page.waitForFunction(([width, height]) => {
        const e = window.__band!.engine;
        return e.canvas.width === width && e.canvas.height === height && e.info.settled;
      }, [w, h]);
      const png = await page.locator('.band-canvas').screenshot();
      const file = join(out, [scene, shape, theme].join('-') + '.webp');
      const info = await sharp(png).webp({ quality: 90, effort: 6 }).toFile(file);
      if (info.width !== w || info.height !== h) throw new Error('Unexpected capture size for ' + file);
      console.log(file, info.size, 'bytes');
      await page.close();
    }
  }
} finally {
  await browser.close();
}
