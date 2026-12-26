// NODE_PATH=<playwright modules> node scripts/flight-fallback.mts <production URL>
import assert from 'node:assert/strict';
import { launchFlight } from './lib/flight-chromium.mts';

const browser = await launchFlight(true);
try {
  for (const stall of ['scripts', 'workers']) {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.clock.install();
    const scripts = Promise.withResolvers<void>();
    if (stall === 'scripts') await page.route('**/*.js*', async route => {
      await scripts.promise;
      await route.continue();
    });
    else await page.addInitScript(() => {
      Worker.prototype.postMessage = () => { document.documentElement.dataset.workerWaiting = ''; };
    });
    await page.goto(process.argv[2], { waitUntil: 'commit' });
    const project = page.locator('main .beat-link').first();
    await project.waitFor({ state: 'attached' });
    if (stall === 'workers') await page.waitForSelector('html[data-worker-waiting]');
    assert.ok(await page.locator('html[data-load]').count(), stall);
    assert.equal(await page.getByRole('heading', { level: 1, name: 'Arav Jain' }).count(), 1, stall);

    await page.clock.fastForward(10000);
    if (stall === 'workers') {
      // The script arrived. Only the renderer's own deadline may release it now.
      assert.equal(await page.locator('html[data-load]').count(), 1);
      await page.clock.fastForward(15000);
    }
    assert.equal(await page.locator('html[data-load]').count(), 0, stall);
    await project.click({ trial: true, timeout: 2000 });
    assert.ok(await project.evaluate((a: HTMLElement) => a.checkVisibility({ opacityProperty: true })), stall);
    if (stall === 'scripts') {
      // A late pageshow must not scroll the reader away from their focused link.
      await project.focus();
      scripts.resolve();
      await page.waitForLoadState('load');
      await page.waitForSelector('html[data-js]');
      assert.ok(await project.evaluate((a: HTMLElement) =>
        document.activeElement === a && a.getBoundingClientRect().top < innerHeight), stall);
    } else {
      // Let the driver's pending work settle after the renderer deadline.
      await page.clock.runFor(1000);
      assert.equal(page.workers().length, 0, 'stalled flight workers outlived the fallback');
    }
    await page.close();
  }

  // Inner pages share one startup promise. A silent worker must not strand the next route on its still.
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (job) {
      if (!job?.initial) return post.call(this, job);
      Worker.prototype.postMessage = post;
      document.documentElement.dataset.bedWaiting = '';
    };
  });
  await page.goto(process.argv[2] + '/work');
  await page.waitForSelector('html[data-bed-waiting]');
  await page.clock.fastForward(15000);
  await page.clock.runFor(1000);
  assert.equal(page.workers().length, 0, 'stalled band worker outlived the fallback');
  await page.locator('a[href="/work/infiniview"]').first().click();
  await page.waitForURL('**/work/infiniview');
  await page.waitForSelector('[data-band] canvas');
  await page.close();
} finally {
  await browser.close();
}
