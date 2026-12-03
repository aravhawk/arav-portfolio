'use client';

import { useEffect } from 'react';
import { track, whenAnalyticsReady } from '@/lib/posthog';

/** A station's name: its section's label, as assistive technology reads it. */
function stationName(section: HTMLElement): string {
  const label = section.getAttribute('aria-label');
  if (label) return label.trim();
  const by = section.getAttribute('aria-labelledby');
  const named = by ? document.getElementById(by) : null;
  return named?.textContent?.trim() || 'unnamed';
}

/**
 * The home page's stations, for PostHog: `station_reached` once per station
 * per visit to the page, when it comes to the middle of the screen. One
 * IntersectionObserver, no work in a frame. It starts only once the SDK has
 * (src/instrumentation-client.ts), so where there is no token it never does.
 * It draws nothing.
 */
export function StationAnalytics() {
  useEffect(() => {
    let observer: IntersectionObserver | null = null;
    const off = whenAnalyticsReady(() => {
      if (typeof IntersectionObserver !== 'function') return;
      const sections = [...document.querySelectorAll<HTMLElement>('main.fl section.fl-sec[data-fl]')];
      const seen = new Set<HTMLElement>();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const section = entry.target as HTMLElement;
            if (!entry.isIntersecting || seen.has(section)) continue;
            seen.add(section);
            observer?.unobserve(section);
            track('station_reached', { station: stationName(section), index: sections.indexOf(section) });
          }
        },
        // A line across the middle of the screen.
        { rootMargin: '-50% 0px -50% 0px', threshold: 0 },
      );
      sections.forEach((s) => observer!.observe(s));
    });
    return () => {
      off();
      observer?.disconnect();
    };
  }, []);
  return null;
}
