import { expect, it } from 'vitest';

import { collectLive } from '@/lib/metrics/core/collect.mjs';
import { resolveMetrics, snapshotStatus, snapshotToSiteMetrics } from '@/lib/metrics/core/resolve.mjs';
import { makeSnapshot, makeWorld, mockFetch, NOW, SNAPSHOT_TIME, TEST_CONFIG, worldHandler } from './helpers';

it('keeps the time of each successful count when a partial refresh is followed by an outage', async () => {
  const options = { config: TEST_CONFIG, now: NOW };
  const previous = makeSnapshot();
  const partial = worldHandler(makeWorld(), (url) =>
    url.includes('/point/') || new URL(url).searchParams.get('per_page') === '1' ? new Error('offline') : null,
  );
  const live = await collectLive({ ...options, snapshot: previous, fetchImpl: mockFetch(partial).fetchImpl });
  const { snapshot } = resolveMetrics({ ...options, previous, live });
  const offline = await collectLive({ ...options, snapshot, fetchImpl: mockFetch(() => new Error('offline')).fetchImpl });
  const next = resolveMetrics({ ...options, previous: snapshot, live: offline });
  expect(next.status).toEqual(snapshotStatus(snapshot));

  for (const saved of [snapshot, next.snapshot]) {
    const { npm, mergedPrs } = snapshotToSiteMetrics(saved, TEST_CONFIG);
    expect([npm.allTime, npm.lastMonth, mergedPrs.upstream, mergedPrs.total].map((m) => [m.value, m.asOf])).toEqual([
      [5200, '2026-11-15T11:59:00.000Z'],
      [300, SNAPSHOT_TIME],
      [4, '2026-11-15T11:59:00.000Z'],
      [50, SNAPSHOT_TIME],
    ]);
  }
});
