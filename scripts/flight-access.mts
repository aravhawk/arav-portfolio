// Against a production build, with Playwright on NODE_PATH:
// node scripts/flight-access.mts http://127.0.0.1:3519
import assert from 'node:assert/strict';
import { launchFlight } from './lib/flight-chromium.mts';

const [base] = process.argv.slice(2);
const browser = await launchFlight(true);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => localStorage.setItem('sound', 'off'));
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  // Native focus scrolling can land on a pinned section well before the
  // focused link has appeared. Check actual Tab stops, including captions.
  for (const narrow of [false, true]) {
    if (narrow) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    await page.goto(base);
    await page.waitForSelector('html[data-picture] .flight-canvas', { timeout: 60000 });
    const expected = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-fl] :is(a[href], button, input)')]
        .filter(el => el.tabIndex >= 0 && el.getClientRects().length).length,
    );
    assert.ok(expected >= 20);
    await page.locator(narrow ? '.nav-toggle' : '.fl-rail a').last().focus();
    for (let i = 0; i < expected; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el?.closest('[data-fl]')) return null;
        return el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName;
      });
      assert.ok(label, 'Focus left the flight early at stop ' + i);
      await page.waitForFunction(() => {
        const el = document.activeElement;
        if (!el?.closest('[data-fl]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }, null, { timeout: 1200 }).catch(error => { throw new Error('Hidden focus on ' + label, { cause: error }); });
    }
    console.log(narrow ? 'Narrow, reduced motion' : 'Wide', expected, 'visible Tab stops');
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const early of [false, true]) {
    if (early) {
      // Lose the first band while its programs link, before it joins the DOM.
      await page.addInitScript(() => {
        const proto = WebGL2RenderingContext.prototype;
        const { linkProgram, deleteTexture } = proto;
        proto.linkProgram = function (program) {
          linkProgram.call(this, program);
          if (!(this.canvas instanceof HTMLCanvasElement) || !this.canvas.matches('.band-canvas')) return;
          proto.linkProgram = linkProgram;
          queueMicrotask(() => this.getExtension('WEBGL_lose_context')!.loseContext());
        };
        // Wait for disposal so the next route starts after the failed prepare.
        proto.deleteTexture = function (texture) {
          deleteTexture.call(this, texture);
          if (!this.isContextLost()) return;
          proto.deleteTexture = deleteTexture;
          window.__disposed = true;
        };
      });
    }
    await page.goto(base + '/work');
    if (early) {
      await page.waitForFunction(() => window.__disposed);
    } else {
      await page.waitForSelector('[data-band] canvas', { timeout: 60000 });
      await page.evaluate(async () => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-band] canvas')!;
        const lost = new Promise<void>(resolve => canvas.addEventListener('webglcontextlost', () => resolve(), { once: true }));
        canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
        await lost;
      });
    }
    assert.equal(await page.locator('[data-band], .band-canvas').count(), 0);
    const start = Date.now();
    await page.locator('a[href="/work/infiniview"]').first().click();
    await page.waitForURL('**/work/infiniview');
    await page.waitForSelector('[data-band] canvas', { timeout: 30000 });
    assert.equal(await page.evaluate(() => window.__band.engine.gl.isContextLost()), false);
    console.log('Fresh context on the next page in', Date.now() - start, 'ms');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
