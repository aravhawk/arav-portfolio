/**
 * PostHog: the one place its settings and the site's own events live.
 *
 * The SDK is started from src/instrumentation-client.ts, and only where the
 * project token is set (Vercel's preview and production builds, from the
 * PostHog integration). Everywhere else (local dev, tests, CI) there is no
 * config, nothing is loaded, nothing is sent, and `track` does nothing.
 *
 * This module never imports posthog-js: the SDK is handed in once it has
 * loaded (`setAnalyticsClient`), so the helpers here cost a page next to
 * nothing and can be tested without it.
 */

/**
 * The first-party path the SDK talks through (rewritten to PostHog's US hosts
 * in next.config.ts). Not /ingest, /analytics or /posthog: blockers list those.
 */
export const POSTHOG_PROXY_PATH = '/rime';

export const POSTHOG_US_INGEST_HOST = 'https://us.i.posthog.com';
export const POSTHOG_US_ASSETS_HOST = 'https://us-assets.i.posthog.com';
export const POSTHOG_US_UI_HOST = 'https://us.posthog.com';
const POSTHOG_EU = {
  ingest: 'https://eu.i.posthog.com',
  assets: 'https://eu-assets.i.posthog.com',
  ui: 'https://eu.posthog.com',
};

/** The SDK's settings snapshot (posthog-js `defaults`): history-change pageviews, pageleave and the rest. */
export const POSTHOG_DEFAULTS = '2026-08-30';

export interface PostHogEnv {
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?: string;
  NEXT_PUBLIC_POSTHOG_HOST?: string;
}

/*
 * Each name is read as a whole `process.env` member expression so Next inlines it
 * into the client bundle at build time. Only these two names are read.
 */
const buildEnv = (): PostHogEnv => ({
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
});

/**
 * Where the proxy sends events and fetches the SDK's files, and where the
 * toolbar lives. The project is on US Cloud: the host the integration sets is
 * the US ingestion host, and it is the fallback when none is set. (An EU host
 * is followed through, so a move of region needs no code.)
 */
export function posthogHosts(env: PostHogEnv = buildEnv()) {
  const host = env.NEXT_PUBLIC_POSTHOG_HOST?.trim().replace(/\/+$/, '');
  if (host === POSTHOG_EU.ingest) return POSTHOG_EU;
  return { ingest: POSTHOG_US_INGEST_HOST, assets: POSTHOG_US_ASSETS_HOST, ui: POSTHOG_US_UI_HOST };
}

/** The rewrites that make POSTHOG_PROXY_PATH first party: static and array before the catch-all. */
export function posthogRewrites(env: PostHogEnv = buildEnv()) {
  const { ingest, assets } = posthogHosts(env);
  return [
    { source: `${POSTHOG_PROXY_PATH}/static/:path*`, destination: `${assets}/static/:path*` },
    { source: `${POSTHOG_PROXY_PATH}/array/:path*`, destination: `${assets}/array/:path*` },
    { source: `${POSTHOG_PROXY_PATH}/:path*`, destination: `${ingest}/:path*` },
  ];
}

/**
 * What posthog.init is given, or null when there is no token. Typed loosely
 * on purpose (no posthog-js import here); instrumentation-client checks it
 * against the SDK's own config type.
 */
export function posthogConfig(env: PostHogEnv = buildEnv()) {
  const token = env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  if (!token) return null;
  // The SDK always talks to the first-party path; the proxy carries it on to the region's hosts.
  return {
    token,
    options: {
      api_host: POSTHOG_PROXY_PATH,
      ui_host: posthogHosts(env).ui,
      defaults: POSTHOG_DEFAULTS,
      person_profiles: 'identified_only',
      // Pageviews on every App Router navigation come from `defaults` ('history_change'); said here so it is plain.
      capture_pageview: 'history_change',
      capture_pageleave: true,
      autocapture: true,
      rageclick: true,
      capture_dead_clicks: true,
      capture_performance: { web_vitals: true, network_timing: true },
      capture_exceptions: true,
      enable_heatmaps: true,
      // Autocapture keeps the visible text of what was pressed (all of it public). It never reads a field's value.
      mask_all_element_attributes: false,
      mask_all_text: false,
      disable_session_recording: false,
      session_recording: {
        // Every field is masked (the newsletter's address above all), and so is any text marked for it.
        maskAllInputs: true,
        maskTextSelector: '.ph-mask, [data-ph-mask]',
        // The scene's canvas is never read back, whatever the project's own replay settings ask for.
        captureCanvas: { recordCanvas: false },
        // A scroll writes to the page on every frame. Gzipping each of those events on its own was the recorder's largest
        // cost; the request that carries them is compressed whole either way.
        compress_events: false,
        recordCrossOriginIframes: false,
      },
    },
  } as const;
}

export type PostHogSetup = NonNullable<ReturnType<typeof posthogConfig>>;

/* ---------- The site's own events ---------- */

/**
 * Every custom event the site sends, with its properties. Names are
 * snake_case, object then verb in the past tense. Pageviews, pageleaves,
 * clicks, web vitals and exceptions come from the SDK itself.
 */
export interface SiteEvents {
  /** A link to another site (none of the kinds below). */
  outbound_link_clicked: { href: string; host: string; path: string };
  /** One of the contact links: X, LinkedIn, GitHub, the resume. */
  social_link_clicked: { network: string; href: string; path: string };
  /** The press line in the recognition list. */
  recognition_link_clicked: { item: string; href: string; path: string };
  /** A project's case study on this site, or a project's own site, source or post. */
  project_link_clicked: { project: string; destination: 'case_study' | 'external'; href: string; path: string };
  /** A station of the home page's flight came to the middle of the screen (once per station per visit to the page). */
  station_reached: { station: string; index: number };
}

export type SiteEventName = keyof SiteEvents;

/** The part of the SDK the helpers use; posthog-js's instance fits it. */
export interface AnalyticsClient {
  capture(event: string, properties?: Record<string, unknown>): unknown;
  captureException(error: unknown, properties?: Record<string, unknown>): unknown;
}

let client: AnalyticsClient | null = null;
const waiting = new Set<() => void>();

/** Hand over the started SDK (or null to stop). Called once, from instrumentation-client. */
export function setAnalyticsClient(next: AnalyticsClient | null) {
  client = next;
  if (!client) return;
  const ready = [...waiting];
  waiting.clear();
  ready.forEach((fn) => fn());
}

export const analyticsReady = () => client !== null;

/**
 * Run `fn` once the SDK has started (at once if it has). Where there is no
 * token it never runs. Returns a function that calls it off.
 */
export function whenAnalyticsReady(fn: () => void): () => void {
  if (client) {
    fn();
    return () => {};
  }
  waiting.add(fn);
  return () => waiting.delete(fn);
}

function send(event: string, properties: object) {
  if (!client) return;
  try {
    client.capture(event, { ...properties });
  } catch {
    /* analytics must never break the page */
  }
}

/** Send one of the site's events. Does nothing until the SDK has started, and never throws. */
export function track<E extends SiteEventName>(event: E, properties: SiteEvents[E]) {
  send(event, properties);
}

/** Send what classifyLinkClick made of a click. */
export function trackClick(hit: ClassifiedClick) {
  send(hit.event, hit.properties);
}

/** Report an error an error boundary caught (the SDK sees uncaught ones itself). */
export function reportError(error: unknown, properties?: Record<string, unknown>) {
  if (!client) return;
  try {
    client.captureException(error, properties);
  } catch {
    /* analytics must never break the page */
  }
}

/* ---------- Which event a click on a link is ---------- */

/** What the click handler reads off an anchor: plain values, so it can be tested without a DOM. */
export interface LinkClick {
  /** the anchor's resolved address */
  href: string;
  /** `data-track` on the anchor: 'social', 'recognition' or 'project' */
  track?: string;
  /** `data-track-id` on the anchor: the network, the item or the project's slug */
  trackId?: string;
  /** the page the click was on */
  origin: string;
  path: string;
}

export type ClassifiedClick = { [E in SiteEventName]: { event: E; properties: SiteEvents[E] } }[SiteEventName];

/** The event a link click is, or null when it is not one worth its own event (autocapture still has it). */
export function classifyLinkClick({ href, track: kind, trackId, origin, path }: LinkClick): ClassifiedClick | null {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const outbound = url.origin !== origin;
  const clean = outbound ? `${url.origin}${url.pathname}` : url.pathname;

  if (kind === 'social' && trackId) return { event: 'social_link_clicked', properties: { network: trackId, href: clean, path } };
  if (kind === 'recognition' && trackId) return { event: 'recognition_link_clicked', properties: { item: trackId, href: clean, path } };
  if (kind === 'project' && trackId) {
    return { event: 'project_link_clicked', properties: { project: trackId, destination: outbound ? 'external' : 'case_study', href: clean, path } };
  }
  if (!outbound) {
    const study = /^\/work\/([a-z0-9-]+)\/?$/.exec(url.pathname);
    if (study && url.pathname !== path) {
      return { event: 'project_link_clicked', properties: { project: study[1], destination: 'case_study', href: clean, path } };
    }
    return null;
  }
  return { event: 'outbound_link_clicked', properties: { href: clean, host: url.host, path } };
}
