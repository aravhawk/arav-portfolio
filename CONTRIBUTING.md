# Contributing

This is Arav Jain's personal site. Bug fixes are welcome. Before you work on a
change to the design, the copy or the list of projects, open an issue and ask.

Report security problems privately, as described in [SECURITY.md](SECURITY.md).
Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need Node 26 and pnpm 11.29.2 (both are pinned in `package.json`).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

No environment variables are needed to run the site. The optional ones are
listed in the [README](README.md#environment-variables).

## Before you change a section

Read [`docs/site-system/README.md`](docs/site-system/README.md) and
[`AGENTS.md`](AGENTS.md). Among their rules:

- Use the shared tokens and registration points. Do not write a one-off.
- Never lower resolution, blur the scene, cover text, or add frosted-glass
  panels.
- Site copy is plain and specific and covers public work only
  ([`copy.md`](docs/site-system/copy.md)).
- No email address goes into the site's source. A test enforces this.
- Do not change `content/posts/` or `blog-editor/`. They are the owner's.

## Before you open a pull request

Run all four and fix what fails:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

- Add or update a test in `tests/` for behavior you change or a bug you fix.
  Do not weaken or delete an assertion to get a change through.
- For visual changes, work through the
  [consistency checklist](docs/site-system/consistency-checklist.md). The
  browser checks in `scripts/` need Playwright, which is not a dependency of
  this repository. Most scripts say how to run them in the comment at the top.
- `next dev` may append an upgrade-reminder block to `AGENTS.md`. Leave that
  block out of your commit.
- Sign your commits (`git commit -S`) and target `main`.

Contributions are released under the [MIT License](LICENSE).
