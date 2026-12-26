'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { type PosterTable, pickPoster } from '@/water/poster';
import { LOAD_KEY, PLAIN_VIEW, armLoad } from '@/water/load-steps';
import type { FlightHandle } from '@/water/flight';

declare global {
  interface Window {
    __flight?: FlightHandle;
  }
}

/**
 * The flight's world: one fixed canvas behind the page. Loaded after first
 * paint, like the page's water. If WebGL2 or float targets are missing,
 * nothing mounts and the sections stack as a plain page.
 */
export function FlightStage({ posters, slab, sheet, tribs, cols, face }: { posters: PosterTable; slab: string; sheet: string; tribs: string; cols: string; face: string }) {
  const root = useRef<HTMLDivElement>(null);

  // The first paint's still. The page's own first script chooses it on a fresh load; coming here from another page
  // nothing has, so it is chosen now, before the paint. It follows the theme for as long as it may be seen.
  useLayoutEffect(() => {
    // (And the loading sequence, armed by that same script on a fresh load: here when the page is come to from another.)
    const media = window.matchMedia(PLAIN_VIEW);
    const { load, picture } = document.documentElement.dataset;
    if (!media.matches && !window.__flightWait?.expired && load === undefined && picture === undefined) armLoad(LOAD_KEY);
    const choose = () => {
      if (!media.matches) pickPoster(posters);
    };
    choose();
    media.addEventListener('change', choose);
    window.addEventListener('themechange', choose);
    window.addEventListener('resize', choose);
    return () => {
      media.removeEventListener('change', choose);
      window.removeEventListener('themechange', choose);
      window.removeEventListener('resize', choose);
    };
  }, [posters]);

  useEffect(() => {
    const controller = window.__flightWait?.controller ?? new AbortController();
    let handle: FlightHandle | null = null;
    let stopLoading: (() => void) | undefined;
    const el = root.current;
    if (!el) return;
    const media = window.matchMedia(PLAIN_VIEW);
    const html = document.documentElement;
    // A late renderer must not replace the plain page under a reader's focus.
    const stopped = () => controller.signal.aborted;
    const plain = () => {
      stopLoading?.();
      html.dataset.flight = 'off';
      html.removeAttribute('data-load');
    };
    const dispose = () => {
      handle?.engine.canvas.removeEventListener('webglcontextlost', lost);
      handle?.destroy();
      handle = null;
      delete window.__flight;
      delete window.__water;
    };
    const lost = () => {
      dispose();
      plain();
    };
    let started = false;
    const sync = () => {
      // A hidden canvas cannot draw the frame that releases the page.
      // An already live one is paused by its visibility observer.
      if (media.matches) return plain();
      if (handle) {
        html.dataset.flight = 'on';
        handle.rebuild();
        return;
      }
      if (started || stopped()) return;
      started = true;
      import('@/water/flight')
        .then(({ mountFlight, loadDrop }) => {
          if (stopped()) return null;
          stopLoading = loadDrop;
          return mountFlight(el, controller.signal);
        })
        .then((h) => {
          if (!h) return;
          if (stopped()) {
            h.destroy();
            return;
          }
          handle = h;
          if (h.engine.gl.isContextLost()) return lost();
          h.engine.canvas.addEventListener('webglcontextlost', lost);
          if (media.matches) plain();
          window.__flight = h;
          // The checks and the capture tools read the engine here on every page.
          window.__water = h as unknown as Window['__water'];
        })
        .catch((err) => {
          if (stopped()) return;
          if (process.env.NODE_ENV !== 'production') console.warn(err);
          plain();
        });
    };
    media.addEventListener('change', sync);
    const idle = window.requestIdleCallback ? window.requestIdleCallback(sync, { timeout: 600 }) : window.setTimeout(sync, 60);
    return () => {
      controller.abort();
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      media.removeEventListener('change', sync);
      if (!handle) stopLoading?.();
      window.clearTimeout(window.__flightWait?.timer);
      delete window.__flightWait;
      dispose();
      delete html.dataset.flight;
      html.removeAttribute('data-load');
    };
  }, []);

  return (
    <div ref={root} className="flight-root" data-slab={slab} data-sheet={sheet} data-tribs={tribs} data-cols={cols} data-face={face} aria-hidden="true">
      {/* The first paint: a still of the scene's own first frame, under the canvas (see flight.css). */}
      <div className="fl-poster" />
    </div>
  );
}
