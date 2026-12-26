# arav.pro

The source of [arav.pro](https://arav.pro), Arav Jain's personal site. The home
page is a scroll-driven WebGL2 scene of water and ice with a station for each
project. The site also has project pages under `/work`, a blog written in MDX
with an RSS feed, and a newsletter signup.

Built with Next.js (App Router), React, TypeScript and Vitest.

## Run it

You need Node 26 and pnpm 11.29.1 (both are pinned in `package.json`).

```sh
git clone https://github.com/aravhawk/arav-portfolio.git
cd arav-portfolio
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:3000>.

## Agent setup prompt

Paste this into Claude Code, Codex or Grok Bot:

```text
Set up and verify https://github.com/aravhawk/arav-portfolio.git on this machine.

1. Clone it and read README.md and AGENTS.md.
2. Check for Node 26 and pnpm 11.29.1. If either is missing, tell me before you
   install anything system-wide.
3. Run: pnpm install --frozen-lockfile
4. No environment variables are required. Only if I give you values, put them in
   .env.local (git-ignored): DATABASE_URL, NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
   NEXT_PUBLIC_POSTHOG_HOST, GITHUB_TOKEN. Do not invent values. Do not run
   pnpm db:apply unless I ask: it writes to the database in DATABASE_URL.
5. Run: pnpm lint && pnpm typecheck && pnpm test && pnpm build
6. Start pnpm dev and check that /, /work and /blog on the URL it prints each
   return HTTP 200. Then stop the server.
7. If pnpm dev added a block to AGENTS.md, remove it.
8. Report each command's result and anything that failed.
```

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build |
| `pnpm lint` | ESLint over `src/`, `scripts/` and `tests/` |
| `pnpm typecheck` | TypeScript checks for the site and the scripts |
| `pnpm test` | Vitest suite |
| `pnpm metrics:refresh` | Rewrite `content/metrics.snapshot.json` from the public sources |
| `pnpm db:apply` | Create the newsletter table in the `DATABASE_URL` database |

## Environment variables

All are optional. Put local values in `.env.local`, which git ignores.

| Name | Used for | Without it |
| --- | --- | --- |
| `DATABASE_URL` | Neon Postgres for the newsletter signup and `pnpm db:apply` | The signup reports a failure |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | PostHog analytics | PostHog is not loaded |
| `NEXT_PUBLIC_POSTHOG_HOST` | PostHog ingest host, US or EU | US |
| `GITHUB_TOKEN` | A higher GitHub rate limit for the live numbers | Unauthenticated requests |

With `DATABASE_URL` set, a signup on your local server is stored in that
database, and the table is created if it is missing.

`pnpm metrics:refresh` reads `GITHUB_TOKEN` from the shell, not from
`.env.local`.

## Layout

| Path | Contents |
| --- | --- |
| `src/app/` | Routes, including the signup API and the feed |
| `src/water/` | The WebGL scene |
| `src/audio/` | The site's sound |
| `src/content/` | Project copy and links |
| `content/posts/` | Blog posts |
| `scripts/`, `tests/` | Browser checks and tools; Vitest tests |
| `docs/site-system/` | How the site is built and how to change it |
| `blog-editor/` | A local post editor with its own `package.json` |

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately, as
[SECURITY.md](SECURITY.md) describes, never in a public issue or pull request.

## License

[MIT](LICENSE). The bundled fonts keep their
[SIL Open Font License 1.1](public/fonts/LICENSES).
The source code is under MIT; original blog posts, writing, photos, and videos
are All Rights Reserved.
