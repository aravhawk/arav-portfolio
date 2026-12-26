// NODE_PATH=<playwright modules> node scripts/video-retry.mts <base> [chromium|webkit]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const pw = createRequire(import.meta.url)('playwright');
const browser = await pw[process.argv[3] ?? 'chromium'].launch();
try {
  for (const path of ['/work/agent-bridge', '/']) {
    // Use the stacked home page so the film button is independent of the flight clock.
    const page = await browser.newPage({ forcedColors: 'active' });
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => localStorage.setItem('sound', 'off'));
    await page.route('**/agent-bridge-demo.mp4', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(new URL(path, process.argv[2]).href);
    const home = path === '/';
    await page.waitForSelector(home ? 'html[data-flight="off"]' : '.slab-video video[src]');
    const play = page.locator(home ? '.fl-play' : '.slab-play');
    const video = page.locator('video');
    await play.click();
    await page.waitForFunction(() => document.querySelector('video')?.error);
    if (home) await page.locator('.fl-film-close').click();
    else {
      await page.getByRole('button', { name: 'Play the video' }).waitFor();
      assert.equal(await play.getAttribute('aria-pressed'), 'false');
    }
    await play.click();
    await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0);
    assert.equal(await video.evaluate((v: HTMLVideoElement) => v.paused), false);
    console.log(path, 'recovered on the first retry');
    await page.close();
  }
} finally {
  await browser.close();
}
