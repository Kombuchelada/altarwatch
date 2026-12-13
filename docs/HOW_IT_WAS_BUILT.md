# How Altarwatch is built

Altarwatch is built by directing AI coding agents. The maintainer decides what it should do,
makes the design calls, checks the results against a real server, and publishes the
releases. Agents ([Claude Code](https://claude.com/claude-code)) write the code, the tests,
the docs and the pull requests. Commits carry a `Co-Authored-By: Claude` trailer and PRs end
with "Generated with Claude Code", because that's how the work gets done.

[Glowbar](https://github.com/Kombuchelada/glowbar/blob/main/docs/HOW_IT_WAS_BUILT.md) and
[Netbar](https://github.com/Kombuchelada/netbar/blob/main/docs/HOW_IT_WAS_BUILT.md) describe
the same workflow, issue by issue. Altarwatch's early history happened somewhere private, so
this page tells it as a story instead, and says where the public record starts.

## Where it came from

Altarwatch started as one tool in the maintainer's private home-server repository: a
dashboard for the Enshrouded server a group of friends plays on. It showed who was on and
charted how the server was running. The friends couldn't reach the home network, so a copy
of the dashboard ran on a cloud host, and the home server pushed its readings to it. That
copy became mirror mode ([ADR 0001](adr/0001-one-image-two-modes.md)).

## Reading the save

The maintainer asked an agent for a deep dive into the world save, `world0.ksd`, to see what
statistics could come out of it, with the instruction to reverse engineer it if it wasn't
easily readable. It wasn't documented anywhere. Working from the bytes, the agent found the
container (a header, then blocks, most of them zstd-compressed, with a directory at the
end), the sections that hold each Flame Altar's area, the placed objects, and the
villagers. Item names came from the game client's own data files, extracted with an
open-source tool, and are shipped as a table.

The blocks inside each altar's area were the hard part. The maintainer ran controlled
experiments in the game while the agent diffed the saves before and after: a save with
nothing changed, one with a single rough wood block placed, one with two. Each placed block
changed a known number of voxels in a known way, which pinned down the encoding. That work
was handed to a separate agent while the main one shipped the rest of the dashboard.

One finding changed what the page shows. An altar's area also holds the ruins the world was
generated with, so a raw count of blocks credited the players with every ruined wall. The
page counts the change since each area was first seen instead, and says so.

## Splitting it out

The maintainer then asked what it would take to package this for other people, and made the
calls:

- **Two repositories**: the save reading as its own library and command line tool,
  [enshrouded-save](https://github.com/Kombuchelada/enshrouded-save) on npm, and the page as
  a Docker image on GHCR ([ADR 0006](adr/0006-save-reading-in-its-own-package.md)).
- **An Unraid Community Applications template** and a public-mirror mode, and no Pelican egg.
- **Restart, stop and start configurable**, off unless a password is set
  ([ADR 0002](adr/0002-controls-off-by-default.md)).
- **The name**, Altarwatch, from a shortlist.

Generalising it meant handling server setups the original never saw: finding the save and
log in the layouts of the two common images and a plain SteamCMD install, reading the log
from Docker when an image writes it to stdout, and leaving each part of the page off when
the file or permission it needs isn't there
([ADR 0003](adr/0003-read-only-folder-optional-socket.md)).

## The redesign

The original looked like the rest of the home-server tools. The maintainer asked for it to
be redesigned with a frontend-design brief: something that belongs to this game rather than
a generic dashboard. The agent proposed a plan before writing any CSS: a palette ("Shroud",
blue-grey fog with one ember colour kept for fire), one typeface with its width axis doing
the work of a second, and the map of the Flame Altars as the first thing on the page. The
maintainer approved it.

The agent then worked from screenshots of the page in dark and light themes, on a desktop
and a phone, and critiqued its own output. The first map was mostly empty grid with the
altars as specks, so the altars became lights with a glow on a faint dotted grid. The scale
bar overlapped an altar on a phone, and the flame's glow was clipped into a box; both were
fixed and shot again. The maintainer is colorblind, so the server's state is a flame that
differs by fill, outline and motion, and says it in words
([ADR 0005](adr/0005-state-as-a-flame.md)).

## Tests

Each test has to name the contract it protects and the regression that would turn it red,
and tests that only restate the code are cut. The host-and-mirror tests run the real HTTP
server, relay and mirror on a socket, with no mocks; the browser tests drive the built page
against demo mode on a desktop and a phone. The test that keeps a mirror from restarting a
host that didn't allow it was checked by breaking the rule on purpose and watching it fail.

## What the maintainer owns

- **Choosing the problem.** A status page their friends would use, and the save statistics
  worth showing.
- **The game.** Placing blocks for the experiments that cracked the voxel encoding.
- **Judgement.** The split into two packages, what's configurable and what's off by
  default, which platforms to ship for, the design direction.
- **Checking on a real server.** The image was run against the maintainer's own server,
  read-only, before release.
- **Publishing.** Creating the repositories, the npm package and the image, and every merge.

## From here

Work on Altarwatch now goes through this repository: an issue that says what's wanted, a
branch, and a PR that says how it was tested and what wasn't, merged by the maintainer.
