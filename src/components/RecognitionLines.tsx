import { RECOGNITION } from '@/content/projects';
import type { SiteMetrics } from '@/lib/metrics';

/**
 * What he is recognised for, as the `<li>`s of a list: one short line each, the same on the home page and on /work.
 * There are no counts here (the stations count); the props the two pages pass are kept as they were.
 */
export function RecognitionLines({ linkClass }: { m: SiteMetrics; countClass?: string; linkClass?: string }) {
  return (
    <>
      <li>{RECOGNITION.devday}.</li>
      <li>
        Featured in{' '}
        <a className={linkClass} href={RECOGNITION.press.href} target="_blank" rel="noopener noreferrer" data-track="recognition" data-track-id="press">
          {RECOGNITION.press.outlet}
        </a>
        , {RECOGNITION.press.when}.
      </li>
      <li>{RECOGNITION.veritas}.</li>
      <li>{RECOGNITION.vex}.</li>
    </>
  );
}
