/**
 * The water engine: a small fluid simulation, the lake's ice field and the
 * baked textures. The shading pass is the flight's (flight.ts), which is
 * the one engine there is; this is the part of it that knows nothing of a
 * camera.
 *
 * Rules it keeps (see docs/site-system/performance.md):
 *  - The canvas always renders at full device pixel ratio (capped at 2).
 *    The device tier sets the simulation grid and texture sizes.
 *  - It does not own a frame loop. The page calls the flight once per frame.
 *  - No React state, no layout reads: the caller passes scroll and size in.
 */

import type { BedData } from './bed';
import { type GL, type Program, type Target, Swap, bindTex, bindTriangle, compile, drawTo, freeTarget, makeTarget, makeTexture } from './gl';
import { BED_A, BED_B, DETAIL, DETAIL_CURV, GRAIN, ICE_AT, SD_BLUR, SNOW, WAVE, WAVE_GRAD } from './shaders/sim';

/** Only the first substep spends the frame's impulse. Project the
 * smoothed velocity onto this segment, not the previous stroke. */
export function strokeForce(dx: number, dy: number, vx: number, vy: number, dt: number) {
  const length = Math.hypot(dx, dy);
  const speed = length ? Math.max(0, Math.min(900, (vx * dx + vy * dy) / length)) : 0;
  const push = speed > 12 ? (0.25 + 0.75 * Math.min(speed / 700, 1)) * 0.22 * dt * 60 : 0;
  return { push, speed };
}

export interface Palette {
  land: [number, number, number];
  bed: [number, number, number];
  absorb: [number, number, number];
  scatter: [number, number, number];
  sky: [number, number, number];
  /** the cool light that edges night water; zero by day */
  rim: [number, number, number];
  /** what meltwater lends the water it runs through */
  melt: [number, number, number];
  ice: [number, number, number];
  /** ambient, key, caustic gain, glint gain */
  light: [number, number, number, number];
  /** speckle, mottling, vignette */
  grain: [number, number, number];
}

const srgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return [c[0], c[1], c[2]];
};

/**
 * Both themes are first class, and they are two lightings, not two tints.
 * Day: cold glacial water, pale and clear at the bank, steel teal further
 * out, deep blue-green in the middle. Night: water near black with a teal
 * cast, a dim bed, caustics drawn as thin bright lines in the shallows, and
 * a cool rim of light where water meets stone.
 */
export const PALETTES: Record<'light' | 'dark', Palette> = {
  light: {
    land: srgb('#E4E7E8'),
    bed: srgb('#DDE6E4'),
    absorb: [0.028, 0.0104, 0.0086],
    scatter: [0.006, 0.046, 0.054],
    sky: [1.0, 1.0, 1.0],
    rim: [0, 0, 0],
    melt: [0.014, 0.15, 0.16],
    ice: srgb('#F4FAFC'),
    light: [0.5, 0.78, 1.5, 1.25],
    grain: [0.05, 0.05, 0.26],
  },
  dark: {
    land: srgb('#15181B'),
    bed: srgb('#2B6A78'),
    absorb: [0.05, 0.02, 0.0175],
    scatter: [0.0028, 0.033, 0.041],
    sky: [0.62, 0.84, 0.95],
    rim: [0.012, 0.05, 0.058],
    melt: [0.004, 0.04, 0.046],
    ice: srgb('#A6BECC'),
    light: [0.16, 0.9, 2.3, 1.5],
    grain: [0.12, 0.12, 0.5],
  },
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

export interface IceInput {
  /** signed distance to the letters in world px, negative inside them */
  sd: Float32Array;
  w: number;
  h: number;
  /** most negative distance in world px (half the thickest stroke) */
  minSd: number;
}

export interface EngineOpts {
  /** 0 light .. 1 dark */
  theme: number;
  /** No time, no simulation: a still world that only redraws on scroll. */
  still: boolean;
  coarse: boolean;
}

interface Tier {
  simDiv: number;
  quality: number;
}

export const TIERS: Tier[] = [
  { simDiv: 3, quality: 2 },
  { simDiv: 4, quality: 1 },
  { simDiv: 5, quality: 1 },
  { simDiv: 6, quality: 0 },
];

export class WaterEngine {
  readonly gl: GL;
  readonly canvas: HTMLCanvasElement;
  /** Largest texture side this device allows. */
  readonly maxTexture: number;
  private readonly freeTriangle: () => void;
  protected p: Record<string, Program> = {};
  protected detail!: Target;
  protected curv!: Target;
  protected grain!: Target;
  protected snow!: Target;
  protected bedA: Target | null = null;
  protected bedB: Target | null = null;
  protected bedMeta = { w: 1, h: 1, div: 4, top: 0 };
  protected iceTex: Target | null = null;
  protected iceMeta: Pick<IceInput, 'minSd'> | null = null;
  /** The plates' box in the lake: centre x, y and half size relative to iceRect. */
  protected iceBox = [0.5, 0.5, 0.5, 0.5];
  protected heat: Swap;
  protected ready = false;
  protected wave: Swap | null = null;
  protected waveOut: Target | null = null;
  private readonly singleChannel: boolean;
  /** The ice field at each cell of the simulation's window (ICE_AT), and what it was last worked out for. */
  protected iceAt: Target | null = null;
  private iceAtKey = '';
  protected hf: number;

  // view
  protected cssW = 1;
  protected cssH = 1;
  protected margin = 0;
  protected dpr = 1;
  protected simW = 1;
  protected simH = 1;
  protected simTop = 0;
  protected hasSimTop = false;

  // state
  tier = 0;
  protected theme: number;
  protected themeTarget: number;
  protected still: boolean;
  protected time = 0;
  protected last = 0;
  protected dirty = true;
  protected lastScroll = -1;

  // pointer (world px)
  protected ptr = { x: -1e4, y: -1e4, px: -1e4, py: -1e4, vx: 0, vy: 0, active: false, fresh: false };
  protected drop = { x: 0, y: 0, r: 0, s: 0 };

  // ice
  /** Where the name's raster rests at scroll 0, in world px. */
  iceRect = { x: 0, y: 0, w: 0, h: 0 };
  /** The lake the sheet covers: its north and south shores, world px. */
  lake = { y0: -1e6, y1: -1e6 };
  /** Scroll distance over which the name melts. */
  meltRange = 600;
  /**
   * Where meltwater runs: the lake's outlet (world px), how far the thread
   * carries on down the first channel, and the stream's width there.
   */
  meltPath = { x: 0, y: 0, reach: 0, w: 0 };
  /** World y where the wide shallows before the ending begin; far away when the page has none. */
  shoalY = 1e9;
  protected melt = 0;
  protected meltRate = 0;
  /** 0..1: how hard the ice is melting right now. It falls to nothing in under a second. */
  protected meltAct = 0;
  /** Called once when the melt completes going down, and when it resets. */
  onMelt: ((done: boolean) => void) | null = null;
  protected meltDone = false;

  // governor
  protected base = 16.7;
  protected samples: number[] = [];
  /** Frame intervals in ms, for the perf harness. */
  frameLog: number[] | null = null;

  constructor(canvas: HTMLCanvasElement, opts: EngineOpts) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('webgl2 unavailable');
    const cbf = gl.getExtension('EXT_color_buffer_float');
    const cbh = gl.getExtension('EXT_color_buffer_half_float');
    if (!cbf && !cbh) throw new Error('float render targets unavailable');
    this.gl = gl;
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.hf = gl.HALF_FLOAT;
    this.singleChannel = !!cbf;
    this.theme = this.themeTarget = opts.theme;
    this.still = opts.still;
    if (opts.coarse) this.tier = 1;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // Probe formats before keeping any resources. The heat pair checks
    // the last format on its first target, before allocating the second.
    freeTarget(gl, makeTarget(gl, 1, 1, this.f16()));
    freeTarget(gl, makeTarget(gl, 1, 1, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }));
    this.heat = new Swap(gl, 256, 192, this.scalar());
    this.freeTriangle = bindTriangle(gl);
  }

  /**
   * Compile the shaders and bake the two tileable textures. One program per
   * task, so the page stays responsive while the world is being prepared.
   */
  async prepare(): Promise<void> {
    const gl = this.gl;
    const src = this.sources();
    for (const k of Object.keys(src)) {
      this.p[k] = compile(gl, src[k], k);
      await new Promise<void>((r) => setTimeout(r, 0));
    }
    this.bake();
  }

  /** The programs this engine runs. A subclass may swap the shading pass for its own. */
  protected sources(): Record<string, string> {
    return {
      bedA: BED_A,
      bedB: BED_B,
      sdBlur: SD_BLUR,
      wave: WAVE,
      iceAt: ICE_AT,
      waveGrad: WAVE_GRAD,
      detail: DETAIL,
      detailCurv: DETAIL_CURV,
      grain: GRAIN,
      snow: SNOW,
      heat: HEAT,
    };
  }

  /** The baked tileable textures. */
  protected bake() {
    const gl = this.gl;
    const rep = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, wrap: gl.REPEAT };
    this.detail = makeTarget(gl, 512, 512, rep);
    this.grain = makeTarget(gl, 256, 256, rep);
    gl.useProgram(this.p.detail.prog);
    drawTo(gl, this.detail);
    gl.useProgram(this.p.grain.prog);
    drawTo(gl, this.grain);
    this.curv = makeTarget(gl, 512, 512, { ...this.f16(), wrap: gl.REPEAT });
    gl.useProgram(this.p.detailCurv.prog);
    drawTo(gl, this.curv);
    this.snow = makeTarget(gl, 512, 512, { ...this.f16(), wrap: gl.REPEAT });
    gl.useProgram(this.p.snow.prog);
    drawTo(gl, this.snow);
    for (const t of [this.detail, this.grain]) this.filterGround(t);
    this.ready = true;
  }

  protected filterGround(t: Target) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  protected f16() {
    const gl = this.gl;
    return { internal: gl.RGBA16F, format: gl.RGBA, type: this.hf };
  }

  /** EXT_color_buffer_half_float alone only guarantees RGBA16F. */
  protected scalar() {
    const gl = this.gl;
    return this.singleChannel ? { internal: gl.R16F, format: gl.RED, type: this.hf } : this.f16();
  }

  /* ---------- inputs ---------- */

  setBed(bed: BedData) {
    const gl = this.gl;
    const sdTex = makeTexture(gl, bed.w, bed.h, {
      internal: gl.R32F,
      format: gl.RED,
      type: gl.FLOAT,
      filter: gl.NEAREST,
      data: bed.sd,
    });
    freeTarget(gl, this.bedA);
    freeTarget(gl, this.bedB);
    this.bedA = makeTarget(gl, bed.w, bed.h, this.f16());
    gl.useProgram(this.p.bedA.prog);
    bindTex(gl, 0, sdTex, this.p.bedA.u.uSd);
    gl.uniform1f(this.p.bedA.u.uSoft, 1 / bed.div);
    drawTo(gl, this.bedA);
    gl.deleteTexture(sdTex);
    const flowTex = makeTexture(gl, bed.w, bed.h, {
      internal: gl.RGBA8,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      data: new Uint8Array(bed.flow.buffer, bed.flow.byteOffset, bed.flow.byteLength),
    });
    this.bedB = makeTarget(gl, bed.w, bed.h, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
    gl.useProgram(this.p.bedB.prog);
    bindTex(gl, 0, flowTex, this.p.bedB.u.uRaw);
    drawTo(gl, this.bedB);
    gl.deleteTexture(flowTex);
    this.bedMeta = { w: bed.w, h: bed.h, div: bed.div, top: bed.top };
    this.iceAtKey = '';
    this.dirty = true;
  }

  setIce(ice: IceInput | null) {
    const gl = this.gl;
    freeTarget(gl, this.iceTex);
    this.iceTex = null;
    this.iceMeta = ice && { minSd: ice.minSd };
    this.iceSerial++;
    if (!ice) return;
    // The opening's pool uses the laid-out plates (setNameRect). A
    // scene band has no letters. Neither needs a second atlas scan.
    const sdTex = makeTexture(gl, ice.w, ice.h, {
      internal: gl.R32F,
      format: gl.RED,
      type: gl.FLOAT,
      filter: gl.NEAREST,
      data: ice.sd,
    });
    // Letters need cleaner normals than banks do: smooth the field first.
    const soft = makeTarget(gl, ice.w, ice.h, { ...this.scalar(), filter: gl.NEAREST });
    gl.useProgram(this.p.sdBlur.prog);
    bindTex(gl, 0, sdTex, this.p.sdBlur.u.uSd);
    drawTo(gl, soft);
    this.iceTex = makeTarget(gl, ice.w, ice.h, this.f16());
    gl.useProgram(this.p.bedA.prog);
    bindTex(gl, 0, soft.tex, this.p.bedA.u.uSd);
    gl.uniform1f(this.p.bedA.u.uSoft, 0);
    drawTo(gl, this.iceTex);
    gl.deleteTexture(sdTex);
    freeTarget(gl, soft);
    this.dirty = true;
  }

  setTheme(t: number, instant = false) {
    this.themeTarget = t;
    if (instant) this.theme = t;
    this.dirty = true;
  }

  setStill(still: boolean) {
    this.still = still;
    this.dirty = true;
  }

  /** Size of the canvas in CSS px, and how much of it is off-screen margin. */
  resize(cssW: number, cssH: number, margin: number, dpr: number) {
    const gl = this.gl;
    this.cssW = cssW;
    this.cssH = cssH;
    this.margin = margin;
    this.dpr = Math.min(Math.max(dpr, 1), 2);
    const bw = Math.max(2, Math.round(cssW * this.dpr));
    const bh = Math.max(2, Math.round(cssH * this.dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    this.allocSim();
    this.dirty = true;
  }

  /** The size of one simulation cell, in world px. */
  protected simCell(): number {
    return TIERS[this.tier].simDiv;
  }

  /** The stretch of the world the simulation covers: on a page, the canvas. */
  protected simSpan(): [number, number] {
    return [this.cssW, this.cssH];
  }

  /** The width of the field the ice is laid out on: on a page, the page's. */
  protected get fieldW(): number {
    return this.cssW;
  }

  /** The pressure cracks' cell in world px; 0 lets the lake's size decide. */
  protected crackCell = 0;
  /** How far the pointer's push reaches, world px. */
  protected ptrRadius = 15;

  protected allocSim() {
    const gl = this.gl;
    const dx = this.simCell();
    const [spanW, spanH] = this.simSpan();
    const w = Math.max(4, Math.ceil(spanW / dx));
    const h = Math.max(4, Math.ceil(spanH / dx) + 2);
    if (this.wave && w === this.simW && h === this.simH) return;
    this.simW = w;
    this.simH = h;
    this.wave?.free(gl);
    freeTarget(gl, this.waveOut);
    freeTarget(gl, this.iceAt);
    // The solver uses exact texelFetch for height/velocity. Only the
    // stream backtrace and the final shading pass use interpolation.
    const o = { ...this.f16(), filter: gl.LINEAR };
    this.iceAt = makeTarget(gl, w, h, { ...this.scalar(), filter: gl.NEAREST });
    this.iceAtKey = '';
    this.wave = new Swap(gl, w, h, o);
    this.waveOut = makeTarget(gl, w, h, o);
    this.hasSimTop = false;
  }

  /* ---------- pointer ---------- */

  pointerMove(worldX: number, worldY: number) {
    const p = this.ptr;
    if (!p.active) {
      p.px = worldX;
      p.py = worldY;
    }
    p.x = worldX;
    p.y = worldY;
    p.active = true;
    p.fresh = true;
  }

  pointerLeave() {
    this.ptr.active = this.ptr.fresh = false;
    this.ptr.vx = this.ptr.vy = 0;
  }

  /** One discrete splash, e.g. a tap on water. */
  splash(worldX: number, worldY: number, radius = 16, strength = 0.9) {
    this.drop = { x: worldX, y: worldY, r: radius, s: strength };
    this.dirty = true;
  }

  /**
   * The state of the sheet at a scroll position. Every number is a function
   * of the melt alone, so scrolling back up refreezes the lake exactly.
   */
  protected iceUniforms(scrollY: number) {
    const ice = this.iceMeta;
    const none = { rect: [0, 0, 0, 0], a: [0, 0, 0, 0], b: [0, 0, 1, 1], c: [0, 0, 0, 0], l: [1, 0, 0, 0], k: 1, box: [0, 0, 1, 1], lake: [this.lake.y0, this.lake.y1, 0, 0], h: 1, shed: 0, n: [1, 0, 0, 0] };
    const m = this.melt;
    if (!ice || !this.iceTex || m >= ICE_GONE) return none;
    // The sheet rides with the camera while it melts, so the melt stays in view.
    const drift = Math.min(scrollY, this.meltRange) * 0.74;
    const r = this.iceRect;
    const half = -ice.minSd;
    const narrow = this.cssW < 860;
    const lakeH = Math.max(1, this.lake.y1 - this.lake.y0);
    // First the sheet only gets wet. Then the letters open from their
    // edges, leads open along the cracks and the sheet lets go of the
    // banks. Half way, the letters run together into one pool. Then it is
    // floes: whole rounded islands that shrink, each in its own time (the
    // shader does that), and all of them gather toward the outlet.
    const wet = smooth(0, 0.15, m);
    const go = smooth(0.15, 0.6, m);
    const late = smooth(0.55, 0.9, m);
    // The name only gets bolder until half way; after that the water it
    // let in takes the ice around it.
    const poolAt = (t: number) => half * 1.1 * smooth(0.5, ISLANDS, t);
    const openAt = (t: number) => half * 0.24 * smooth(0.15, 0.6, t) + poolAt(t);
    const gapAt = (t: number) => (narrow ? 0.55 : 1) * (56 * smooth(0.15, 0.6, t) + 24 * smooth(0.55, 0.9, t));
    const edgeAt = (t: number) => (narrow ? 26 : 34) + 0.4 * poolAt(t);
    const pool = poolAt(m);
    const open = openAt(m);
    const lead = 0.075 * go * go + 0.04 * late;
    const gap = gapAt(m);
    const gather = 1 + 0.35 * smooth(0.5, 0.9, m);
    // The floes are laid out for the lake, not scattered: when the sheet
    // has become islands (ISLANDS) there is one open band of ice between the
    // north shore and the pool the name left. The cells are sized so whole
    // rows of floes lie in that band and whole columns fit the page, which
    // is what leaves a few large floes at every width and never a cut one.
    const drift0 = ISLANDS * this.meltRange * 0.74;
    const bx = this.iceBox;
    const bankM = gapAt(ISLANDS) * 1.6 + 8;
    const poolM = openAt(ISLANDS) + 0.8 * edgeAt(ISLANDS) + 12;
    const bandTop = this.lake.y0 + bankM;
    const band = Math.max(80, r.y + drift0 + (bx[1] - bx[3]) * r.h - poolM - bandTop);
    const cols = Math.max(3, Math.round(this.fieldW / (band * 1.2)));
    const cell = this.fieldW / cols;
    const rows = Math.max(1, Math.floor(band / (cell * 0.95)));
    const cellH = Math.max(band / rows, cell * 0.95);
    const phaseY = 0.5 - (bandTop + (0.5 * band) / rows - (r.y + drift0)) / cellH;
    // Partly melted ice keeps dripping while the page is held still.
    const shed = 0.42 * Math.sin(Math.PI * Math.min(1, m / ICE_GONE)) ** 0.7;
    return {
      rect: [r.x, r.y + drift, r.w, r.h],
      a: [open, lead, m, gap],
      b: [this.meltPath.x, this.lake.y1 - lakeH * 0.16, gather, cell],
      c: [narrow ? 20 : 32, smooth(0.5, 0.55, m), smooth(0.505, 0.57, m), edgeAt(m)],
      k: this.crackCell || Math.max(this.fieldW * 0.42, lakeH * 0.42),
      l: [cellH / cell, (0.2 * band) / rows / cellH, r.x / cell, phaseY],
      box: [bx[0] * r.w, bx[1] * r.h, bx[2] * r.w, bx[3] * r.h],
      lake: [this.lake.y0, this.lake.y1, wet, 1],
      h: narrow ? 13 : 19,
      shed,
      // The name as a melt pond (the flight): half its broadest stroke; how
      // much of a pond it still is (it lies flush with the sheet until the
      // letters have run together, then it has melted through and the sheet's
      // thickness stands round it); and how far each letter's pond has spread
      // past its outline, which the ice field makes uneven, so the ponds join
      // across thinning bridges and never into one ruled shape (the even
      // growth of the page's pool is handed over too, to be left out).
      n: [half, 1 - smooth(0.5, 0.63, m), half * 1.8 * smooth(0.2, 0.62, m) ** 1.7, pool],
    };
  }

  protected bindIce(prog: Program, ice: ReturnType<WaterEngine['iceUniforms']>, sdfUnit: number, snowUnit: number) {
    const gl = this.gl;
    gl.uniform4fv(prog.u.uIce, ice.rect);
    gl.uniform4fv(prog.u.uIceA, ice.a);
    gl.uniform4fv(prog.u.uIceB, ice.b);
    gl.uniform4fv(prog.u.uIceC, ice.c);
    gl.uniform4fv(prog.u.uIceBox, ice.box);
    gl.uniform1f(prog.u.uIceW, this.fieldW);
    gl.uniform1f(prog.u.uIceK, ice.k);
    gl.uniform4fv(prog.u.uIceL, ice.l);
    gl.uniform4fv(prog.u.uLake, ice.lake);
    if (prog.u.uIceN) gl.uniform4fv(prog.u.uIceN, ice.n);
    bindTex(gl, sdfUnit, (this.iceTex ?? this.grain).tex, prog.u.uIceSdf);
    bindTex(gl, snowUnit, this.snow.tex, prog.u.uSnow);
  }

  private heatLeft = 0;
  private heatElapsed = 0;

  protected simulate(dt: number, top: number) {
    const gl = this.gl;
    const dx = this.simCell();
    const newTop = Math.floor(top / dx) * dx - dx;
    let shift = 0;
    if (this.hasSimTop) shift = Math.round((newTop - this.simTop) / dx);
    this.simTop = newTop;
    this.hasSimTop = true;
    const sim = [this.simTop, dx, this.simW, this.simH];
    const bed = this.bedMeta;
    const ice = this.iceUniforms(this.lastScroll);

    // Pointer segment and speed.
    const p = this.ptr;
    if (p.active && p.fresh) {
      const elapsed = Math.max(1 / 240, dt);
      const vx = (p.x - p.px) / elapsed;
      const vy = (p.y - p.py) / elapsed;
      const blend = 1 - 0.5 ** (elapsed * 60);
      p.vx += (vx - p.vx) * blend;
      p.vy += (vy - p.vy) * blend;
    } else {
      const decay = 0.8 ** (dt * 60);
      p.vx *= decay;
      p.vy *= decay;
    }
    const force = p.active && p.fresh ? strokeForce(p.x - p.px, p.y - p.py, p.vx, p.vy, dt) : null;
    const seg = [p.px, p.py, p.x, p.y];

    const common = (prog: Program, unit: number) => {
      gl.uniform4fv(prog.u.uSim, sim);
      gl.uniform3f(prog.u.uBedSize, bed.w, bed.h, bed.top);
      gl.uniform1f(prog.u.uBedDiv, bed.div);
      bindTex(gl, unit, this.bedA!.tex, prog.u.uBedA);
      bindTex(gl, unit + 1, this.bedB!.tex, prog.u.uBedB);
    };

    // Once the sheet leaves the window, apply the elapsed cooling on
    // the first frame back. Cold ice needs no ping-pong pass.
    const on = p.active && ice.rect[2] > 0 && p.y >= this.lake.y0 && p.y <= this.lake.y1;
    if (on || this.heatLeft > 0) this.heatElapsed += dt;
    if (on || (ice.rect[2] > 0 && this.heatLeft > 0)) {
      const pr = this.p.heat;
      gl.useProgram(pr.prog);
      bindTex(gl, 0, this.heat.read.tex, pr.u.uHeat);
      const lh = Math.max(1, this.lake.y1 - this.lake.y0);
      gl.uniform3f(pr.u.uPtr, on ? p.x / this.fieldW : -9, on ? (p.y - this.lake.y0) / lh : -9, lh / this.fieldW);
      gl.uniform2f(pr.u.uDt, this.heatElapsed, dt);
      this.heatLeft = on ? 24 : Math.max(0, this.heatLeft - this.heatElapsed);
      this.heatElapsed = 0;
      drawTo(gl, this.heat.write);
      this.heat.swap();
    }

    // The ice field over the window: worked out again only when the sheet or the window has changed.
    if (ice.rect[2] > 0) {
      const key = `${sim.join()}|${this.iceSerial}|${ice.rect.join()}|${ice.a.join()}|${ice.b.join()}|${ice.c.join()}|${ice.k}|${ice.l.join()}|${ice.box.join()}|${ice.lake.join()}|${ice.n.join()}|${this.iceKey()}`;
      if (key !== this.iceAtKey) {
        this.iceAtKey = key;
        const ia = this.p.iceAt;
        gl.useProgram(ia.prog);
        common(ia, 1);
        this.bindIce(ia, ice, 3, 5);
        bindTex(gl, 4, this.detail.tex, ia.u.uDetail);
        drawTo(gl, this.iceAt);
      }
    }

    // Waves: fixed substeps of 1/120 s keep the wave speed frame-rate independent.
    const steps = Math.max(1, Math.min(3, Math.round(dt * 120)));
    const sub = dt / steps;
    const w = this.p.wave;
    gl.useProgram(w.prog);
    common(w, 1);
    gl.uniform1f(w.u.uDt, sub);
    gl.uniform4fv(w.u.uPtr, seg);
    gl.uniform1f(w.u.uStrokeSpeed, force?.speed ?? 0);
    gl.uniform1f(w.u.uFlowSpeed, FLOW_SPEED);
    gl.uniform4fv(w.u.uIce, ice.rect);
    gl.uniform4fv(w.u.uLake, ice.lake);
    bindTex(gl, 3, this.iceAt!.tex, w.u.uIceAt);
    gl.uniform1f(w.u.uIceDrip, ice.rect[2] > 0 ? Math.min(this.meltRate, 1.2) + ice.shed : 0);
    gl.uniform1f(w.u.uAmbient, 1);
    bindTex(gl, 4, this.detail.tex, w.u.uDetail);
    for (let i = 0; i < steps; i++) {
      bindTex(gl, 0, this.wave!.read.tex, w.u.uWave);
      gl.uniform2f(w.u.uShift, 0, i === 0 ? shift : 0);
      gl.uniform1f(w.u.uTime, this.time + i * sub);
      gl.uniform1f(w.u.uFrameDt, i === 0 ? dt : 0);
      gl.uniform2f(w.u.uPtrForce, i === 0 && force ? force.push : 0, this.ptrRadius);
      const d = this.drop;
      gl.uniform4f(w.u.uDrop, d.x, d.y, d.r, i === 0 ? d.s : 0);
      drawTo(gl, this.wave!.write);
      this.wave!.swap();
    }
    this.drop.s = 0;
    const g = this.p.waveGrad;
    gl.useProgram(g.prog);
    bindTex(gl, 0, this.wave!.read.tex, g.u.uWave);
    gl.uniform1f(g.u.uInvCell, 1 / dx);
    drawTo(gl, this.waveOut);

    p.px = p.x;
    p.py = p.y;
    p.fresh = false;
  }

  /** Whatever else the ice field's uniforms depend on (a subclass that sets more of them says so here). */
  protected iceKey(): string {
    return '';
  }
  /** Counts the name's rasters: a new one is a new field. */
  private iceSerial = 0;

  protected palette(): Palette {
    const a = PALETTES.light;
    const b = PALETTES.dark;
    const t = this.theme;
    if (t <= 0) return a;
    if (t >= 1) return b;
    const out: Record<string, number[]> = {};
    for (const k of Object.keys(a) as (keyof Palette)[]) out[k] = mix3(a[k] as number[], b[k] as number[], t);
    return out as unknown as Palette;
  }

  /** The governor: the flight's own (see flight.ts). Resolution is never touched. */
  protected govern(ms: number) {
    void ms;
  }

  get info() {
    return {
      tier: this.tier,
      dpr: this.dpr,
      backing: [this.canvas.width, this.canvas.height],
      sim: [this.simW, this.simH],
      melt: this.melt,
      margin: this.margin,
      cssH: this.cssH,
    };
  }

  destroy() {
    const gl = this.gl;
    this.freeTriangle();
    this.wave?.free(gl);
    this.heat.free(gl);
    for (const t of [this.waveOut, this.iceAt, this.bedA, this.bedB, this.iceTex, this.detail, this.grain, this.curv, this.snow]) freeTarget(gl, t);
    for (const k of Object.keys(this.p)) gl.deleteProgram(this.p[k].prog);
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** The melt at which the last floe is gone. The rest of the scroll range is open water. */
export const ICE_GONE = 0.9;
/** The melt at which the sheet has become separate floes. */
const ISLANDS = 0.58;

/** Speed of the current where the flow map is 1, in CSS px per second. */
export const FLOW_SPEED = 78;

/** Warmth left by the pointer on the ice. It soaks in, then refreezes. */
const HEAT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uHeat;
uniform vec3 uPtr;   // xy: pointer in ice uv, z: aspect (h / w)
uniform vec2 uDt;   // elapsed cooling, current contact
void main() {
  float h = texture(uHeat, vUv).r;
  h *= exp(-uDt.x * 0.45);
  vec2 d = (vUv - uPtr.xy) * vec2(1.0, uPtr.z);
  float g = exp(-dot(d, d) / 0.0009);
  h = min(h + g * uDt.y * 1.3, 1.0);
  o = vec4(h, 0.0, 0.0, 1.0);
}`;
