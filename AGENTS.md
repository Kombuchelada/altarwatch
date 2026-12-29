# AGENTS.md

Altarwatch is a status page for an Enshrouded dedicated server, shipped as one Docker image
that runs as a host beside the game or as a public mirror the host pushes to
([ADR 0001](docs/adr/0001-one-image-two-modes.md)). The server is plain TypeScript run by
Node 24's type stripping, with no framework ([ADR 0004](docs/adr/0004-no-server-framework.md));
the page is React and Vite. Reading the world save is the
[enshrouded-save](https://github.com/Kombuchelada/enshrouded-save) package's job
([ADR 0006](docs/adr/0006-save-reading-in-its-own-package.md)).

## Checks

Run these before every push. CI (`.github/workflows/ci.yml`) is the full list: when it gains
a job, run that too.

```sh
pnpm check                      # oxlint, tsc, vite build, vitest, Playwright
pnpm coverage                   # vitest with coverage of server/
node scripts/build-site.ts      # the project site, into build/site
actionlint                      # the workflows
docker build .                  # the image
```

`pnpm demo` runs a made-up server on :8080 for looking at the page; `pnpm dev` serves the
page with hot reload and proxies `/api` to it.

## Behaviour that's a contract

- **The environment variables** in `server/config.ts` and their defaults are documented in
  [docs/configuration.md](docs/configuration.md) and the Unraid template. Change all three
  together. A bad setting stops the container with a message naming it; never start
  half-working.
- **The `/api` shapes** in `server/types.ts`. A host and a mirror may run different
  versions, and the mirror serves what the host pushed, so the page must cope with fields
  it doesn't know and fields that are missing.
- **The host-to-mirror push** (`IngestBody` and `IngestAnswer` in `server/relay.ts`) is a
  protocol between versions. Add optional fields; don't rename or remove them.
- **The metric names, labels and units at `/metrics`** (`server/metrics.ts`), listed in
  [docs/grafana.md](docs/grafana.md): people's dashboards and alerts depend on them. Add, but
  don't rename or remove one. `grafana/enshrouded.json` may ask only for metrics that exist.
- **Restart, stop and start are off without `ALTARWATCH_PASSWORD`**, and from a mirror only
  when the host sets `ALTARWATCH_MIRROR_CONTROLS` and the mirror has a password too
  ([ADR 0002](docs/adr/0002-controls-off-by-default.md)). `test/mirror.test.ts` holds this.
- **The game's folder is read-only.** Altarwatch writes only to its data folder
  ([ADR 0003](docs/adr/0003-read-only-folder-optional-socket.md)).
- **State never rests on hue.** The flame is lit (filled, bright, moving), kindling
  (dashed, pulsing) or out (a still outline), and the headline says it in words
  ([ADR 0005](docs/adr/0005-state-as-a-flame.md)). Charts tell series apart by dash and
  marker, not colour alone. The maintainer is colorblind and checks this.
- **Blocks built is the net change** since each altar's area was first seen, never a raw
  count: an area also holds the world's ruins. The README and site explain it.
- **Demo mode and screenshots use made-up names.** Never put a real player's name, a real
  world name or a real address in the repo.
- `docs/adr/` records the design decisions. Read the relevant one before changing what it
  covers, and add one for a new decision that's hard to undo.

## The page

- Altarwatch's look is "Shroud": the palette and type rules are at the top of
  `web/styles.css`. Archivo is the only typeface, bundled, with no web font requests.
- After a visual change, run `node scripts/screenshots.ts` (after `pnpm build`) and look at
  the three shots, dark and light. Commit them when the change is meant to show.

## Commits and PRs

- Branch from `main`. Changes reach `main` through PRs, and the maintainer merges them.
- Commit subjects are imperative and about the product ("Show who's on from the Docker log
  when the image has no log file"). The body says what changed and why. End with a
  `Co-Authored-By:` trailer for the agent.
- A test earns its place by failing on a regression nothing else catches. Say in the commit
  which contract it protects.
- A PR body says what changed, how it was tested (with evidence), and what couldn't be
  tested without a real server. It ends with
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## Releasing

A user-visible change adds a line under `## [Unreleased]` in `CHANGELOG.md`. To release,
follow [docs/RELEASING.md](docs/RELEASING.md): bump the version, close the changelog section,
merge, and push a `v<version>` tag. Pushing a tag publishes an image, so push one only when
the maintainer asks.
