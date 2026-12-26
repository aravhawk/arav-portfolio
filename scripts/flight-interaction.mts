#!/usr/bin/env node
/**
 * Exercise real pointer events against the production shaders. Hold the
 * camera and simulation fixed for the pixel comparison so moving grain,
 * lighting and near-field waves cannot masquerade as a distant ripple.
 *   NODE_PATH=<playwright modules> node scripts/flight-interaction.mts <base URL>
 */
import assert from 'node:assert/strict';
import { launchFlight } from './lib/flight-chromium.mts';

const [url] = process.argv.slice(2);
const browser = await launchFlight(true);
try {
  // The dam already has all three channels. Follow one full surge and
  // check that switching profiles kept the original riverbed textures.
  {
    // At 800px high the 82svh band ends on a whole scroll pixel.
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(new URL('/work/cc-switch', url).href);
    await page.waitForSelector('[data-band="on"] .band-canvas');
    const bed = await page.evaluateHandle(() => window.__band.engine.bedA);
    await page.getByRole('radio', { name: 'kimi' }).click();
    await page.waitForFunction(() => window.__band.engine.surge[1] === 1);
    assert.ok(await page.evaluate(original => window.__band.engine.bedA === original, bed), 'profile switch replaced the bed');

    // Stop exactly at the viewport edge, then bring one pixel back into view.
    const samples = await page.evaluate(async () => {
      const band = document.querySelector('.band-view')!;
      const engine = window.__band.engine;
      const tick = () => new Promise(requestAnimationFrame);
      const sample = async (pixels: number) => {
        scrollBy(0, band.getBoundingClientRect().bottom - pixels);
        await tick();
        await tick();
        engine.frameLog = [];
        for (let i = 0; i < 10; i++) await tick();
        return { bottom: band.getBoundingClientRect().bottom, frames: engine.frameLog.length };
      };
      return [await sample(0), await sample(1)];
    });
    console.log('band visibility', samples);
    assert.deepEqual(samples[0], { bottom: 0, frames: 0 });
    assert.equal(samples[1].bottom, 1);
    assert.ok(samples[1].frames > 0, 'band did not resume');
    await page.close();
  }

  for (const mobile of [false, true]) for (const colorScheme of ['light', 'dark']) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2, colorScheme, hasTouch: mobile, isMobile: mobile });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__flight && document.documentElement.dataset.picture !== undefined, null, { timeout: 90000 });
    await page.evaluate(() => {
      const f = window.__flight;
      f.holdEntrance(8);
      f.engine.holdClock(8);
      f.engine.holdPace({ scale: 1, every: 1 });
      scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.waitForFunction(() => window.__flight.engine.lastArgs?.at.rest);
    await page.waitForTimeout(1500);
    const { x, y } = await page.evaluate(() => {
      const e = window.__flight.engine;
      const { cam } = e.lastArgs;
      const horizon = 0.5 + cam.f[2] / (2 * cam.u[2] * cam.tan);
      // Isolate only the input response. The event listeners and program
      // selected by the page remain in charge of hits and shading.
      e.holdClock(null);
      e.frame = () => {};
      e.viewFrom = () => cam;
      return { x: Math.round(innerWidth * 0.64), y: Math.round(innerHeight * horizon + 14) };
    });
    const press = () => mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    await press();
    const result = await page.evaluate(({ x, y }) => {
      const e = window.__flight.engine;
      const gl = e.gl as WebGL2RenderingContext;
      const a = e.lastArgs;
      const { cam, aspect, at } = a;
      const { width, height } = e.canvas;
      const read = () => {
        // Two passes settle the previous frame's glow.
        for (let n = 0; n < 3; n++) e.draw(cam, aspect, at);
        const rgb = new Uint8Array(width * height * 4);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
        return rgb;
      };
      const active = e.ptr.active;
      e.time += 0.15;
      const wet = read();
      const count = e.response.sample(e.time);
      const [wx, wy] = e.response.waves;
      const distance = Math.hypot(wx - cam.pos[0], wy - cam.pos[1]);
      const outside = wy > e.simTop + e.simH * e.simCell() || wx < 0 || wx > e.fieldW;
      const expired = e.response.sample(e.time + 2);
      const dry = read();
      // An integral number of film-grain cycles later, with no input,
      // the wind must still move the water outside the rolling grid.
      e.time += 2 / 0.73;
      const later = read();
      let changed = 0, distant = 0, peak = 0, offshore = 0, near = 0;
      const sx = width / innerWidth, sy = height / innerHeight;
      for (let i = 0; i < wet.length; i += 4) {
        const delta = Math.max(Math.abs(wet[i] - dry[i]), Math.abs(wet[i+1] - dry[i+1]), Math.abs(wet[i+2] - dry[i+2]));
        const dx = (i / 4 % width) / sx - x, dy = (height - 1 - Math.floor(i / 4 / width)) / sy - y;
        const movement = Math.max(Math.abs(later[i] - dry[i]), Math.abs(later[i+1] - dry[i+1]), Math.abs(later[i+2] - dry[i+2]));
        if (movement >= 3) {
          if (Math.abs(dy) <= 5 && Math.abs(dx) < 90) offshore++;
          if (dy > innerHeight * 0.2) near++;
        }
        if (delta < 3) continue;
        if (Math.abs(dx) < 90 && Math.abs(dy) < 90) changed++;
        else if (Math.abs(dx) > 180 || Math.abs(dy) > 180) distant++;
        peak = Math.max(peak, delta);
      }
      return { distance: Math.round(distance), outside, count, active, expired, changed, distant, peak, offshore, near, glError: gl.getError() };
    }, { x, y });
    console.log(mobile ? 'touch' : 'mouse', colorScheme, result);
    assert.ok(result.distance > 6000 && result.outside);
    assert.ok(result.count > 0 && result.changed > 50 && result.peak >= 5);
    assert.ok(result.offshore > 30 && result.near > 100);
    assert.equal(result.expired, 0);
    assert.equal(result.distant, 0);
    assert.equal(result.glError, 0);
    assert.equal(result.active, !mobile);

    // Read the nearby simulation separately from the analytic rings.
    // The curl of the stream function has zero divergence, up to the
    // rounding of each velocity component in the half-float target.
    const nx = Math.round(viewport.width * 0.62), ny = Math.round(viewport.height * 0.79);
    if (mobile) {
      await page.touchscreen.tap(nx, ny);
    } else {
      await page.mouse.move(nx, ny);
      await page.evaluate(() => {
        const e = window.__flight.engine;
        e.simulate(1 / 60, e.lastArgs.top);
      });
      await page.mouse.move(nx + Math.round(viewport.width * 0.02), ny);
    }
    const local = await page.evaluate(() => {
      const e = window.__flight.engine;
      const gl = e.gl as WebGL2RenderingContext;
      e.simulate(1 / 60, e.lastArgs.top);
      const { fbo, w, h } = e.waveOut;
      const field = new Float32Array(w * h * 4);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, field);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      let flow = 0, slope = 0, divergence = 0;
      const stride = w * 4;
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
        const at = j * stride + i * 4;
        flow = Math.max(flow, Math.hypot(field[at], field[at + 1]));
        slope = Math.max(slope, Math.hypot(field[at + 2], field[at + 3]));
        const dx = field[at + 4] - field[at - 4];
        const dy = field[at + stride + 1] - field[at - stride + 1];
        divergence = Math.max(divergence, Math.abs(dx + dy));
      }
      return { flow, slope, divergence, glError: gl.getError() };
    });
    console.log('local', local);
    assert.equal(local.glError, 0);
    assert.ok(local.slope > 0.01);
    if (!mobile) assert.ok(local.flow > 1 && local.divergence < 0.003 * local.flow);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => window.__flight.engine.still);
    await press();
    const quiet = await page.evaluate(() => {
      const e = window.__flight.engine;
      return !e.ptr.active && !e.response.sample(e.time) && !e.drop.s;
    });
    assert.ok(quiet);
    // A lost canvas must release the whole page, including its load gate.
    const lost = await page.evaluate(() => {
      const ext = window.__flight.engine.gl.getExtension('WEBGL_lose_context');
      ext?.loseContext();
      return !!ext;
    });
    if (lost) await page.waitForFunction(() => {
      const d = document.documentElement.dataset;
      return d.flight === 'off' && d.picture === undefined && !d.load && !window.__flight;
    });
    assert.deepEqual(errors, []);
    await page.close();
  }

  // The first switch can take several seconds on a cold driver. Check
  // the ink during that wait as well as after the new light appears.
  for (const path of ['/', '/work/ask-around']) {
    const page = await browser.newPage({ colorScheme: 'light' });
    await page.goto(new URL(path, url).href);
    await page.waitForSelector('html[data-picture] .flight-canvas, [data-band="on"] .band-canvas');
    const read = () => {
      const canvas = document.querySelector<HTMLCanvasElement>('.flight-canvas, .band-canvas')!;
      const words = document.querySelector('.fl-hero-words, .band-words')!;
      return {
        requested: document.documentElement.dataset.theme,
        light: canvas.dataset.light,
        ink: getComputedStyle(words).getPropertyValue('--ink').trim(),
      };
    };
    const start = await page.evaluate(read);
    assert.equal(start.light, 'light');
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('.nav-toggle')!.click());
    const pending = await page.evaluate(read);
    assert.equal(pending.requested, 'dark');
    if (pending.light === 'light') assert.equal(pending.ink, start.ink);
    await page.waitForSelector('canvas[data-light="dark"]', { timeout: 20000 });
    assert.notEqual((await page.evaluate(read)).ink, start.ink);
    await page.getByRole('switch', { name: 'Dark theme' }).click();
    await page.waitForSelector('canvas[data-light="light"]');
    assert.deepEqual(await page.evaluate(read), start);
    await page.close();
  }

  // A failed first load releases the page. On a theme switch, the
  // renderer can retry the same lake with a uniform light or keep the
  // previous picture. Never show a lake without its lettering.
  for (const mode of ['forced', 'print', 'shader', 'night', 'night-and-retry']) {
    const page = await browser.newPage({ colorScheme: 'light' });
    if (mode === 'forced' || mode === 'print') {
      await page.emulateMedia(mode === 'print' ? { media: 'print' } : { forcedColors: 'active' });
    } else {
      await page.addInitScript((reject: string) => {
        const proto = WebGL2RenderingContext.prototype;
        const { shaderSource } = proto;
        proto.shaderSource = function (shader, source) {
          const block = reject === 'shader' || source.includes('#define NIGHT') ||
            (reject === 'night-and-retry' && !source.includes('#define DAY'));
          if (block && source.includes('#define F_NAME')) {
            document.documentElement.dataset.rejected = 'lake';
            source += '\n#error test_lake_program_failure\n';
          }
          shaderSource.call(this, shader, source);
        };
      }, mode);
    }
    await page.goto(url);
    if (mode.startsWith('night')) {
      await page.waitForSelector('html[data-picture] .flight-canvas[data-light="light"]');
      await page.getByRole('switch', { name: 'Dark theme' }).click();
      await page.waitForFunction(() => {
        const e = window.__flight?.engine;
        return document.documentElement.dataset.rejected === 'lake' && e?.themeWant === null;
      });
      const expected = mode === 'night' ? 'dark' : 'light';
      await page.waitForSelector(`.flight-canvas[data-light="${expected}"]`);
      const info = await page.evaluate(() => window.__flight.engine.info);
      assert.ok(info.settled && info.needed.includes('name'), mode);
      assert.ok(info.variant.endsWith(mode === 'night' ? ':any' : ':day'), info.variant);
      await page.mouse.move(900, 430);
      await page.waitForFunction(() => window.__flight.engine.response.x > 0.02);
      await page.close();
      continue;
    }
    await page.waitForFunction(() => document.documentElement.dataset.flight === 'off');
    await page.waitForTimeout(750);
    const readable = await page.evaluate(() => {
      scrollTo(0, innerHeight);
      return !window.__flight && !document.documentElement.dataset.load &&
        !document.querySelector('.flight-canvas') && !!document.querySelector('h1')?.textContent && scrollY > 0;
    });
    assert.ok(readable, mode);
    if (mode === 'shader') assert.equal(await page.evaluate(() => document.documentElement.dataset.rejected), 'lake');
    await page.close();
  }
} finally {
  await browser.close();
}
