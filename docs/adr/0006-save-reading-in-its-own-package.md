# Reading the save lives in its own package

The world save is read by [enshrouded-save](https://github.com/Kombuchelada/enshrouded-save),
a separate library and command line tool on npm. Altarwatch depends on it and keeps only the
parts that are about a status page: which statistics to show, and the baseline blocks built
is counted from.

## Context

The save format (`world0.ksd`) is undocumented. Reading the altars, the placed objects and
the blocks inside each altar's area took reverse engineering: the container format, the
zstd blocks, the voxel encoding, and the names of thousands of items. That work is useful
to anyone curious about their world, not only to people running a status page, and it
changes on its own schedule, when the game updates its format.

## Decision

- **enshrouded-save** owns the format: `readWorld`, `areaBlocks`, `blocksBuilt`, the names
  table, and the written-up format in its `docs/FORMAT.md`.
- **Altarwatch** owns `server/save-reader.ts`: reading the live save and the zipped
  backups, caching each backup once, keeping `blocks-baseline.json` in its data folder, and
  choosing the top ten objects and top eight blocks for the page.

## Alternatives rejected

- **Keeping the reader inside Altarwatch.** Nobody could use it without running a server
  image, and a format fix would mean a new image.
- **One repository with both.** Two release cycles, two audiences (npm and Docker), one
  issue tracker mixing them.

## Consequences

- A game update that changes the format is fixed and released in enshrouded-save, then
  picked up here by a dependency bump.
- Altarwatch's tests don't re-test the format; enshrouded-save's own tests do.
- Until enshrouded-save is on npm, `package.json` names its GitHub release's tarball by
  address, and the lockfile pins its hash. A bump is a new address; once it's on npm, a
  version range replaces it.
