/**
 * What a visit to the home page waits for before its picture is live, as the reader is told it: the steps the
 * flight really takes behind its still (`prepare` and `mountFlight` in flight.ts), in order, each with the words
 * it is named by and what it was measured to take on a first visit (ms, an Apple M4, a 1440 by 900 window:
 * `scripts/flight-benchmark.mts`, cold driver cache). A step's measure sets how much of the blue hour lifts
 * when it is done (page.tsx, `.fl-load` and the grade in flight.css; load.ts).
 *
 * This file is in the page's first script, so it holds no more than the table and the few lines that arm the
 * sequence before the first paint.
 */

export const LOAD_STEPS = [
  { id: 'fetch', says: 'Fetching the flight', ms: 120 },
  { id: 'shaders', says: 'Compiling shaders', ms: 330 },
  { id: 'bake', says: 'Baking snow and ranges', ms: 560 },
  { id: 'build', says: 'Building the river', ms: 3000 },
  { id: 'bed', says: 'Carving the riverbed', ms: 25 },
  { id: 'name', says: 'Cutting the name', ms: 40 },
  { id: 'first', says: 'Drawing the first frame', ms: 160 },
] as const;

export type LoadId = (typeof LOAD_STEPS)[number]['id'];

/** Where the page remembers that this browser's driver has built the flight's programs before. */
export const LOAD_KEY = 'fl-built';
/** Match the media queries that hide the flight canvas in flight.css. */
export const PLAIN_VIEW = 'print, (forced-colors: active)';

declare global {
  interface Window {
    /** The inline poster script and the renderer share one deadline per visit. */
    __flightWait?: { timer: number; expire: () => void; readonly expired: boolean; controller: AbortController };
  }
}

/**
 * Arm the sequence: self-contained, so it can be written into the page as text and run before the first paint.
 * `cold` is a first visit (the core is in the first paint); `warm` is a reader who has been here, whose wait is
 * about a second (the core stays out unless the wait turns out long: see flight.css). While either stands the
 * page is held at its top, where the picture will come up (`overflow` in flight.css; `prevent` for the smooth
 * scrolling in Runtime.tsx). If the flight's script never arrives, the page is let go.
 */
export function armLoad(key: string) {
  const d = document.documentElement;
  let seen = null;
  try {
    seen = localStorage.getItem(key);
  } catch {
    // No storage: a first visit.
  }
  d.setAttribute('data-load', seen ? 'warm' : 'cold');
  window.clearTimeout(window.__flightWait?.timer);
  const controller = new AbortController();
  const wait = {
    timer: 0,
    controller,
    get expired() { return controller.signal.aborted; },
    expire() {
      if (!d.hasAttribute('data-load')) return;
      controller.abort();
      d.dataset.flight = 'off';
      d.removeAttribute('data-load');
    },
  };
  window.__flightWait = wait;
  wait.timer = window.setTimeout(wait.expire, 10000);
}
