#!/usr/bin/env node
// NODE_PATH=<playwright modules> node scripts/sound-startup.mts <base URL> [chromium|webkit|firefox]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const [base, engine = 'chromium'] = process.argv.slice(2);
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
try {
  const page = await browser.newPage();
  const button = page.locator('.nav-sound');
  // Hold hydration first, then the lazy synth. The early script is served outside /_next.
  let gate = Promise.withResolvers<void>();
  await page.route('**/_next/**/*.js*', async route => {
    await gate.promise;
    await route.continue();
  });
  const running = () => page.waitForFunction(() => window.__early.state === 'running');
  const muted = async () => {
    assert.equal(await button.getAttribute('aria-checked'), 'false');
    assert.equal(await page.evaluate(() => localStorage.getItem('sound')), 'off');
    await page.waitForFunction(() => window.__early.state === 'suspended', null, { timeout: 2000 });
  };

  await page.goto(new URL('/work', base).href, { waitUntil: 'commit' });
  await button.waitFor();
  await page.waitForFunction(() => 'takeFlightAudio' in window);
  await page.keyboard.press('a');
  await page.evaluate(() => { window.__early = window['flightAudioContext']; });
  await running();
  await page.keyboard.press('b'); // Another gesture observes the running context.
  await page.keyboard.press('m');
  await muted();
  gate.resolve();
  await page.waitForFunction(() => 'flightAudioTaken' in window);
  await muted();

  gate = Promise.withResolvers<void>();
  await button.click();
  await running();
  await button.click();
  await muted();
  gate.resolve();
  await page.keyboard.press('m');
  await page.waitForFunction(() => window.__sound?.ctx === window.__early && document.documentElement.hasAttribute('data-sound-live'));
  console.log(engine, 'muted before hydration and during import, resumed the same context');
} finally {
  await browser.close();
}
