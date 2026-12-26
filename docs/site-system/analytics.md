# Analytics

Status: **as built** (2026-12-02).

The site keeps Vercel Analytics and Speed Insights (`src/app/layout.tsx`,
on Vercel only) and adds PostHog.

## Where PostHog starts

- `src/instrumentation-client.ts` (Next.js client instrumentation). It
  reads the settings from `src/lib/posthog.ts`. Without a project token it
  does nothing: posthog-js is never fetched and nothing is sent. That is
  the case in local dev, the tests and CI.
- With a token, posthog-js is fetched as its own chunk after the page's
  `load` and an idle moment, so it never competes with the first frame,
  the fonts or the scene.
- The two names read are `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and
  `NEXT_PUBLIC_POSTHOG_HOST`, set by Vercel's PostHog integration for
  preview and production. The project is on US Cloud; a missing host means
  the US one.

## The first-party path

The SDK talks to `/rime` on this host. `next.config.ts` rewrites
`/rime/static/*` and `/rime/array/*` to PostHog's assets host and the rest
of `/rime/*` to its ingestion host (`posthogRewrites`), with
`skipTrailingSlashRedirect` on. Blockers list `/ingest`, `/analytics`,
`/tracking`, `/telemetry` and `/posthog`, so none of those. If a
`middleware.ts` or `proxy.ts` is ever added, leave `/rime` out of its
matcher. Do not add a page or route at `/rime`.

## What is recorded

From the SDK: pageviews on every App Router navigation, pageleave,
autocapture, rage and dead clicks, heatmaps, web vitals, uncaught
exceptions, session replay. Replay masks every field; mark any other text
that should not be recorded with `data-ph-mask`. Errors an error boundary
catches go through `reportError` (`src/app/error.tsx`).

On the home page the SDK is not fetched until the live picture is up
(`src/instrumentation-client.ts`), or the page has fallen back to its
plain form, or 30 seconds have passed. The recorder's first snapshot then
falls while the first screen is held still. A link pressed before that,
and the page landed on if the reader has already left it, are sent with
their own time once the SDK starts.

## Replay beside a moving scene

The recorder watches every attribute on the page, so what a frame writes
to the DOM is what it costs. Four things keep that small, with nothing
switched off:

- **The canvas is never read back** (`captureCanvas`), whatever the
  project's own settings say. The replay shows the words, the layout, the
  captions, clicks and scrolling over an empty scene.
- **Events are not gzipped one by one** (`compress_events: false`). Each
  request is compressed whole either way. It takes a sixth off the
  page's main-thread time in a scroll, and the upload is smaller.
- **The pointer writes nothing.** The captions follow the authored
  camera, so a mouse sweep makes no mutation (1,711 in three seconds
  when they followed the pointer).
- **A scroll writes only the captions' transforms** on every frame; the
  rest are single changes of state. Leaving `style` out with
  `attributeFilter` was tried: it saved 3 percent and left every caption
  in the wrong place in the replay. Do not block or ignore the words.

The site's own events are typed in one place, `SiteEvents` in
`src/lib/posthog.ts`, and sent with `track`:

| Event | When |
| --- | --- |
| `social_link_clicked` | a contact link (X, LinkedIn, GitHub, resume) |
| `recognition_link_clicked` | the press line in the recognition list |
| `project_link_clicked` | a case study on this site, or a project's own site, source or post |
| `outbound_link_clicked` | any other link off the site |
| `station_reached` | a home-page station reaches the middle of the screen, once per visit to the page |

Links are classified by one click listener (`classifyLinkClick`). To give a
new link its own event, mark the anchor: `data-track="social" |
"recognition" | "project"` and `data-track-id` (the network, the item or
the project's slug). A plain link off the site is already outbound. Do not
add events for hovers or scroll positions.
