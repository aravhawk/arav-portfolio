#!/usr/bin/env node
/**
 * Cold load, sustained input and a whole flight. Run against a production
 * build with Playwright and web-vitals on NODE_PATH (see performance.md).
 *   node scripts/flight-benchmark.mts http://127.0.0.1:3519 /tmp/before [--warm] [--runs 3]
 *   --network counts worker imports at the opening and again after a complete scroll.
 *   --cellular adds 150 ms latency, 1.6 Mbps down and 750 kbps up.
 *   --gpu collects asynchronous hardware timings every fourth frame.
 *   --native holds full shading and full backing resolution for GPU comparisons.
 *
 * Count only frames submitted to the canvas. Texture storage gives a lower
 * bound on GPU memory usage.
 */
import { createRequire } from 'node:module';
import { coldShaders, launchFlight } from './lib/flight-chromium.mts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const vitals = readFileSync(join(dirname(require.resolve('web-vitals')), 'web-vitals.iife.js'), 'utf8');
const [url, directory, ...args] = process.argv.slice(2);
const opt = (flag: string, fallback: string) => args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback;
const warm = args.includes('--warm');
const network = args.includes('--network');
const cellular = args.includes('--cellular');
const runs = Number(opt('--runs', network ? '1' : '3'));
const theme = opt('--theme', 'light');
const native = args.includes('--native');
const sampleGPU = native || args.includes('--gpu');
mkdirSync(directory, { recursive: true });

function instrument() {
  const log = window.__bench = {
    frames: [] as number[][], tasks: [] as number[][], live: 0, inp: null as number | null,
    peak: 0, memory: 0, loadBytes: 0, loadJS: 0, loadAssets: 0, loadRawJS: 0,
  };
  window['webVitals'].onINP(({ value }) => log.inp = value, { reportAllChanges: true, durationThreshold: 16 });
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) log.tasks.push([Math.round(e.startTime), Math.round(e.duration)]);
  }).observe({ type: 'longtask', buffered: true });

  const proto = WebGL2RenderingContext.prototype;
  let calls = 0, canvasDraw = false, screen = true, unit = 0;
  const bound = new Map<number, WebGLTexture>();
  const storage = new Map<WebGLTexture, { w: number; h: number; bpp: number; bytes: number }>();
  const measure = () => {
    log.memory = 0;
    for (const t of storage.values()) log.memory += t.bytes;
    log.peak = Math.max(log.memory, log.peak);
  };
  const { activeTexture, bindTexture, texImage2D, generateMipmap, deleteTexture, bindFramebuffer, drawArrays } = proto;
  proto.activeTexture = function (next) {
    unit = next - this.TEXTURE0;
    activeTexture.call(this, next);
  };
  proto.bindTexture = function (target, texture) {
    bound.set(unit, texture);
    bindTexture.call(this, target, texture);
  };
  proto.texImage2D = function (...params: any[]) {
    const [, level, internal, width, height, image] = params;
    const w = params.length === 6 ? image.width : width;
    const h = params.length === 6 ? image.height : height;
    const bpp = new Map([[this.RGBA16F, 8], [this.RG16F, 4], [this.R16F, 2], [this.R32F, 4],
      [this.RGBA8, 4], [this.RGBA, 4], [this.R8, 1], [this.RG8, 2]]).get(internal);
    if (!bpp || level !== 0) throw Error('Unknown texture allocation: ' + internal);
    storage.set(bound.get(unit), { w, h, bpp, bytes: w * h * bpp });
    measure();
    texImage2D.apply(this, params);
  };
  proto.generateMipmap = function (target) {
    const t = storage.get(bound.get(unit));
    let { w, h } = t;
    t.bytes = w * h * t.bpp;
    while (w > 1 || h > 1) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      t.bytes += w * h * t.bpp;
    }
    measure();
    generateMipmap.call(this, target);
  };
  proto.deleteTexture = function (tex) {
    storage.delete(tex);
    measure();
    deleteTexture.call(this, tex);
  };
  proto.bindFramebuffer = function (target, fb) {
    if (target !== this.READ_FRAMEBUFFER) screen = !fb;
    bindFramebuffer.call(this, target, fb);
  };
  proto.drawArrays = function (mode, first, count) {
    calls++;
    canvasDraw ||= screen;
    drawArrays.call(this, mode, first, count);
  };
  const tick = (now: number) => {
    if (!log.live && document.documentElement.dataset.picture !== undefined) log.live = Math.round(now);
    if (canvasDraw && log.live) log.frames.push([now, calls, scrollY / innerHeight]);
    calls = 0;
    canvasDraw = false;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Separate diagnostic run. Pixel readbacks and forced flushes would
 * serialise the render loop, so leave queries in flight for a few frames. */
function profileFlight(native: boolean) {
  const e = window.__flight.engine;
  const gl: WebGL2RenderingContext = e.gl;
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!timer) throw Error('Hardware timer unavailable');
  if (native) {
    e.holdLean(0);
    e.holdPace({ scale: 1, every: 1 });
  }
  const samples = window.__bench.profile = [] as number[][];
  const pending: { query: WebGLQuery; row: number[] }[] = [];
  const frame = e.frame.bind(e);
  let counter = 0;
  e.frame = (...args: unknown[]) => {
    if (counter++ % 4) return frame(...args);
    const next = pending[0];
    if (next && gl.getQueryParameter(next.query, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        samples.push([...next.row, gl.getQueryParameter(next.query, gl.QUERY_RESULT) / 1e6]);
      }
      gl.deleteQuery(next.query);
      pending.shift();
    }
    const query = gl.createQuery();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    const t = performance.now();
    frame(...args);
    const cpu = performance.now() - t;
    gl.endQuery(timer.TIME_ELAPSED_EXT);
    pending.push({ query, row: [t, scrollY / innerHeight, e.scaleNow, cpu] });
  };
}

function summarise(frames: number[][]) {
  if (frames.length < 2) throw Error('Missing WebGL frames');
  const durations = frames.slice(1).map(([t], i) => t - frames[i][0]).sort((a, b) => a - b);
  const perFrame = frames.map(f => f[1]).sort((a, b) => a - b);
  const pct = (v: number[], p: number) => +v[Math.ceil(v.length * p) - 1].toFixed(2);
  return {
    frames: frames.length, fps: +(1000 * durations.length / (frames.at(-1)[0] - frames[0][0])).toFixed(1),
    p95: pct(durations, 0.95), p99: pct(durations, 0.99), worst: pct(durations, 1),
    over20: durations.filter(n => n > 20).length, calls: pct(perFrame, 0.5), p95Calls: pct(perFrame, 0.95),
  };
}

for (const mobile of [false, true]) {
  const profile = mobile ? 'mobile' : 'desktop';
  if (opt('--profile', profile) !== profile) continue;
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  for (let run = 1; run <= runs; run++) {
    const id = [profile, theme, warm ? 'warm' : 'cold', ...(cellular ? ['cellular'] : []), ...(network ? ['network'] : sampleGPU ? [native ? 'native' : 'gpu'] : []), run].join('-');
    const browser = await launchFlight(true);
    try {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: theme, isMobile: mobile, hasTouch: mobile });
      if (!warm) await context.addInitScript(coldShaders, 100000 + Math.floor(Math.random() * 8000000));
      await context.addInitScript({ content: vitals + "\n;window.webVitals=webVitals;(" + instrument.toString() + ")();" });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      if (mobile) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      if (cellular) {
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditionsByRule', {
          matchedNetworkConditions: [{ urlPattern: '', latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 }],
        });
      }
      const errors: string[] = [];
      page.on('pageerror', error => { errors.push(error.message); console.error(error); });
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      const visit = async () => {
        await page.goto(url, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__bench?.live && window.__flight, null, { timeout: 120000 });
      };
      if (warm) {
        await visit();
        await page.waitForTimeout(3000);
      }
      // The document's performance entries omit chunks imported inside
      // dedicated workers. Keep browser-wide accounting off the timing path.
      const scripts: Promise<{ path: string; bytes: number }>[] = [];
      if (network) context.on('requestfinished', (request) => {
        const path = new URL(request.url()).pathname;
        if (path.endsWith('.js')) scripts.push(request.sizes().then(({ responseBodySize }) => ({ path, bytes: responseBodySize })));
      });
      await visit();
      await page.waitForTimeout(3200);
      const openingScripts = scripts.length;
      if (sampleGPU) await page.evaluate(profileFlight, native);
      const data = await page.evaluate(() => {
        const e = window.__flight.engine;
        const gl = e.gl;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const log = window.__bench;
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        for (const r of resources) {
          if (!r.transferSize) continue;
          log.loadBytes += r.encodedBodySize;
          if (/\.js($|\?)/.test(r.name)) {
            log.loadJS += r.encodedBodySize;
            log.loadRawJS += r.decodedBodySize;
          } else if (/\.(avif|webp|jpg|woff2|png|svg)($|\?)/.test(r.name)) log.loadAssets += r.encodedBodySize;
        }
        return { renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), info: e.info,
          requests: resources.map(r => [new URL(r.name).pathname, r.encodedBodySize, r.decodedBodySize, Math.round(r.startTime)]),
          load: window.__flight.loadLog, start: performance.now() };
      });
      const { width, height } = viewport;
      // Ten trusted presses in the scene. The mouse also sweeps between them.
      for (let i = 0; i < 10; i++) {
        const x = width * (0.5 + 0.29 * Math.sin(i * 1.25));
        const y = height * (0.55 + 0.05 * Math.cos(i));
        if (mobile) await page.touchscreen.tap(x, y);
        else {
          await page.mouse.move(x, y, { steps: 12 });
          await page.mouse.click(x, y);
        }
        await page.waitForTimeout(mobile ? 375 : 175);
      }
      const travel = await page.evaluate(() => performance.now());
      await page.evaluate(() => new Promise<void>(resolve => {
        const max = document.documentElement.scrollHeight - innerHeight;
        const start = performance.now();
        const step = (now: number) => {
          const y = Math.min(max, (now - start) * innerHeight * 0.002);
          scrollTo(0, y);
          if (y < max) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }));
      const sea = await page.evaluate(() => performance.now());
      await page.waitForTimeout(5000);
      const { log, builds, info, y, max } = await page.evaluate(() => ({
        log: window.__bench, builds: window.__flight.engine.buildLog, info: window.__flight.engine.info,
        y: scrollY, max: document.documentElement.scrollHeight - innerHeight,
      }));
      if (y < max - 2 || errors.length || !log.inp) throw Error(JSON.stringify({ y, max, errors, inp: log.inp }));
      if (network) {
        const requests = await Promise.all(scripts);
        if (!openingScripts) throw Error('No scripts recorded');
        const sum = (n: number) => requests.slice(0, n).reduce((bytes, row) => bytes + row.bytes, 0);
        const fullAssets = await page.evaluate(() => (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
          .filter(r => r.transferSize && /\.(avif|webp|jpg|woff2|png|svg)($|\?)/.test(r.name))
          .reduce((total, r) => total + r.encodedBodySize, 0));
        const sizes = { id, bytes: sum(openingScripts), fullJS: sum(requests.length), fullAssets, openingScripts };
        writeFileSync(join(directory, id + '.json'), JSON.stringify({ ...sizes, requests }));
        console.log(sizes);
        continue;
      }
      const { live, inp, loadJS, loadRawJS, loadAssets, loadBytes, peak, memory, frames, tasks } = log;
      const section = (a: number, b = Infinity) => summarise(frames.filter(([t]) => t >= a && t < b));
      const metrics = { id, live, inp, loadJS, loadRawJS, loadAssets, loadBytes, peak, memory,
        tasks: tasks.length, taskMs: tasks.reduce((sum, [, ms]) => sum + ms, 0), afterLive: tasks.filter(([t]) => t >= live).length,
        hero: section(data.start, travel), travel: section(travel, sea), sea: section(sea + 1000) };
      writeFileSync(join(directory, id + '.json'), JSON.stringify({ metrics, ...data, travel, sea, infoAtSea: info, builds, tasks, frames, profile: log.profile }));
      console.log(JSON.stringify(metrics));
    } finally {
      await browser.close();
    }
  }
}
