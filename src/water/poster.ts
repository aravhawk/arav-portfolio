/**
 * The first paint's still: which one a window shows. There is one to a band
 * of window shapes and to a theme (see posterBands in camera.ts and
 * scripts/capture-poster.mts). It is chosen before the first paint by a
 * small script in the page itself (`posterBoot`), and again by the flight's
 * stage when the page is come to from another (`pickPoster`): both write
 * the band on the document (`data-poster`) and the still's address in
 * `--poster`, so the stylesheet shows it and the flight draws its first
 * frame from that band's camera.
 */

import { LOAD_KEY, PLAIN_VIEW, armLoad } from './load-steps';

const DIR = '/media/poster';

/** What both choosers run: `B` is every band as [id, lo, hi]. Self-contained, so it can be written into the page as text. */
function choose(B: [string, number, number][], dir: string) {
  const d = document.documentElement;
  const a = (d.clientWidth || window.innerWidth) / Math.max(window.innerHeight, d.clientHeight, 1);
  let id = a < B[0][1] ? B[0][0] : B[B.length - 1][0];
  for (let i = 0; i < B.length; i++) if (a >= B[i][1] && a < B[i][2]) id = B[i][0];
  const t = d.dataset.theme === 'dark' ? 'dark' : 'light';
  const u = dir + '/' + id + '-' + t;
  d.dataset.poster = id;
  d.style.setProperty('--poster', "image-set(url('" + u + ".avif') type('image/avif'), url('" + u + ".webp') type('image/webp'))");
  // (Ask for the still now, ahead of the stylesheet that shows it. A browser without AVIF skips a preload of that type.)
  if (!document.querySelector('link[data-poster-preload]')) {
    const l = document.createElement('link');
    l.rel = 'preload';
    l.as = 'image';
    l.type = 'image/avif';
    l.href = u + '.avif';
    l.setAttribute('fetchpriority', 'high');
    l.setAttribute('data-poster-preload', '');
    document.head.appendChild(l);
  }
}

/** Calculated on the server so the first paint doesn't import the flight. */
export type PosterTable = [string, number, number][];

/** Choose the still for this window and theme. */
export function pickPoster(table: PosterTable) {
  choose(table, DIR);
}

/**
 * The page's own first script, as text: it chooses the still before the first paint, and sets the first frame's
 * words in that same paint. (What the page is for is read in its first frame, not after the picture's entrance.)
 * It also arms the loading sequence, so a first visit's ice core is in that paint too (load-steps.ts).
 */
export function posterBoot(table: PosterTable): string {
  return `(function(){if(matchMedia(${JSON.stringify(PLAIN_VIEW)}).matches){document.documentElement.dataset.flight="off";return}try{(${choose.toString()})(${JSON.stringify(table)},${JSON.stringify(DIR)})}catch(e){}document.documentElement.setAttribute('data-hero-words','');try{(${armLoad.toString()})(${JSON.stringify(LOAD_KEY)})}catch(e){}})()`;
}
