/**
 * What the flight and the inner pages' scene band share that is not the
 * engine: the handle a mounted world puts on the window for the checks, and
 * the distance transforms (in a worker when there is one).
 *
 * (The page's own top-down water, which this file used to mount, is gone:
 * the home page is the flight (flight.ts) and every inner page opens on a
 * band of the same world (scene-band.ts).)
 */

import { type BedData, BedPainter } from './bed';
import { boardMask, boardReady } from './board';
import type { BoardJob } from './board.worker';
import type { IceInput, WaterEngine } from './engine';
import type { FlightEngine } from './flight';
import { LAKE, OUTLET, SHOAL_Y, TRIBS, WORLD, paintWorld, tribWidth } from './world';
import { nameMask, type NameCut } from './name';
import { scaledDistance, type DistanceMask } from './sdf';
import type { NameJob } from './sdf.worker';
import type { WorkerFont } from './worker-font';

export interface StageHandle {
  destroy(): void;
  engine: WaterEngine;
  rebuild(): void;
}

/** One job per worker. Tearing down an OffscreenCanvas worker can
 * synchronously drain the GPU process. During startup, wait to release
 * it until the driver has finished the first draws. */
async function runWorker<T>(worker: Worker, data: unknown, ready?: Promise<void>, signal?: AbortSignal) {
  let abort: (() => void) | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      if (signal) {
        signal.throwIfAborted();
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
      }
      worker.onmessage = (event: MessageEvent<T>) => resolve(event.data);
      worker.onerror = reject;
      worker.onmessageerror = reject;
      worker.postMessage(data);
    });
  } finally {
    if (abort) signal?.removeEventListener('abort', abort);
    const release = () => worker.terminate();
    if (ready) void ready.then(release, release);
    else release();
  }
}

/**
 * The home page and scene bands use the same world. Do the CPU work while
 * the driver links its programs, then upload only if the view is still here.
 */
type Carving = BedData & { inclusions?: Uint8Array };

export async function carveBed(engine: FlightEngine, coarse: boolean, tribs?: number[], ready?: Promise<void>, signal?: AbortSignal, bandY?: number): Promise<Carving> {
  const rows = Math.min(engine.maxTexture, coarse ? 4096 : 8192) - 8;
  // (Coarser than this the banks lose their curves: a bilinear texel's straight facets show along the waterline.)
  const cells = (coarse ? 1.2e6 : 3.0e6) * (WORLD.h / 12400);
  const div = Math.max(3, WORLD.h / rows, Math.sqrt((WORLD.w * WORLD.h) / cells));
  // Bands stay at one station. Keep the moving wave field, the full
  // distance transform margin and the bank beyond the camera's aim.
  const top = bandY === undefined ? 0 : Math.max(0, Math.floor((bandY - 2600) / div) * div);
  const bottom = bandY === undefined ? WORLD.h : Math.min(WORLD.h, bandY + 6000);
  const height = bottom - top;
  const counts = tribs?.length ? tribs : undefined;
  const gate = engine.gate;
  if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('./bed.worker.ts', import.meta.url), { type: 'module' });
      return await runWorker<Carving>(worker, { div, top, height, counts, gate, initial: !!ready }, ready, signal);
    } catch {
      // Some browsers expose OffscreenCanvas without a 2D worker context.
    }
  }

  // A cancelled visit must not restart a worker's job on the main thread.
  signal?.throwIfAborted();
  const painter = new BedPainter(WORLD.w, height, div, top);
  const tick = () => new Promise<void>((res) => setTimeout(res, 0));
  paintWorld(painter, counts, gate);
  await tick();
  const r = painter.rasters();
  const sd = await solveDistance({ alpha: r.mask, w: painter.w, h: painter.h, clamp: r.clampTexels, scale: painter.div }, signal);
  await tick();
  return { ...painter.assemble(sd.sd, r.flow), inclusions: ready ? (await import('./ice-inclusions')).inclusionPixels() : undefined };
}

export function installBed(engine: FlightEngine, bed: Carving, tribs?: number[]) {
  if (bed.inclusions) engine.setInclusions(bed.inclusions);
  engine.setBed(bed);
  engine.shoalY = SHOAL_Y;
  (tribs?.length ? tribs : [9, 5, 3, 2, 1, 1, 1]).slice(0, TRIBS.length).forEach((n, i) => (engine.tribW[i] = tribWidth(n)));
  engine.lake = { y0: LAKE.y0, y1: LAKE.y1 };
  engine.meltPath = { x: OUTLET.x, y: OUTLET.y, reach: 900, w: OUTLET.w };
}

// next/font gives each file a content hash. Resolve its same-origin
// URL from the face instead of packaging a second copy.
function workerFont(variable: string): WorkerFont | undefined {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return;
  const family = getComputedStyle(document.documentElement).getPropertyValue(variable).split(',')[0].trim().replace(/['"]/g, '');
  for (const sheet of document.styleSheets) {
    if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule) || rule.style.fontFamily.replace(/['"]/g, '') !== family) continue;
      const src = rule.style.getPropertyValue('src').match(/url\(["']?([^"')]+)/)?.[1];
      if (!src) continue;
      const url = new URL(src, sheet.href ?? document.baseURI);
      if (url.origin === location.origin) return { url: url.href, weight: rule.style.fontWeight };
    }
  }
}

/** Only a view of the rock pool needs its large table. The shader can
 * sample these bytes immediately, without reading back a GPU canvas. */
export async function prepareBoard(aspect: number, devW: number, max: number) {
  try {
    const font = workerFont('--f-spline');
    if (font) {
      const worker = new Worker(new URL('./board.worker.ts', import.meta.url), { type: 'module' });
      const mask = await runWorker<ReturnType<typeof boardMask> | null>(worker, { aspect, devW, max, font } satisfies BoardJob);
      if (mask) return mask;
    }
  } catch {
    // A restricted stylesheet or unavailable worker can use the page's font.
  }
  await boardReady();
  return boardMask(aspect, devW, max);
}

/** A browser without worker fonts can still do the transform on a
 * worker. Keep the source until it succeeds, in case workers are blocked. */
async function solveDistance(job: DistanceMask, signal?: AbortSignal) {
  signal?.throwIfAborted();
  try {
    const worker = new Worker(new URL('./sdf.worker.ts', import.meta.url), { type: 'module' });
    const result = await runWorker<ReturnType<typeof scaledDistance> | null>(worker, job, undefined, signal);
    if (result) return result;
  } catch {
    // Use the same calculation on the page.
  }
  signal?.throwIfAborted();
  return scaledDistance(job);
}

type Letters = { glyphs: ReturnType<typeof nameMask>['glyphs']; ice: IceInput };

export async function prepareName(cut: NameCut, ready: Promise<void>, signal: AbortSignal): Promise<Letters> {
  try {
    const font = workerFont('--f-orbiter');
    if (font) {
      const worker = new Worker(new URL('./sdf.worker.ts', import.meta.url), { type: 'module' });
      const result = await runWorker<Letters | null>(worker, { font, cut } satisfies NameJob, ready, signal);
      if (result) return result;
    }
  } catch {
    // Use the document's fonts and canvas below.
  }
  signal.throwIfAborted();
  const family = getComputedStyle(document.documentElement).getPropertyValue('--f-orbiter').trim() || getComputedStyle(document.body).fontFamily;
  try {
    await Promise.race([document.fonts.load(`${cut.weight} 100px ${family}`, 'ARAVJIN'), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    // The fallback face is drawn instead.
  }
  signal.throwIfAborted();
  const { glyphs, mask } = nameMask(family, cut);
  const { sd, min } = await solveDistance(mask, signal);
  return { glyphs, ice: { sd, w: mask.w, h: mask.h, minSd: min } };
}
