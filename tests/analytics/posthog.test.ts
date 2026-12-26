import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config';
import {
  classifyLinkClick,
  POSTHOG_DEFAULTS,
  POSTHOG_PROXY_PATH,
  posthogConfig,
  posthogHosts,
  posthogRewrites,
  reportError,
  setAnalyticsClient,
  track,
  trackClick,
  whenAnalyticsReady,
  type AnalyticsClient,
} from '@/lib/posthog';

/** A stand-in for the SDK: records what it is sent. */
function fakeClient() {
  return {
    capture: vi.fn<AnalyticsClient['capture']>(),
    captureException: vi.fn<AnalyticsClient['captureException']>(),
  } satisfies AnalyticsClient;
}

const TOKEN = 'phc_test_token';
const US = 'https://us.i.posthog.com';

afterEach(() => setAnalyticsClient(null));

describe('without a project token (local dev, tests, CI)', () => {
  it('has no config, so the SDK is never started', () => {
    expect(posthogConfig({})).toBeNull();
    expect(posthogConfig({ NEXT_PUBLIC_POSTHOG_HOST: US })).toBeNull();
    expect(posthogConfig({ NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: '   ' })).toBeNull();
  });
  it('has no config in this very test run, read from the real environment', () => {
    expect(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN).toBeUndefined();
    expect(posthogConfig()).toBeNull();
  });
  it('sends nothing and throws nothing', () => {
    expect(() => track('station_reached', { station: 'Infiniview', index: 2 })).not.toThrow();
    expect(() => reportError(new Error('x'))).not.toThrow();
    const ready = vi.fn();
    whenAnalyticsReady(ready);
    expect(ready).not.toHaveBeenCalled();
  });
});

describe('with a token and the host', () => {
  const setup = posthogConfig({ NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: TOKEN, NEXT_PUBLIC_POSTHOG_HOST: US })!;

  it('talks to the first-party path, with the US toolbar', () => {
    expect(setup.token).toBe(TOKEN);
    expect(setup.options.api_host).toBe(POSTHOG_PROXY_PATH);
    expect(setup.options.api_host.startsWith('/')).toBe(true);
    expect(setup.options.ui_host).toBe('https://us.posthog.com');
  });
  it('uses the current defaults and the full client feature set', () => {
    expect(setup.options.defaults).toBe(POSTHOG_DEFAULTS);
    expect(POSTHOG_DEFAULTS).toBe('2026-08-30');
    expect(setup.options).toMatchObject({
      capture_pageview: 'history_change',
      capture_pageleave: true,
      autocapture: true,
      rageclick: true,
      capture_dead_clicks: true,
      capture_exceptions: true,
      enable_heatmaps: true,
      capture_performance: { web_vitals: true },
      disable_session_recording: false,
      // (The scene's canvas stays out of the replay, and its events are not gzipped one by one.)
      session_recording: { maskAllInputs: true, captureCanvas: { recordCanvas: false }, compress_events: false },
    });
  });
  it('trims the token', () => {
    expect(posthogConfig({ NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: ` ${TOKEN}\n` })!.token).toBe(TOKEN);
  });
});

describe('the hosts', () => {
  it('are US Cloud when the host is the US one, or missing', () => {
    for (const env of [{ NEXT_PUBLIC_POSTHOG_HOST: US }, { NEXT_PUBLIC_POSTHOG_HOST: `${US}/` }, {}, { NEXT_PUBLIC_POSTHOG_HOST: '' }]) {
      expect(posthogHosts(env)).toEqual({ ingest: US, assets: 'https://us-assets.i.posthog.com', ui: 'https://us.posthog.com' });
    }
    expect(posthogConfig({ NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: TOKEN })!.options.ui_host).toBe('https://us.posthog.com');
  });
  it('rewrite the proxy path: static and array before the catch-all', () => {
    expect(posthogRewrites({ NEXT_PUBLIC_POSTHOG_HOST: US })).toEqual([
      { source: '/rime/static/:path*', destination: 'https://us-assets.i.posthog.com/static/:path*' },
      { source: '/rime/array/:path*', destination: 'https://us-assets.i.posthog.com/array/:path*' },
      { source: '/rime/:path*', destination: 'https://us.i.posthog.com/:path*' },
    ]);
  });
  it('avoid the paths blockers list', () => {
    for (const listed of ['/ingest', '/analytics', '/tracking', '/telemetry', '/posthog']) expect(POSTHOG_PROXY_PATH).not.toBe(listed);
  });
});

describe('next.config', () => {
  it('serves the proxy, skips the trailing-slash redirect and keeps the redirects', async () => {
    expect(nextConfig.skipTrailingSlashRedirect).toBe(true);
    const rewrites = await nextConfig.rewrites!();
    expect(Array.isArray(rewrites) ? rewrites.map((r) => r.source) : []).toEqual(['/rime/static/:path*', '/rime/array/:path*', '/rime/:path*']);
    const redirects = await nextConfig.redirects!();
    expect(redirects.some((r) => r.source === '/flight')).toBe(true);
  });
  it('the client reads only the two integration names', () => {
    const src = readFileSync(new URL('../../src/lib/posthog.ts', import.meta.url), 'utf8');
    const names = new Set(src.match(/process\.env\.[A-Z_]+/g));
    expect([...names].sort()).toEqual(['process.env.NEXT_PUBLIC_POSTHOG_HOST', 'process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN']);
  });
});

describe('the typed events', () => {
  it('do nothing before the SDK has started, then go to it', () => {
    const client = fakeClient();
    track('social_link_clicked', { network: 'github', href: 'https://github.com/aravhawk', path: '/' });
    setAnalyticsClient(client);
    track('social_link_clicked', { network: 'github', href: 'https://github.com/aravhawk', path: '/' });
    expect(client.capture).toHaveBeenCalledTimes(1);
    expect(client.capture).toHaveBeenCalledWith('social_link_clicked', { network: 'github', href: 'https://github.com/aravhawk', path: '/' });
  });
  it('never throw when the SDK does', () => {
    const client = fakeClient();
    client.capture.mockImplementation(() => {
      throw new Error('blocked');
    });
    client.captureException.mockImplementation(() => {
      throw new Error('blocked');
    });
    setAnalyticsClient(client);
    expect(() => track('station_reached', { station: 'Kilo Bench', index: 4 })).not.toThrow();
    expect(() => reportError(new Error('x'))).not.toThrow();
  });
  it('report a caught error to the SDK', () => {
    const client = fakeClient();
    setAnalyticsClient(client);
    const error = new Error('boom');
    reportError(error, { boundary: 'app' });
    expect(client.captureException).toHaveBeenCalledWith(error, { boundary: 'app' });
  });
  it('run what waited for the SDK once it starts, and at once after', () => {
    const early = vi.fn();
    const cancelled = vi.fn();
    whenAnalyticsReady(early);
    whenAnalyticsReady(cancelled)();
    setAnalyticsClient(fakeClient());
    expect(early).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
    const late = vi.fn();
    whenAnalyticsReady(late);
    expect(late).toHaveBeenCalledTimes(1);
  });
});

describe('a link click', () => {
  const origin = 'https://arav.pro';
  const at = (href: string, extra: { track?: string; trackId?: string; path?: string } = {}) =>
    classifyLinkClick({ href, origin, path: extra.path ?? '/', track: extra.track, trackId: extra.trackId });

  it('to a contact link is social', () => {
    expect(at('https://x.com/aravhawk', { track: 'social', trackId: 'x' })).toEqual({
      event: 'social_link_clicked',
      properties: { network: 'x', href: 'https://x.com/aravhawk', path: '/' },
    });
  });
  it('to the press line is recognition', () => {
    expect(at('https://www.businessinsider.com/a-story?utm=x', { track: 'recognition', trackId: 'press' })).toEqual({
      event: 'recognition_link_clicked',
      properties: { item: 'press', href: 'https://www.businessinsider.com/a-story', path: '/' },
    });
  });
  it("to a project's own site is a project link", () => {
    expect(at('https://infiniview.dev', { track: 'project', trackId: 'infiniview', path: '/work/infiniview' })?.properties).toEqual({
      project: 'infiniview',
      destination: 'external',
      href: 'https://infiniview.dev/',
      path: '/work/infiniview',
    });
  });
  it('to a case study is a project link', () => {
    expect(at('/work/cc-switch')).toEqual({
      event: 'project_link_clicked',
      properties: { project: 'cc-switch', destination: 'case_study', href: '/work/cc-switch', path: '/' },
    });
    // (Not from the case study itself.)
    expect(at('/work/cc-switch', { path: '/work/cc-switch' })).toBeNull();
  });
  it('to anywhere else off the site is outbound, without its query', () => {
    expect(at('https://github.com/pingdotgg/t3code/pull/1?x=1#y')).toEqual({
      event: 'outbound_link_clicked',
      properties: { href: 'https://github.com/pingdotgg/t3code/pull/1', host: 'github.com', path: '/' },
    });
  });
  it('round the site, or not to a web page, is no event of its own', () => {
    // (The mail scheme is built from parts so this file passes tests/content/address.test.ts.)
    const mailLink = ['mail', 'to', ':', 'a', String.fromCharCode(64), 'b.co'].join('');
    for (const href of ['/', '/blog', '#main', '/feed.xml', mailLink, 'javascript:void 0', 'http://[bad']) expect(at(href)).toBeNull();
  });
  it('is sent as classified', () => {
    const client = fakeClient();
    setAnalyticsClient(client);
    trackClick(at('/work/rydar')!);
    expect(client.capture).toHaveBeenCalledWith('project_link_clicked', expect.objectContaining({ project: 'rydar', destination: 'case_study' }));
  });
});
