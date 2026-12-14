import { boardMask } from './board';
import { loadFace, type WorkerFont } from './worker-font';

export interface BoardJob {
  aspect: number;
  devW: number;
  max: number;
  font: WorkerFont;
}

self.onmessage = async ({ data }: MessageEvent<BoardJob>) => {
  try {
    const mask = boardMask(data.aspect, data.devW, data.max, await loadFace(data.font));
    (self as unknown as Worker).postMessage(mask, [mask.pixels.buffer]);
  } catch {
    // The main thread can still use the document's fonts.
    self.postMessage(null);
  }
};
