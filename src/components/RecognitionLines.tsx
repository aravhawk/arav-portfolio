import { LiveNumber } from '@/components/LiveNumber';
import { RECOGNITION } from '@/content/projects';
import { formatAsOf, type SiteMetrics } from '@/lib/metrics';

/**
 * What he is recognised for, as the `<li>`s of a list: one short line each, the same on the home page and on /work.
 * The three counts are live readouts with no tip and no "as of": when they were read is said once, at the page's
 * foot. A count that cannot be read leaves its line out rather than show a guess.
 */
export function RecognitionLines({ m, countClass, linkClass }: { m: SiteMetrics; countClass?: string; linkClass?: string }) {
  const count = (value: number, source: string, asOf: string, what: string) => (
    <LiveNumber className={countClass} value={value} from={value} source={source} asOf={formatAsOf(asOf)} what={what} tip={false} />
  );
  const downloads = m.npm.allTime.value;
  const upstream = m.mergedPrs.byRepo.find((r) => r.repo === RECOGNITION.upstreamRepo);
  const year = m.contributions.byYear[RECOGNITION.year];
  return (
    <>
      <li>{RECOGNITION.devday}.</li>
      <li>
        Featured in{' '}
        <a className={linkClass} href={RECOGNITION.press.href} target="_blank" rel="noopener noreferrer">
          {RECOGNITION.press.outlet}
        </a>
        , {RECOGNITION.press.when}.
      </li>
      {downloads ? (
        <li>
          {count(downloads, m.npm.allTime.source, m.npm.allTime.asOf, `npm downloads of ${RECOGNITION.npmPackage}`)} npm
          downloads of {RECOGNITION.npmPackage}.
        </li>
      ) : null}
      {upstream ? (
        <li>
          {count(upstream.count, upstream.url, m.mergedPrs.upstream.asOf, `merged pull requests to ${RECOGNITION.upstreamRepo}`)}{' '}
          merged pull requests to {RECOGNITION.upstreamRepo}.
        </li>
      ) : null}
      <li>{RECOGNITION.askAround}.</li>
      <li>{RECOGNITION.veritas}.</li>
      {year ? (
        <li>
          {count(year, m.contributions.total.source, m.contributions.total.asOf, `GitHub contributions in ${RECOGNITION.year}`)}{' '}
          GitHub contributions in {RECOGNITION.year}.
        </li>
      ) : null}
    </>
  );
}
