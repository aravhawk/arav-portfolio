/**
 * The one frame loop. Smooth scroll, the water engine and any scroll-linked
 * reveal subscribe here, so there is a single requestAnimationFrame owner and
 * everything reads the same clock. It stops while the tab is hidden.
 */

type FrameFn = (now: number) => void;

type Subscriber = { fn: FrameFn | null; order: number };

const subs: Subscriber[] = [];
let raf = 0;
let listening = false;

function loop(now: number) {
  raf = requestAnimationFrame(loop);
  // A subscriber may unsubscribe itself or another during the frame: walk a copy so none is skipped,
  // and skip any that left before its turn.
  const list = subs.slice();
  for (let i = 0; i < list.length; i++) {
    const sub = list[i];
    if (!sub.fn) continue;
    try {
      sub.fn(now);
    } catch (error) {
      // Report failures as separate animation callbacks would, without skipping the rest of the frame.
      if (typeof reportError === 'function') reportError(error);
      else queueMicrotask(() => { throw error; });
    }
  }
}

function start() {
  if (raf || !subs.length || document.hidden) return;
  raf = requestAnimationFrame(loop);
}

function stop() {
  if (!raf) return;
  cancelAnimationFrame(raf);
  raf = 0;
}

/**
 * Subscribe to the frame loop. Lower `order` runs first (scroll before
 * rendering). Returns an unsubscribe function.
 */
export function onFrame(fn: FrameFn, order = 0): () => void {
  if (!listening) {
    listening = true;
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  }
  const sub: Subscriber = { fn, order };
  subs.push(sub);
  subs.sort((a, b) => a.order - b.order);
  start();
  return () => {
    sub.fn = null;
    const i = subs.indexOf(sub);
    if (i >= 0) subs.splice(i, 1);
    if (!subs.length) stop();
  };
}
