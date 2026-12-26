/** Production pointer sweep. No held camera, clock, pace or shader.
 * NODE_PATH=... node scripts/fluid-regression.mts URL OUT [--runs 3] [--baseline] */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { coldShaders, launchFlight } from './lib/flight-chromium.mts';

const [url, out, ...args] = process.argv.slice(2);
const runs = args.includes('--runs') ? Number(args[args.indexOf('--runs') + 1]) : 1;
const { webkit } = createRequire(import.meta.url)('playwright');
const failures: string[] = [];
mkdirSync(out, { recursive: true });

function observe() {
  window.__fluid = { frames: [], tasks: [], live: 0 };
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) window.__fluid.tasks.push(e.duration);
    }).observe({ type: 'longtask', buffered: true });
  }
  function tick(t: number) {
    const log = window.__fluid;
    if (!log.live && document.documentElement.hasAttribute('data-picture')) log.live = Math.round(t);
    if (log.station && window.__flight) {
      const { scale, travelling } = window.__flight.engine.info;
      log.frames.push([log.station, t, scale, travelling]);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

for (const [engine, width, height, colorScheme] of [
  ['chromium', 1440, 900, 'light'], ['chromium', 1728, 1117, 'dark'],
  ['chromium', 390, 844, 'light'], ['webkit', 1440, 900, 'light'], ['webkit', 1440, 900, 'dark'],
] as const) for (let run = 1; run <= runs; run++) {
  const id = `${engine}-${width}-${colorScheme}-${run}`;
  const browser = engine === 'webkit' ? await webkit.launch() : await launchFlight(true);
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2,
      isMobile: width === 390, hasTouch: width === 390, colorScheme });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(observe);
    // Keep one unique shader key across the two visits.
    await page.addInitScript(coldShaders, 100000 + Math.floor(Math.random() * 8000000));
    const visit = async () => {
      await page.goto(url);
      await page.waitForFunction(() => window.__flight && window.__fluid.live, null, { timeout: 90000 });
      return page.evaluate(() => ({
        live: window.__fluid.live, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
        longMs: PerformanceObserver.supportedEntryTypes.includes('longtask')
          ? window.__fluid.tasks.reduce((sum, ms) => sum + ms, 0) : null,
      }));
    };
    const cold = await visit();
    await page.waitForTimeout(3200);
    const warm = await visit();
    await page.waitForTimeout(3200);
    for (const station of [5.6, 13.8, 19.4, 31.1]) {
      await page.evaluate(s => scrollTo(0, s * window.__flight.state().unit), station);
      await page.waitForTimeout(600);
      await page.evaluate(s => window.__fluid.station = s, station);
      const start = performance.now();
      let clicks = 0;
      while (performance.now() - start < 2000 || clicks < 5) {
        const t = performance.now() - start;
        const x = Math.round(width * (0.5 + 0.4 * Math.sin(t / 130)));
        const y = Math.round(height * (0.62 + 0.22 * Math.cos(t / 210)));
        await page.mouse.move(x, y);
        if (clicks < 5 && t >= clicks * 380 && await page.evaluate(([x, y]) =>
          !document.elementFromPoint(x, y)?.closest('a,button,input,[role],dialog'), [x, y])) {
          await page.mouse.click(x, y);
          clicks++;
        }
        assert.ok(t < 6000, `${id}: no clear water for clicks`);
      }
      await page.evaluate(() => window.__fluid.station = 0);
    }
    // A linked label must stay under the pointer that reaches for it.
    let drift = 0;
    if (width !== 390) for (const station of [8.45, 16.6]) {
      await page.mouse.move(width / 2, height * 0.9);
      await page.evaluate(s => scrollTo(0, s * window.__flight.state().unit), station);
      await page.waitForTimeout(1200);
      const links = page.locator('.fl-call[data-on] a:visible');
      for (let i = 0; i < await links.count(); i++) {
        const before = (await links.nth(i).boundingBox())!;
        await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2, { steps: 6 });
        await page.waitForTimeout(120);
        const after = (await links.nth(i).boundingBox())!;
        drift = Math.max(drift, Math.hypot(after.x - before.x, after.y - before.y));
      }
    }
    // A phone's browser bar changes only the height. The canvas keeps its size.
    let kept = true;
    if (width === 390) {
      const size = () => page.evaluate(() => [window.__flight.engine.canvas.width, window.__flight.engine.canvas.height].join());
      const before = await size();
      await page.setViewportSize({ width, height: height - 80 });
      await page.waitForTimeout(400);
      kept = await size() === before;
      await page.setViewportSize({ width, height });
    }
    const result = await page.evaluate(() => {
      const frames = window.__fluid.frames;
      const intervals = frames.slice(1).flatMap(([s, t], i) => frames[i][0] === s ? [t - frames[i][1]] : []).sort((a,b) => a-b);
      const e = window.__flight.engine;
      return { frames: frames.length, stations: new Set(frames.map(f => f[0])).size,
        drops: frames.filter(f => f[2] < 1).length, travel: frames.filter(f => f[3]).length,
        p95: intervals[Math.floor(intervals.length * 0.95)], gl: e.gl.getError(), speed: e.info.speed, lean: e.info.lean };
    });
    const row = { id, cold, warm, ...result, drift: +drift.toFixed(2), kept, errors };
    console.log(JSON.stringify(row));
    writeFileSync(join(out, `fluid-${id}.json`), JSON.stringify(row));
    if (errors.length || result.gl || result.stations !== 4 || result.drops || result.travel || drift >= 1 || !kept) failures.push(id);
  } finally {
    await browser.close();
  }
}
if (!args.includes('--baseline')) assert.deepEqual(failures, []);
