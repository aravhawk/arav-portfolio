import { type NameCut, nameMask } from './name';
import { type DistanceMask, scaledDistance } from './sdf';
import { loadFace, type WorkerFont } from './worker-font';

export type NameJob = { font: WorkerFont; cut: NameCut };

/** In the common case the two large RGBA rasters never leave the
 * worker. Only the row layout and final distance field cross over. */
self.onmessage = async ({ data }: MessageEvent<NameJob | DistanceMask>) => {
  try {
    if ('font' in data) {
      const { mask, glyphs } = nameMask(await loadFace(data.font), data.cut);
      const { w, h } = mask;
      const { sd, min } = scaledDistance(mask);
      (self as unknown as Worker).postMessage({ glyphs, ice: { sd, w, h, minSd: min } }, [sd.buffer]);
    } else {
      const result = scaledDistance(data);
      (self as unknown as Worker).postMessage(result, [result.sd.buffer]);
    }
  } catch {
    // The page can still supply a canvas and its own font set.
    self.postMessage(null);
  }
};
