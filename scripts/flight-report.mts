#!/usr/bin/env node
/**
 * Rebuild the home page comparison from two production runs. Keep the
 * ordinary visits separate from network logging and GPU instrumentation.
 *   node scripts/flight-report.mts <before> <after>
 * See docs/site-system/flight-measurements.md for the input commands.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Frames = { fps: number; p95: number; worst: number; calls: number };
type Visit = {
  live: number; inp: number; tasks: number; taskMs: number;
  loadJS: number; loadRawJS: number; loadAssets: number; loadBytes: number;
  peak: number; memory: number;
  hero: Frames; travel: Frames; sea: Frames;
};

function percentile(values: number[], fraction = 0.5) {
  if (!values.length || !values.every(Number.isFinite)) throw Error('Missing or invalid measurements');
  return values.sort((a, b) => a - b)[Math.ceil(fraction * values.length) - 1];
}

const [before, after] = process.argv.slice(2);
if (!before || !after) throw Error('Expected two benchmark directories, before and after');
const bytes = (value: number) => value.toLocaleString('en-US');
const ms = (value: number) => Math.round(value) + ' ms';

function column(directory: string, device: 'desktop' | 'mobile') {
  const read = (name: string) => JSON.parse(readFileSync(join(directory, name + '.json'), 'utf8'));
  const flight = (suffix: string) => read(device + '-light-' + suffix);
  const runs = [1, 2, 3];
  const cold: Visit[] = runs.map(i => flight('cold-' + i).metrics);
  const median = (get: (v: Visit) => number) => percentile(cold.map(get));
  const frames = (k: 'hero' | 'travel' | 'sea') =>
    median(v => v[k].fps).toFixed(1) + ' / ' + median(v => v[k].p95).toFixed(1);
  const lighthouse = runs.map(i => {
    const name = 'lh-' + device + '-' + i;
    const report = read(name);
    // An error response can remove the largest picture and make LCP
    // look much faster. Reject incomplete visits before taking medians.
    if (report.runtimeError) throw Error(name + ': ' + report.runtimeError.message);
    const requests: { statusCode: number; url: string }[] = report.audits['network-requests'].details.items;
    const failed = requests.find(r => r.statusCode >= 400);
    if (failed) throw Error(name + ': HTTP ' + failed.statusCode + ' for ' + failed.url);
    return report;
  });
  const score = (k: string) => Math.round(100 * percentile(lighthouse.map(r => r.categories[k].score)));
  const audit = (k: string) => percentile(lighthouse.map(r => r.audits[k].numericValue));
  const network = flight('cold-network-1');
  const native = flight('cold-native-1');
  // An asynchronous query can arrive after the section has ended.
  // Group samples by when their draw started, ignoring unusable timers.
  function timers(start: number, end = Infinity) {
    const rows: number[][] = native.profile.filter(([t, , , , gpu]) => t >= start && t < end && gpu > 0);
    const gpu = rows.map(r => r[4]);
    return {
      gpu: percentile(gpu).toFixed(2) + ' / ' + percentile(gpu, 0.95).toFixed(2),
      cpu: percentile(rows.map(r => r[3]), 0.95).toFixed(1),
    };
  }
  const travel = timers(native.travel, native.sea);
  return {
    'Lighthouse performance / accessibility / SEO': ['performance', 'accessibility', 'seo'].map(score).join(' / '),
    'LCP': ms(audit('largest-contentful-paint')),
    'Lab INP': ms(median(v => v.inp)),
    'CLS': audit('cumulative-layout-shift').toFixed(4),
    'TBT': ms(audit('total-blocking-time')),
    'First interactive scene, cold': ms(median(v => v.live)),
    'Cold scene with network throttling': device === 'mobile' ? ms(percentile(runs.map(i => flight('cold-cellular-' + i).metrics.live))) : '—',
    'Repeat visit, one run': ms(flight('warm-1').metrics.live),
    'Initial JS including workers, bytes': bytes(network.bytes),
    'Document JS encoded / decoded, bytes': [median(v => v.loadJS), median(v => v.loadRawJS)].map(bytes).join(' / '),
    'Initial images and fonts, bytes': bytes(median(v => v.loadAssets)),
    'Initial document resources, bytes': bytes(median(v => v.loadBytes)),
    'Full scroll JS including workers, bytes': bytes(network.fullJS),
    'Full scroll images and fonts, bytes': bytes(network.fullAssets),
    'Long tasks, count / total ms': median(v => v.tasks) + ' / ' + median(v => v.taskMs),
    'Opening with input, fps / p95 ms': frames('hero'),
    'Full scroll, fps / p95 ms': frames('travel'),
    'Sea, fps / p95 ms': frames('sea'),
    'Worst sea frame': median(v => v.sea.worst).toFixed(1) + ' ms',
    'Draw calls per frame, opening / scroll / sea': [median(v => v.hero.calls), median(v => v.travel.calls), median(v => v.sea.calls)].join(' / '),
    'Peak / final texture storage, MiB': [median(v => v.peak), median(v => v.memory)].map(v => (v / 1048576).toFixed(1)).join(' / '),
    'Full resolution GPU, scroll p50 / p95 ms': travel.gpu,
    'Full resolution GPU, sea p50 / p95 ms': timers(native.sea).gpu,
    'CPU time in engine, scroll p95 ms': travel.cpu,
  };
}

const columns = (['desktop', 'mobile'] as const).flatMap(device => [before, after].map(dir => column(dir, device)));
console.log('| Home page | Desktop before | Desktop after | Mobile before | Mobile after |');
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const name of Object.keys(columns[0])) console.log('| ' + [name, ...columns.map(c => c[name])].join(' | ') + ' |');
