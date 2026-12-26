/**
 * Client instrumentation (Next.js runs this before the app hydrates).
 *
 * PostHog starts here, and only where its project token was set at build time
 * (see src/lib/posthog.ts). Without one this file does nothing: posthog-js is
 * never fetched and nothing is sent.
 *
 * With one, the SDK is fetched as its own chunk once the page has loaded and
 * the browser is idle, so it never competes with the first frame, the fonts or
 * the scene (on the home page it waits for the live picture). Pageviews (App
 * Router navigations included), pageleave, autocapture, heatmaps, web vitals,
 * exceptions and session replay come from the SDK; the site's own link events
 * come from the listener below, and the home page's stations from
 * StationAnalytics.
 */
import type { PostHogConfig } from 'posthog-js';
import { analyticsReady, classifyLinkClick, posthogConfig, setAnalyticsClient, trackClick, type ClassifiedClick } from '@/lib/posthog';

const setup = posthogConfig();

/** What happened before the SDK was there to be told: sent with its own time once it starts. */
const early: { hit: ClassifiedClick; timestamp: Date }[] = [];

function onLinkClick(e: MouseEvent) {
  // (auxclick: only the middle button opens a link.)
  if (e.type === 'auxclick' && e.button !== 1) return;
  const a = (e.target as Element | null)?.closest?.('a[href]');
  if (!(a instanceof HTMLAnchorElement)) return;
  const hit = classifyLinkClick({
    href: a.href,
    track: a.dataset.track,
    trackId: a.dataset.trackId,
    origin: location.origin,
    path: location.pathname,
  });
  if (!hit) return;
  if (analyticsReady()) trackClick(hit);
  else early.push({ hit, timestamp: new Date() });
}

async function start(config: NonNullable<typeof setup>, landed: { url: URL; timestamp: Date }) {
  const { default: posthog } = await import('posthog-js');
  const options: Partial<PostHogConfig> = config.options;
  posthog.init(config.token, options);
  // The SDK's first pageview is of the page it wakes on. A reader who had already moved on saw another before it.
  const { url, timestamp } = landed;
  if (url.pathname !== location.pathname) posthog.capture('$pageview', { $current_url: url.href, $pathname: url.pathname }, { timestamp });
  setAnalyticsClient(posthog);
  for (const { hit, timestamp } of early.splice(0)) posthog.capture(hit.event, hit.properties, { timestamp });
}

if (setup && typeof window !== 'undefined') {
  const landed = { url: new URL(location.href), timestamp: new Date() };
  // One listener for every link, in the capture phase: it sees the click even where a handler stops it.
  document.addEventListener('click', onLinkClick, { capture: true, passive: true });
  // (Also on auxclick: a middle click opens a link too.)
  document.addEventListener('auxclick', onLinkClick, { capture: true, passive: true });
  const schedule = () => {
    const run = () => void start(setup, landed).catch(() => setAnalyticsClient(null));
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 });
    else setTimeout(run, 1);
  };
  const go = () => {
    const root = document.documentElement;
    const waiting = () => location.pathname === '/' && !root.hasAttribute('data-picture') && root.dataset.flight !== 'off';
    if (!waiting()) return schedule();
    // Observe just the loading handoff. A stalled worker, a route
    // change or a WebGL fallback must also release instrumentation.
    const done = () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      schedule();
    };
    const observer = new MutationObserver(() => { if (!waiting()) done(); });
    const timeout = window.setTimeout(done, 30000);
    observer.observe(root, { attributeFilter: ['data-picture', 'data-flight', 'data-load'] });
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
