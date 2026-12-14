# The flight from the lake to the sea

These measurements compare the same route on two local production
builds. The baseline was the tip of draft #32, `8e89b1c`. The second
build is the one that adds pointer and touch response across the water.
All times are in milliseconds unless a row gives another unit.

## Home page

The first paint and the first interactive scene are separate events.
The page paints a still while the driver prepares its WebGL programs.
The scene becomes interactive when the live canvas takes over and the
page releases scrolling. The table reports the median of three cold
visits per profile. See [Method](#method) for the separate Lighthouse,
transfer, repeat-visit and GPU runs.

| Home page | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | ---: | ---: | ---: | ---: |
| Lighthouse performance / accessibility / SEO | 100 / 100 / 100 | 100 / 100 / 100 | 98 / 100 / 100 | 100 / 100 / 100 |
| LCP | 284 ms | 283 ms | 1054 ms | 1053 ms |
| Lab INP | 32 ms | 48 ms | 88 ms | 96 ms |
| CLS | 0.0000 | 0.0000 | 0.0026 | 0.0026 |
| TBT | 37 ms | 0 ms | 179 ms | 29 ms |
| First interactive scene, cold | 5733 ms | 4420 ms | 6203 ms | 4684 ms |
| Cold scene with network throttling | — | — | 10325 ms | 7797 ms |
| Repeat visit, one run | 856 ms | 543 ms | 928 ms | 546 ms |
| Initial JS including workers, bytes | 405,274 | 360,673 | 399,812 | 355,211 |
| Document JS encoded / decoded, bytes | 404,070 / 1,204,884 | 355,437 / 1,067,034 | 398,626 / 1,186,102 | 349,993 / 1,048,252 |
| Initial images and fonts, bytes | 411,561 | 200,596 | 392,680 | 181,715 |
| Initial document resources, bytes | 861,891 | 602,802 | 837,566 | 578,477 |
| Full scroll JS including workers, bytes | 408,372 | 368,426 | 405,283 | 365,337 |
| Full scroll images and fonts, bytes | 411,561 | 348,216 | 392,680 | 329,335 |
| Long tasks, count / total ms | 4 / 565 | 0 / 0 | 8 / 1068 | 2 / 179 |
| Opening with input, fps / p95 ms | 60.0 / 16.8 | 60.0 / 16.7 | 60.0 / 16.7 | 60.0 / 16.8 |
| Full scroll, fps / p95 ms | 59.9 / 16.7 | 59.9 / 16.7 | 60.0 / 16.8 | 60.0 / 16.7 |
| Sea, fps / p95 ms | 56.4 / 16.7 | 60.0 / 16.8 | 56.4 / 16.7 | 60.0 / 16.7 |
| Worst sea frame | 250.0 ms | 16.8 ms | 250.0 ms | 16.8 ms |
| Draw calls per frame, opening / scroll / sea | 21 / 24 / 25 | 11 / 8 / 7 | 17 / 11 / 10 | 10 / 7 / 7 |
| Peak / final texture storage, MiB | 180.1 / 180.1 | 171.6 / 171.6 | 93.6 / 90.9 | 85.3 / 85.3 |
| Full resolution GPU, scroll p50 / p95 ms | 13.18 / 23.85 | 12.03 / 15.18 | 5.71 / 8.69 | 3.92 / 6.89 |
| Full resolution GPU, sea p50 / p95 ms | 8.46 / 13.32 | 9.90 / 10.02 | 2.08 / 3.32 | 2.51 / 2.54 |
| CPU time in engine, scroll p95 ms | 0.4 | 0.5 | 0.9 | 0.9 |

LCP and layout shift were essentially unchanged. The first still was
already fast. The improvement is in how soon the picture responds to
input. The median wait fell by 1.31 seconds on desktop and 1.52 seconds
on the phone profile. On the throttled connection the wait fell by
2.53 seconds, although 7.80 seconds behind the still is still a long
wait. The total time spent in long tasks on the phone profile fell
from 1,068 to 179 ms.

The initial script tags and the initial network requests measure
different stages. Scripts included in the HTML fell 24% by compressed
size. Counting the code loaded afterwards, including the workers, the
opening used 11% less JavaScript. The new worker entry points add
small requests. By the time the camera reached the sea, 34 script
requests had replaced 29. Their combined body size fell by about 40 KB.

### Individual cold visits

Each cell lists three visits in order. Long-task time includes the
entire visit. The slow network runs are separate. On the phone they
took 10,421, 10,325 and 10,299 ms to reach the live scene before the
change and 7,789, 7,850 and 7,797 ms afterwards.

| Device and build | Cold scene (ms) | INP (ms) | Long tasks (ms) | Worst scroll interval (ms) |
| --- | ---: | ---: | ---: | ---: |
| desktop before | 5733, 5716, 5801 | 32, 48, 24 | 574, 565, 558 | 16.8, 33.3, 49.9 |
| desktop after | 4415, 4427, 4420 | 32, 48, 48 | 0, 0, 0 | 16.8, 33.3, 33.4 |
| mobile before | 6203, 6203, 6253 | 88, 96, 56 | 1079, 1060, 1068 | 16.8, 16.8, 16.8 |
| mobile after | 4740, 4654, 4684 | 80, 96, 96 | 195, 160, 179 | 16.8, 16.8, 16.8 |

## What the frame timings mean

The largest visible change came when the camera stopped over the sea.
On all six baseline visits the driver drew two additional programs
after the scene became interactive. Frames there took up to 250 ms.
With the same scroll and input on the new build there were no first
draws after readiness. The longest interval over the sea was 16.8 ms.
Neither build had a main-thread task over 50 ms after readiness in
these visits. Driver work can hold the picture without showing up in
the browser's long-task count.

The median desktop scroll still included one missed refresh. The
longest interval in each of the three baseline runs was 16.8, 33.3
and 49.9 ms. It was 16.8, 33.3 and 33.4 ms in the new runs. A trace
of the gap after the mouse sweeps put the delay before the animation
callback. It also occurred with the pointer response disabled. The
60 Hz results do not establish a guarantee for every frame.

The water's extra work is visible in the hardware timers. At full
resolution over the sea, median GPU time rose from 8.46 to 9.90 ms
on desktop and from 2.08 to 2.51 ms on the phone profile. The 95th
percentiles fell to 10.02 and 2.54 ms. During travel, where most
frames are spent, the 95th percentiles fell by 36% and 21%. These
times include the responsive lighting and the moving water, with
the resolution and shading held at their highest settings.

### Paired input checks

The three primary visits show a higher median INP on each profile.
I made five more visits to each build per profile, alternating which
build went first on each round. Each fresh visit used the same ten
presses as the primary runs, followed by a wheel gesture or a touch
swipe. The gesture check measured the browser's animation callbacks
including the time after the gesture ended.

On the phone profile, INP repeated the 88 to 96 ms change. The
baseline visits measured 88, 88, 80, 104 and 80 ms. The new build
measured 112, 88, 88, 96 and 96 ms. The first tap accounted for the
difference. For taps two through ten, the median of the slowest
event per visit was 80 ms on both builds. In the 585-pixel swipe
test the median worst interval from the first move through the rest
after it went from 567 to 33 ms. The old gap happened after the
camera stopped. The new gap happened during the swipe. Neither had
a main-thread long task in the input window.

On desktop, both builds measured 48 ms median INP in the paired
check. The individual results were 48, 48, 48, 32 and 48 ms before
and 32, 48, 48, 48 and 48 ms after. The 16 ms difference in the
primary runs did not repeat. The browser delivered 1,200 CSS pixels
of wheel input at 2× device scale. Every visit settled at 1,200.
The median worst interval from the first wheel event to the end of
the observation fell from 600 to 33 ms. Neither build had a long
task in this window.

## What changed

- **Water and lighting.** The wave texture carries a stream function.
  Taking its curl gives the current. This replaces the separate velocity
  targets and iterative pressure solve. Wind and two long swells reach
  beyond the moving grid. Up to six short-lived rings stay where input
  rays met the water. They bend the reflected sky, light and subjects.
  The eye and key light ease towards the pointer around the authored
  focus. Touch events are passive, controls keep their gestures, and
  reduced motion clears the response.
- **Rendering.** Five overlapping programs cover the route. Their first
  draws run behind the still while workers prepare the bed, ice and
  letters. They also cover the view when the camera stops. Inner pages
  start with just the programs their own view needs. On the lake,
  projected bounds limit the expensive ice and reflection rays. A
  distance bound skips individual plates only when they cannot affect
  the closest surface or the open water.
- **Assets.** The engine requests distant project images and pool
  typography as the camera approaches. A worker produces the
  single-channel table texture with the original font. The film
  requests its poster on open. Images retain their source dimensions.
  Eight WebP stills taken from the live scene give Ask Around a first
  paint, a work index picture and an incoming link in both themes.
  The public directory grows from 233 files and 31,343,329 bytes to
  241 files and 31,943,855 bytes. None of the eight loads on the home
  page.
- **JavaScript.** The route data no longer imports the shader bodies.
  The server builds the poster table. A [Turbopack loader](https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopack)
  strips comments and redundant whitespace from shader literals.
  The initial home scripts went from 841,240 to 652,090 bytes decoded,
  or 271,684 to 205,433 gzipped. All client JavaScript under
  `.next/static` went from 1,769,705 to 1,647,053 bytes, or 600,250 to
  560,316 gzipped. Each sum counts each file once.
- **Sound.** The aurora cue reads the same clock and bearing as the
  picture. This skips an inverse lookup and interpolation of 41 sky
  values per audio update. The audio download no longer includes
  terrain shaders. Its idle cost on the home page dropped from 36,767
  to 31,899 bytes in the final pass, measured by `sound-load.mts` at
  gzip level 9. A muted visit does not request the synthesizer.
- **Scope.** A procedural shader on a full-screen triangle draws this
  landscape. There are no model files to compress or repeating scene
  meshes to instance. The changes target driver compilation, simulation
  passes, texture uploads and pixel shading. They add no dependencies.

### A cold change of lighting

The first switch to a lighting mode the driver has never seen can
still take seconds. Each program's first draw can hold the picture
even when the main thread remains free. The previous lighting and
the text that goes with it stay together until the new route is
complete. If a program fails, the renderer retries with the light as
a uniform. If both versions fail, the old picture remains interactive.

A test switched the light and immediately scrolled from the top to the
sea. The driver linked the new programs during travel and drew them for
the first time after the camera stopped. The full change took 11.31
seconds including the journey. All 1,013 sampled frames had a program
for every subject. The five intervals over 22 ms came at the foot,
where the first draws took place. The longest was 1.18 seconds.

I also tried leaving both lighting paths in each program. This let
the first switch start in 31 ms. Alternating full-resolution draws
from the two implementations showed why that was expensive. At screen
5, the median day frame on the M4 took 18.89 ms with the dedicated
program and 37.03 ms with both paths. At the opening the same
comparison was 15.31 and 19.95 ms. The release uses dedicated
programs for the normal route.

Three additional cold visits per build switched from day to night,
back to day and then to night again, waiting 1.4 seconds between
switches. The table measures from the theme event to the first
animation callback showing the new lighting. It excludes the fade.

| Median delay in ms | Before | After |
| --- | ---: | ---: |
| First switch to night | 3,780 | 4,014 |
| Back to day | 1,007 | 11 |
| Second switch to night | 11 | 11 |

The extra 234 ms on the first switch buys coverage of the entire
route in the new light. The return trip reuses the original day
programs, including those needed away from the opening.

## Inner pages

One cold Lighthouse visit per route and profile, before → after.
Times are in milliseconds. Both Next.js servers had their generated
images cached. Each browser started fresh. All requested images
loaded. Treat differences on a single visit as directional.

| Page | Profile | Performance | LCP | TBT | CLS | Accessibility | SEO | Transfer, KiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CC Switch | desktop | 100 | 585 → 583 | 10 → 0 | 0.0000 | 100 | 100 | 673 → 631 |
| CC Switch | mobile | 97 → 99 | 2179 → 2178 | 148 → 25 | 0.0026 | 100 | 100 | 540 → 498 |
| Ask Around | desktop | 100 | 244 → 383 | 0 | 0.0000 | 100 | 100 | 339 → 475 |
| Ask Around | mobile | 100 | 1053 → 1428 | 14 → 24 | 0.0026 | 100 | 100 | 276 → 453 |
| Three AI agents article | desktop | 100 | 524 → 503 | 10 → 0 | 0.0000 | 100 | 100 | 554 → 512 |
| Three AI agents article | mobile | 98 → 99 | 1804 | 153 → 24 | 0.0026 | 100 | 100 | 515 → 474 |

Ask Around used to open on text alone. Its new scene and first still
add 177 KiB to the phone visit and move LCP from the text to the
picture. This is the largest tradeoff in transfer. Both of the other
pages keep their previous subject, and each transfers about 42 KiB
less. No article content changed.

## Image and interaction checks

- The picture check pins the clock, pose, entrance, shading and scale.
  It waits for the text and the lighting behind it to settle over at
  least four distinct frames. A wall-clock poll could count a single
  transition frame twice under load. The comparison uses the original
  0.99 structural similarity threshold. For each build it covers 32
  positions, wide and tall, day and night. All 128 pairs passed with a
  minimum of 0.991680. Comparing against the original baseline captures
  also gave 128 passes and the same minimum.
- With the camera and the simulation held, real mouse presses and touch taps
  changed 8,875 to 11,859 pixels around hits 7,904 to 8,241 world units
  away, outside the simulation. In both themes there were no changes
  of three or more channel levels more than 180 CSS pixels from the
  input on either axis. The rings expired, and a
  separate test found moving surface detail near and far without input.
- An instrumented shader with a switch for the lake bounds compared 88
  pairs before glow, with both paths in the same compiled program.
  No channel changed. The production shaders omit this switch.
- The home contrast sweep measured 19,626 lines in light and dark
  mode at widths of 390, 768, 1440, 1920 and 2560 CSS pixels.
  The lowest ratio was 4.76 to 1. Separate overlap checks at 320,
  390, 768 and 1440 covered 1,080 positions across 15 routes. The
  short phone framing, list height, title gap and space below the
  next project picture were adjusted where text collided. All 300
  title measurements passed, and all 334 caption positions were within
  0.069 CSS pixels of their intended anchors.
- The navigation tests pressed 934 controls and links across seven
  routes with a mouse and touch, in light and dark. All responded. With
  scripts disabled all 820 applicable presses also passed. The audio
  checks passed in 39 visits across Chromium, WebKit and Firefox.
  The aurora check compares the audio cue with the full lighting
  calculation at 641 stops, including both appearances.
- Comparing 21 generated pages against the baseline preserved public
  wording, controls, links and structured data after allowing for live
  counter values and their timestamps. Print, forced colors, reduced
  motion, navigation away and back, hidden views, unavailable workers,
  lost WebGL context and shader failure were exercised separately.

### Motion and frame delivery

The refresh-rate check ran the same entrance and wheel gesture with
a 60 Hz clock and a 120 Hz clock. The picture advanced by 0.999 and
1.000 seconds per second. The entrance ended 20 ms apart. Both scrolls
ended at 2,400 CSS pixels, 16 ms apart. The same check on the old
build ended 48 ms apart. The largest difference between sampled
scroll positions at the two rates fell from 67 to 28 CSS pixels.
The harness calls the frame loop twice per refresh in the 120 Hz
case. It measures the timing of motion independently of display
throughput.

The separate cold first-visit check started scrolling at two screens
per second after a three-second rest, without the ten input sweeps.
At 1728 × 1117 and 390 × 844 CSS pixels, both at 2×, it reached the
foot with 2,544 and 1,318 frame intervals respectively
after readiness. Neither run showed an interval over 16.8 ms, a long
task after readiness or a program built while the visitor was moving.

### WebKit

Playwright's WebKit reached screen 34.9 in both themes on both
builds, with no page or console errors. A separate page with only
text in the same browser measured 30.0 animation callbacks per
second, with a 33 ms median and 35 ms p95. All four flight visits
also had a 33 ms median. These timings measure the WebKit test
build's callback intervals. They cannot establish a Safari frame
rate on a different display.

| Full route | p95 ms before | p95 ms after | Worst ms before | Worst ms after |
| --- | ---: | ---: | ---: | ---: |
| Day | 36 | 35 | 264 | 39 |
| Night | 36 | 35 | 334 | 38 |

## High refresh and image quality

The [performance budget](performance.md#the-budget) uses a 3456 × 2234
output. The test asks the engine what it would draw on a 120 Hz panel
with twice the M4's GPU throughput, then measures that actual work here
on the M4. It samples every quarter screen, by day and night, travelling
and at rest. Each stop reports the middle of three drained GPU timings.

The conservative targets on the M4 are 11 ms per frame during travel
and at full refresh while stationary, or 22 ms when drawing every
other refresh at rest. The extra margin is for the rest of the page
and compositing. Water and lighting keep moving on both schedules.
Travel keeps the existing 70% desktop floor and reconstruction. No
floor was lowered for these measurements. This predicts the load on
a faster GPU. Only a physical panel can confirm presentation at 120 Hz.

Of 560 new measurements, 545 met the conservative target. Fourteen
moving stops ran over 11 ms, concentrated around the melting letters
and near the end of the river. The slowest took 12.6 ms. One stationary
stop, screen 28 at night, took 22.4 ms against 22. Every stationary
sample kept full resolution. No sample used the cheaper shading tier.
A measured budget miss is a reason to check that location on a physical
display. It does not measure whether a particular refresh was missed.

### Comparison with the same 560 stops on #32

Each row covers 140 positions. Times include all passes in one GPU
frame. The frame budget depends on how often the scene is drawn at
rest, so compare misses alongside the frame times.

| Mode | Median ms before | Median ms after | Worst ms before | Worst ms after | Misses before | Misses after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Day in motion | 9.9 | 10.2 | 14.5 | 11.7 | 4 | 6 |
| Night in motion | 10.0 | 10.3 | 15.7 | 12.6 | 7 | 8 |
| Day at rest | 9.5 | 11.5 | 23.9 | 21.1 | 1 | 0 |
| Night at rest | 10.1 | 13.4 | 26.5 | 22.4 | 3 | 1 |

Both builds missed the target 15 times. The slowest moving frame
dropped from 15.7 to 12.6 ms, and the slowest resting frame from
26.5 to 22.4 ms. Typical frames in this particular test got more
expensive. It waits for the best program at every position. In the
old build that means waiting for the driver to build programs for
individual pieces of the frame, a wait excluded from the GPU sample.
In the new build the five programs used for the first scroll already
cover every piece. They also draw the moving water beyond the grid.

On the simulated fast panel the engine chose 60 instead of 120 draws
per second at 175 of 280 stationary stops, up from 95. It chose full
scale in motion at 93 stops, down from 166 after the old programs
were all prepared. Both builds used the same 0.7 floor in motion,
kept full scale at rest and stayed on the full shading tier. A cold
continuous scroll gives the old driver less time to build those
additional programs.

For that reason I also measured an uninterrupted cold scroll with
the real 60 Hz clock and normal device calibration. This used the
home page profiles and `--gpu` to sample every fourth frame without
locking resolution. Each of the four visits yielded 262 samples.
The desktop median scale rose from 0.890 to 0.915. The phone median
stayed at 1.000. The new build rendered at full scale more often
in this continuous test.

| Full-scale travel samples | Before | After |
| --- | ---: | ---: |
| Desktop | 88 of 262 | 116 of 262 |
| Phone | 248 of 262 | 262 of 262 |

### Which frames the new build draws

The first table below shows the pacing decisions for the new build.
The expandable table lists the worst measured times within each screen.

| Scene | Stops | Every other refresh | Median GPU ms | Worst GPU ms | Over budget |
| --- | ---: | ---: | ---: | ---: | ---: |
| travel light | 140 | 0 | 10.2 | 11.7 | 6 |
| travel dark | 140 | 0 | 10.3 | 12.6 | 8 |
| rest light | 140 | 77 | 11.5 | 21.1 | 0 |
| rest dark | 140 | 98 | 13.4 | 22.4 | 1 |

<details>
<summary>Worst measured GPU time per screen in milliseconds</summary>

Bold means at least one sample in that screen exceeded its budget. A screen can include both rest rates.

| Screens | Day travel | Night travel | Day rest | Night rest |
| --- | ---: | ---: | ---: | ---: |
| 0–1 | **11.0** | 11.0 | 14.5 | 16.3 |
| 1–2 | **11.6** | **12.0** | 18.9 | 20.0 |
| 2–3 | 9.5 | 10.1 | 9.2 | 10.0 |
| 3–4 | 9.8 | 10.3 | 8.9 | 10.1 |
| 4–5 | 10.3 | 10.5 | 12.4 | 14.3 |
| 5–6 | 10.3 | 10.6 | 13.2 | 15.1 |
| 6–7 | 10.8 | 10.3 | 13.3 | 15.3 |
| 7–8 | 10.8 | 10.5 | 13.8 | 16.2 |
| 8–9 | 10.3 | 10.5 | 11.6 | 14.0 |
| 9–10 | 10.6 | 10.6 | 15.1 | 17.9 |
| 10–11 | 10.4 | 10.3 | 12.7 | 15.2 |
| 11–12 | 10.3 | 10.7 | 10.3 | 14.1 |
| 12–13 | 10.3 | 10.6 | 10.1 | 13.5 |
| 13–14 | 10.4 | 10.4 | 10.9 | 13.5 |
| 14–15 | 10.6 | 10.4 | 12.6 | 15.6 |
| 15–16 | 9.9 | 10.4 | 9.3 | 10.7 |
| 16–17 | 10.5 | 10.7 | 16.1 | 18.7 |
| 17–18 | 10.4 | 10.4 | 15.7 | 18.0 |
| 18–19 | 10.5 | 10.6 | 14.8 | 15.6 |
| 19–20 | 10.5 | **12.2** | 18.3 | 21.6 |
| 20–21 | 10.4 | 10.4 | 11.8 | 12.1 |
| 21–22 | 10.4 | 10.4 | 12.8 | 15.2 |
| 22–23 | 10.5 | 10.4 | 11.6 | 12.6 |
| 23–24 | 10.0 | 10.1 | 8.9 | 9.4 |
| 24–25 | 10.1 | 10.5 | 9.8 | 10.2 |
| 25–26 | 10.4 | 10.4 | 12.4 | 13.3 |
| 26–27 | 10.2 | 10.4 | 12.9 | 13.4 |
| 27–28 | 10.3 | 10.2 | 14.8 | 16.1 |
| 28–29 | **11.7** | **12.6** | 21.1 | **22.4** |
| 29–30 | 10.5 | 10.4 | 16.7 | 17.5 |
| 30–31 | **11.5** | **12.0** | 20.9 | 21.8 |
| 31–32 | 10.7 | 10.7 | 13.7 | 12.2 |
| 32–33 | 9.8 | 10.6 | 8.8 | 9.7 |
| 33–34 | 10.0 | 11.0 | 9.9 | 14.5 |
| 34–35 | 9.7 | 10.7 | 9.6 | 10.7 |

</details>

## Method

The reference is `8e89b1c` on `chore/pnpm-ts-standardize` (draft #32).
The timed runs used production builds on the same M4 Mac, one GPU
test at a time. Chrome for Testing 156.0.8078.4 ran headless with
Metal at 60 Hz. Home page trials used light mode, default sound and
normal motion. No analytics credentials were present.
The desktop viewport was 1440 × 900 with a mouse. The phone was a
390 × 844 touch viewport with a 4× slowdown on the main thread. Both
were at 2× device scale. The phone still uses the Mac's GPU. A physical
Android phone or a 120 Hz panel could give different results.

- **Lighthouse** used the desktop preset or the default simulated
  mobile network and CPU profile with those screen dimensions. Home
  page numbers are medians of three fresh runs for each build and
  screen size. The repeat, network and native GPU measurements use
  one separate visit each. Inner pages use one Lighthouse run per size.
- **Scene timing** uses localhost by default to isolate CPU and GPU work.
  A second set of three cold phone visits limits the page to
  1.6 Mbps down, 750 kbps up and 150 ms of latency with a Chrome network
  emulation rule. This uses the same touch, CPU and GPU setup.
- **Scene readiness** measures navigation start to the first frame
  with `data-picture`. At that point the GPU has drawn the scene and
  the page has released its scroll lock. This catches the several seconds
  after LCP in which the still is visible while the driver builds programs.
- **Interactions** use the [web-vitals INP measurement](https://web.dev/articles/inp)
  with ten real browser presses and mouse sweeps or taps. These are
  lab visits. No field INP, percentile across real visitors or physical
  Android GPU measurement is implied.
- **Frames** count actual WebGL submissions to the canvas. The probe
  counts the simulation, shading and finishing draws together. It
  records the opening under input, scrolls the full route at two screens
  a second, then samples four seconds of stationary camera over the sea.
  Frame time is the interval between submissions. Long tasks come from
  a buffered performance observer over the entire visit. The GPU
  samples and refresh intervals measure different things. A submitted
  frame can still miss presentation on the display.
- **Memory** counts live WebGL textures, by allocated dimensions,
  format and mip levels. This is a lower bound on GPU use. Browser
  surfaces, driver working memory and program binaries are outside it.
  Hardware time comes from a separate run with full shading and full
  resolution locked, using [disjoint timer queries](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query)
  every fourth frame.
- **Transfer** counts encoded body bytes without headers. The initial
  sample ends 3.2 seconds after scene readiness, before the first
  input. The full sample ends five seconds after reaching the sea.
  Document resource timing covers scripts, images and fonts requested
  by the document. Browser-wide script totals also include imports
  made inside workers. Build sizes use the default gzip settings in
  Node on each distinct script.

## Repeat the measurements

Run the same harness from this branch against each production build.
Keep the harness in this checkout when measuring the site served from
the reference checkout. Run each server in its full checkout with its
own Next.js configuration. Copying only the build output can cause
Next.js to reject the site's quality-90 requests. An incomplete page
can look artificially fast. The report rejects HTTP errors. Use Node 24 and the pinned pnpm. The
measurement tools live in a separate directory so they never enter the site's dependency graph.

```sh
lab="$(mktemp -d)"
printf '%s\n' '{"name":"flight-lab","private":true,"packageManager":"pnpm@11.29.1"}' > "$lab/package.json"
pnpm --dir "$lab" add -D --ignore-scripts playwright@1.64.1 lighthouse@13.8.0 web-vitals@6.2.3
pnpm --dir "$lab" exec playwright install chromium webkit
export NODE_PATH="$lab/node_modules"
export CHROME_PATH="$(node -p 'require("playwright").chromium.executablePath()')"
pnpm install --frozen-lockfile
pnpm build
pnpm exec next start -p 3520
```

In another shell with the same lab variables, choose the running build
and give each build a separate output directory. Set `out` to
`"$lab/reference"` for the first build and `"$lab/candidate"` for the
second.

```sh
url=http://127.0.0.1:3520
out="$lab/candidate"
node scripts/flight-benchmark.mts "$url" "$out" --runs 3
node scripts/flight-benchmark.mts "$url" "$out" --runs 1 --warm
node scripts/flight-benchmark.mts "$url" "$out" --runs 1 --native
node scripts/flight-benchmark.mts "$url" "$out" --runs 1 --gpu
node scripts/flight-benchmark.mts "$url" "$out" --network
node scripts/flight-benchmark.mts "$url" "$out" --profile mobile --cellular --runs 3
node scripts/flight-interaction.mts "$url"
node scripts/flight-rate-check.mts "$url" "$out/rate" --headless
node scripts/flight-webkit.mts "$url" "$out/webkit" --theme light
node scripts/flight-webkit.mts "$url" "$out/webkit" --theme dark
node scripts/flight-first-visit.mts "$url" "$out/first" --profile wide --headless --speed 2
node scripts/flight-first-visit.mts "$url" "$out/first" --profile phone --headless --speed 2
node scripts/flight-frame-cost.mts "$url" "$out/cost" --map "$out/map.json" --repeat 5 --headless
node scripts/flight-frame-cost.mts "$url" "$out/pace" --governed --headless --size wide --base 8.33333 --speed 0.5 --repeat 3
node scripts/flight-picture.mts capture "$url" "$out/picture"
```

The cold harness changes the shader cache key on every visit. A warm
run loads the page once before measuring the second navigation.
Run the interaction check only on the candidate. Compare the two capture
directories once both have 128 frames. The map command writes a new map
in the lab. The governed run uses the map bundled in the tested build.
For Lighthouse, repeat the following command
three times per size with unique output paths. On mobile remove
`--preset=desktop` and set width and height to 390 and 844.

```sh
"$NODE_PATH/.bin/lighthouse" "$url/" --preset=desktop \
  --screenEmulation.width=1440 --screenEmulation.height=900 \
  --screenEmulation.deviceScaleFactor=2 --output=json \
  --only-categories=performance,accessibility,seo \
  --chrome-flags="--headless=new --use-angle=metal --enable-gpu --ignore-gpu-blocklist" \
  --output-path="$out/lh-desktop-1.json"
```

Name the six Lighthouse files in each directory `lh-desktop-1.json`
through `lh-desktop-3.json` and `lh-mobile-1.json` through
`lh-mobile-3.json`. To rebuild the table and check the frames, run

```sh
node scripts/flight-report.mts "$lab/reference" "$lab/candidate"
node scripts/flight-picture.mts compare "$lab/reference/picture" "$lab/candidate/picture"
```
