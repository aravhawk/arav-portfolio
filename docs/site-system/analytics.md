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

From the SDK: pageviews on every App Router navigation, pageleave, web
vitals and uncaught exceptions. Errors an error boundary catches go
through `reportError` (`src/app/error.tsx`).

Session replay, heatmaps, autocapture, rage clicks and dead clicks are
off. Each watches the whole document, and the home page writes
attributes and transforms to its words on every frame of a scroll: a
recorder would serialise all of it on the thread that draws the picture.
The masking options stay set, so a sampled replay switched on later
still hides every field and anything marked `data-ph-mask`.

On the home page the SDK is not fetched until the live picture is up
(`src/instrumentation-client.ts`), or the page has fallen back to its
plain form, or 30 seconds have passed.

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
