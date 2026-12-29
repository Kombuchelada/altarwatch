# Changelog

All notable changes to Altarwatch are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and Altarwatch uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Each release's GitHub notes are taken from its section here, so add a section for the new
version before tagging it (see [docs/RELEASING.md](docs/RELEASING.md)).

## [Unreleased]

## [0.2.0] - 2026-12-28

### Added

- `/metrics`: the server and its world as Prometheus metrics, for Grafana and alerts, with a ready-made Grafana dashboard. The [README](https://github.com/Kombuchelada/altarwatch#grafana) says how to add it. It's always on and says nothing the page doesn't.

### Changed

- The Unraid template's support link is now the Unraid forum's support thread, not GitHub issues.

### Fixed

- The page no longer flickers to "not answering" or a gap in the charts for a few seconds at a time while the server is up. With Docker's socket mounted, roughly one reading in seven could fail for no reason.

## [0.1.0] - 2026-12-13

### Added

- A status page for an Enshrouded dedicated server, run as one container beside the game's with the game's folder mounted read-only.
- The server's state as a flame (lit, kindling or out, told apart by fill, outline and motion) and a sentence, the join address with a Copy button, and who's on with their ping.
- A map of the Flame Altars at their true places and sizes, read from the world save, with blocks built, objects placed and villagers rescued. Blocks built counts the change since each altar's area was first seen, so the ruins already there don't count.
- Charts of players, tick time, CPU, memory, network and ping over the last hour, 6 hours, day or week, in the viewer's time zone, each with a table view.
- Restart, stop and start through Docker's socket, behind a password, off unless one is set.
- Mirror mode: a public copy of the page that the host pushes to and that never connects back, optionally taking restarts when both sides allow them.
- Finds the files of the mornedhels and jsknnr images and of a plain SteamCMD install, and reads the game's log from Docker when the image writes it to stdout.
- Demo mode with a made-up server, an Unraid template, and Compose examples.

[Unreleased]: https://github.com/Kombuchelada/altarwatch/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Kombuchelada/altarwatch/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Kombuchelada/altarwatch/releases/tag/v0.1.0
