import { timeline, type ProjectScene } from './registry';
/**
 * A scene band: the flight's own engine and world, held at one composed
 * frame at the head of an inner page. Nothing scrolls the camera here. It
 * stands where the home page stands for that subject (the same key poses,
 * read from camera.ts, so a station that moves moves here too), drifts a
 * little by the clock, and the water answers the pointer.
 *
 * One engine serves every inner page: the canvas is handed from the page
 * that is leaving to the page that is arriving, so the world is carved
 * once per visit and a route change only moves the camera. It is let go a
 * few seconds after the last band has gone, or at once on the home page,
 * which runs its own.
 */

import { onFrame } from '@/lib/frame';
import { type Basis, type Key, type Pose, basisOf, dayAt, flightKeys, poseAt } from './camera';
import { FlightEngine, readPicture } from './flight';
import { freeboardAt } from './shaders/flight';
import { followWater } from './interaction';
import { carveBed, installBed } from './stage';
import { type IceParts, NO_ICE, passNeeds } from './variants';
import { LAKE, NAME } from './world';

/** An inner page's lake: the sheet whole, and no name on it (the name in ice is the home page's alone). */
const LAKE_ICE: IceParts = { on: true, blocks: false, field: false };

export type SceneId = ProjectScene | 'delta' | 'lake' | 'snow';
const bandFor = (scene: SceneId) => timeline.find(entry => entry.project === scene || entry.id === scene);

/**
 * The two frames that are not stations. Each is a pair of poses the camera
 * drifts between, for a wide band and for an upright one.
 *  - lake: the frozen lake the home page begins on, whole (the name in
 *    ice is the home page's alone), looking down its length to the far
 *    shore and the ranges: ice and sky, and nothing else.
 *  - snow: out on the snowfield west of everything, looking away from the
 *    river: drifts, the ranges, no water in sight.
 */
function ownPoses(scene: SceneId, aspect: number): [Pose, Pose] | null {
  const tall = aspect < 0.9;
  if (scene === 'lake') {
    const y = LAKE.y1 - 3300;
    // (A low, wide band, a post's head, looks down a little more: the horizon stands above the title, not behind it.)
    const az = aspect > 2.25 ? -30 : 78;
    return tall
      ? [
          { pos: [1300, y, 150], aim: [1340, y + 1500, 60], fov: 60 },
          { pos: [1310, y + 90, 146], aim: [1352, y + 1590, 60], fov: 60 },
        ]
      : [
          { pos: [1300, y, 120], aim: [1380, y + 1500, az], fov: 44 },
          { pos: [1316, y + 110, 116], aim: [1398, y + 1610, az], fov: 44 },
        ];
  }
  if (scene === 'snow') {
    const y = LAKE.y1 + 2500;
    return tall
      ? [
          { pos: [-900, y, 190], aim: [-2300, y + 1500, 60], fov: 60 },
          { pos: [-930, y + 40, 186], aim: [-2330, y + 1540, 60], fov: 60 },
        ]
      : [
          { pos: [-900, y, 150], aim: [-2300, y + 1500, 82], fov: 44 },
          { pos: [-940, y + 50, 146], aim: [-2340, y + 1550, 82], fov: 44 },
        ];
  }
  return null;
}

export interface BandOpts {
  scene: SceneId;
  /** merged pull requests per repository: how wide each stream at the confluence runs */
  tribs?: number[];
  /** each column's height at the shallows */
  cols?: number[];
  /** the pictures the stations carry */
  slab?: string;
  sheet?: string;
  face?: string;
}

export interface BandHandle {
  detach(): void;
}

interface Shared {
  engine: FlightEngine;
  canvas: HTMLCanvasElement;
  bedKey: string;
  off: () => void;
  dispose: () => void;
}

interface Active {
  host: HTMLElement;
  opts: BandOpts;
  visible: boolean;
  drawn: boolean;
  left: number;
  top: number;
  resize: boolean;
  measure(): void;
  w: number;
  h: number;
  dpr: number;
  aspect: number;
  keys: Key[];
  box: [number, number, number, number];
  boxOn: boolean;
  t0: number;
  clean: () => void;
}

let shared: Shared | null = null;
let starting: Promise<Shared | null> | null = null;
let active: Active | null = null;
let failed = false;
let killTimer = 0;
/** For the capture tools: a pose held in place of the scene's own, and the words' calm switched off (a still is taken without it). */
let heldPose: Pose | null = null;
let calmOff = false;

const smooth01 = (t: number) => t * t * (3 - 2 * t);

/** The pose a scene is first seen from (its own first pose, or its station's composed frame). */
function firstPose(scene: SceneId, aspect: number): Pose {
  const own = ownPoses(scene, aspect);
  return own ? own[0] : poseAt(flightKeys(aspect, undefined, true), (bandFor(scene)?.stop ?? 0));
}

// Unlike the home flight, a band has no loading screen to time out a silent
// worker. Bound the carving alone so slow shader builds can still finish.
const bedKey = (opts: BandOpts) => `${opts.scene}:${opts.tribs?.join(',') ?? ''}`;

async function carveBandBed(engine: FlightEngine, coarse: boolean, opts: BandOpts, aspect: number, ready?: Promise<void>) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    return await carveBed(engine, coarse, opts.tribs, ready, controller.signal, firstPose(opts.scene, aspect).pos[1]);
  } catch (err) {
    if (controller.signal.aborted) return null;
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

function start(first: BandOpts, aspect: number): Promise<Shared | null> {
  if (shared) return Promise.resolve(shared);
  if (failed) return Promise.resolve(null);
  if (starting) return starting;
  starting = (async () => {
    const html = document.documentElement;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'band-canvas';
    const mqStill = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const themeNow = () => (html.dataset.theme === 'dark' ? 1 : 0);
    let engine: FlightEngine | undefined;
    try {
      // Throws when WebGL2 or float targets are missing: the still stays.
      engine = new FlightEngine(canvas, { theme: themeNow(), still: mqStill.matches, coarse });
      // The variants of the pass this start waits for are the first scene's own: its station and nothing else.
      const pose0 = basisOf(firstPose(first.scene, aspect));
      engine.firstNeeds = engine.firstPieces(pose0, aspect, passNeeds(pose0, aspect, first.scene === 'lake' ? LAKE_ICE : NO_ICE, false));
      const ready = engine.prepare();
      const [bed, programs] = await Promise.allSettled([carveBandBed(engine, coarse, first, aspect, ready), ready]);
      if (programs.status === 'rejected') throw programs.reason;
      if (bed.status === 'rejected') throw bed.reason;
      // A timeout, like context loss, leaves the next route free to retry.
      if (!bed.value || engine.gl.isContextLost()) {
        engine.destroy();
        return null;
      }
      installBed(engine, bed.value, first.tribs);
    } catch (err) {
      // A lost context is local to this canvas. The next page can try again.
      failed = !engine?.gl.isContextLost();
      engine?.destroy();
      if (process.env.NODE_ENV !== 'production') console.warn(err);
      return null;
    }
    const s: Shared = { engine, canvas, bedKey: bedKey(first), off: () => {}, dispose: () => {} };
    // The lake's sheet, with nothing cut in it: a field that is far from any letter everywhere.
    engine.iceRect = { x: NAME.x - 750, y: NAME.y - 300, w: 1500, h: 600 };
    engine.setIce({ sd: new Float32Array(64 * 64).fill(400), w: 64, h: 64, minSd: -1 });

    // Leave the still in place and retire this engine before another
    // visibility notification or route can reuse its lost context.
    const lost = () => {
      if (shared !== s) return;
      active?.clean();
      release();
    };
    canvas.addEventListener('webglcontextlost', lost);
    const onTheme = () => engine.setTheme(themeNow());
    const onStill = () => engine.setStill(mqStill.matches);
    window.addEventListener('themechange', onTheme);
    mqStill.addEventListener('change', onStill);
    onStill();
    onTheme();

    let cam: Basis | null = null;
    const offWater = followWater(() => {
      if (!cam || !active?.visible || !active.drawn || mqStill.matches) return null;
      const { left, top, w, h, aspect } = active;
      return { cam: engine.authored ?? cam, aspect, left: left - scrollX, top: top - scrollY, width: w, height: h };
    }, freeboardAt, engine);

    const box: [number, number, number, number] = [0, 0, 0, 0];
    s.off = onFrame((now) => {
      const a = active;
      if (!a || !a.visible || a.w < 2) return;
      if (a.resize || a.dpr !== window.devicePixelRatio) {
        a.measure();
        a.resize = false;
      }
      let pose: Pose;
      const still = mqStill.matches;
      // A slow there-and-back between the two ends of the held frame.
      const swing = still ? 0 : smooth01(0.5 - 0.5 * Math.cos(((now - a.t0) / 1000) * ((2 * Math.PI) / 46)));
      const own = ownPoses(a.opts.scene, a.aspect);
      let s0 = 0;
      if (heldPose) pose = heldPose;
      else if (own) {
        const [p, q] = own;
        const mix = (x: number, y: number) => x + (y - x) * swing;
        pose = { pos: [mix(p.pos[0], q.pos[0]), mix(p.pos[1], q.pos[1]), mix(p.pos[2], q.pos[2])], aim: [mix(p.aim[0], q.aim[0]), mix(p.aim[1], q.aim[1]), mix(p.aim[2], q.aim[2])], fov: mix(p.fov, q.fov) };
      } else {
        const stop = (bandFor(a.opts.scene)?.stop ?? 0);
        // The hold runs from the frame's own key to the next one.
        let next = stop + 0.4;
        for (const k of a.keys) {
          if (k.s > stop + 1e-3) {
            next = k.s;
            break;
          }
        }
        s0 = stop;
        pose = poseAt(a.keys, stop + Math.min(0.5, next - stop) * swing);
        pose.roll = 0;
        const lift = a.aspect >= 0.9 ? (bandFor(a.opts.scene)?.bandLift ?? 0) : 0;
        if (lift) {
          // Raising the picture by a share of the frame is a turn of the sight line downward.
          const far = Math.hypot(pose.aim[0] - pose.pos[0], pose.aim[1] - pose.pos[1], pose.aim[2] - pose.pos[2]);
          pose.aim = [pose.aim[0], pose.aim[1], pose.aim[2] - far * 2 * lift * Math.tan((pose.fov * Math.PI) / 360)];
        }
      }
      cam = engine.viewFrom(pose, now);
      // (A scene is not shown until a variant of the pass that carries all of it is ready: until then the still stays.)
      if (!a.drawn && !engine.standsReady(cam, a.aspect, passNeeds(cam, a.aspect, a.opts.scene === 'lake' ? LAKE_ICE : NO_ICE, engine.hasSlab))) return;
      const b = a.boxOn ? a.box : box;
      engine.frame(now, cam, a.aspect, {
        // Only the lake's own frame shows the sheet; from every station it has long gone.
        melt: a.opts.scene === 'lake' ? 0 : 1,
        day: own ? 0 : dayAt(s0),
        hour: own ? 0 : s0,
        settle: 0,
        rest: false,
        calm: 0.6,
        near: 0,
        box: b,
        boxK: a.boxOn && !calmOff ? 1 : 0,
        boxLight: false,
      });
      if (!a.drawn) {
        a.drawn = true;
        engine.syncInk();
        a.host.setAttribute('data-band', 'on');
      }
    }, 10);

    s.dispose = () => {
      s.off();
      canvas.removeEventListener('webglcontextlost', lost);
      window.removeEventListener('themechange', onTheme);
      mqStill.removeEventListener('change', onStill);
      offWater();
      engine.destroy();
      canvas.remove();
    };
    shared = s;
    return s;
  })();
  void starting.finally(() => (starting = null));
  return starting;
}

/** What this module put on the window for the checks and the capture tools, so only that is taken away again. */
let ownWater: unknown = null;

function release() {
  window.clearTimeout(killTimer);
  if (active) return;
  shared?.dispose();
  shared = null;
  pictures.clear();
  // (The home page's flight puts its own handle here: that one is not ours to remove.)
  if (ownWater && window.__water === ownWater) delete window.__water;
  ownWater = null;
  delete window.__band;
}

/** Let the engine go now (the home page is opening and runs its own). */
export function dropBand() {
  release();
}

const pictures = new Map<string, string>();
function picture(kind: 'slab' | 'face', src: string | undefined, engine: FlightEngine, alive: () => boolean) {
  if (!src || pictures.get(kind) === src) return;
  readPicture(src, img => {
    if (!alive()) return;
    pictures.set(kind, src);
    if (kind === 'slab') engine.setSlab(img);
    else engine.setFace(img);
  });
}

/**
 * Put the world's canvas in `host` and hold it on this page's scene.
 * Resolves to null where the engine cannot run: the page keeps its still.
 */
export async function attachBand(host: HTMLElement, opts: BandOpts, isCancelled: () => boolean = () => false): Promise<BandHandle | null> {
  window.clearTimeout(killTimer);
  const s = await start(opts, host.clientWidth / Math.max(host.clientHeight, 1) || 1.8);
  if (!s || isCancelled()) {
    if (!active && s) scheduleKill();
    return null;
  }
  window.clearTimeout(killTimer);
  active?.clean();
  const { engine, canvas } = s;
  const key = bedKey(opts);
  if (s.bedKey !== key) {
    // During navigation the new page keeps its own still until its
    // slice is installed. Never project a previous station's bed.
    const coarse = matchMedia('(pointer: coarse)').matches;
    const bed = await carveBandBed(engine, coarse, opts, host.clientWidth / Math.max(host.clientHeight, 1));
    if (!bed || isCancelled() || shared !== s) {
      if (!active && shared === s) scheduleKill();
      return null;
    }
    installBed(engine, bed, opts.tribs);
    s.bedKey = key;
  }

  const a: Active = {
    host,
    opts,
    visible: true,
    drawn: false,
    left: 0,
    top: 0,
    resize: false,
    measure: () => measure(),
    w: 0,
    h: 0,
    dpr: 0,
    aspect: 1.8,
    keys: [],
    box: [0, 0, 0, 0],
    boxOn: false,
    t0: performance.now(),
    clean: () => {},
  };
  const words = host.parentElement?.querySelector<HTMLElement>('[data-band-words]') ?? null;

  /** Where the words really are: the union of their lines, in the frame (u, v from the foot). */
  const measureBox = () => {
    const r = host.getBoundingClientRect();
    a.left = r.left + scrollX;
    a.top = r.top + scrollY;
    if (!words || a.w < 2) return;
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    for (const el of words.querySelectorAll<HTMLElement>('h1, p, a, button, li, .switch')) {
      const q = el.getBoundingClientRect();
      if (q.width < 2 || q.height < 2) continue;
      x0 = Math.min(x0, q.left);
      y0 = Math.min(y0, q.top);
      x1 = Math.max(x1, q.right);
      y1 = Math.max(y1, q.bottom);
    }
    a.boxOn = x1 > x0;
    if (!a.boxOn) return;
    const pad = 14;
    a.box = [(x0 - pad - r.left) / r.width, 1 - (y1 + pad - r.top) / r.height, (x1 + pad - r.left) / r.width, 1 - (y0 - pad - r.top) / r.height];
  };
  const measure = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w < 2 || h < 2) return;
    const dpr = window.devicePixelRatio || 1;
    // (A window moved to a screen of another density keeps its size and changes its pixels.)
    if (w !== a.w || h !== a.h || dpr !== a.dpr) {
      a.w = w;
      a.h = h;
      a.dpr = dpr;
      a.aspect = w / h;
      engine.resize(w, h, 0, dpr);
      if (opts.sheet) void engine.setBoard(a.aspect);
      a.keys = flightKeys(a.aspect, engine.sunAz, true);
    }
    measureBox();
  };

  host.appendChild(canvas);
  measure();
  const again = window.setTimeout(measureBox, 800);
  void document.fonts?.ready.then(() => active === a && measureBox());

  let resizeTimer = 0;
  const ro = new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => { a.resize = true; }, 100);
  });
  ro.observe(host);
  if (words) ro.observe(words);
  // Touching the viewport edge counts as intersecting even with no visible pixels.
  const io = new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    a.visible = entry.isIntersecting && entry.intersectionRatio > 0;
    if (!a.visible) engine.clearInput();
  }, { threshold: Number.EPSILON });
  io.observe(host);

  // What the stations carry.
  if (opts.cols && opts.cols.length === 4) engine.colH.set(opts.cols);
  const alive = () => shared === s;
  picture('slab', opts.slab, engine, alive);
  picture('face', opts.face, engine, alive);

  // All three channels are already in the bed. As on the home page,
  // the shader opens the selected sluice and draws the surge.
  const fork = host.parentElement?.querySelector<HTMLElement>('[data-bed^="feat:fork"]') ?? null;
  const onGate = () => {
    engine.gate = Math.min(2, Math.max(0, Number(fork?.dataset.active) || 0));
  };
  const forkWatch = new MutationObserver(onGate);
  if (fork) forkWatch.observe(fork, { attributes: true, attributeFilter: ['data-active'] });
  // (A page without the switch sees the first sluice open, as the home page first shows it.)
  onGate();

  a.clean = () => {
    window.clearTimeout(again);
    window.clearTimeout(resizeTimer);
    ro.disconnect();
    io.disconnect();
    forkWatch.disconnect();
    host.removeAttribute('data-band');
    host.closest('.band')?.removeAttribute('data-scene-light');
    if (active === a) {
      engine.clearInput();
      active = null;
    }
  };
  active = a;
  ownWater = { engine, rebuild: measure, destroy: () => {} };
  window.__water = ownWater as Window['__water'];
  window.__band = {
    engine,
    state: () => ({ scene: a.opts.scene, aspect: a.aspect, box: a.box, drawn: a.drawn }),
    hold: (p: Pose | null) => {
      heldPose = p;
    },
    calm: (on: boolean) => {
      calmOff = !on;
    },
  };

  return {
    detach() {
      if (active !== a) return;
      a.clean();
      scheduleKill();
    },
  };
}

function scheduleKill() {
  window.clearTimeout(killTimer);
  killTimer = window.setTimeout(release, 4000);
}

declare global {
  interface Window {
    __band?: {
      engine: FlightEngine;
      state(): { scene: SceneId; aspect: number; box: number[]; drawn: boolean };
      /** For the capture tools: hold a pose in place of the scene's own (null hands it back). */
      hold(p: Pose | null): void;
      /** For the stills: switch the words' calm off, or back on. */
      calm(on: boolean): void;
    };
  }
}
