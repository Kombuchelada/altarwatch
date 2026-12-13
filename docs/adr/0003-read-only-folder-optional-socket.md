# A read-only game folder, and an optional Docker socket

Altarwatch reads the game's folder through a read-only mount and writes only to its own
data folder. Docker's socket is optional: each thing that needs it is left off the page
without it.

## Context

The game's folder holds the world save, which is the one thing a player can't get back.
Docker's socket is root on the host. A status page should ask for as little as it can, and
it should be clear what each permission buys.

## Decision

- **The game's folder is mounted at `/server`, read-only** in every example and in the
  Unraid template. `server/layout.ts` finds the config, save, log and backups there by
  following `enshrouded_server.json`, then the places the common images use. The save is
  read whole and decoded in memory; it is never opened for writing.
- **Altarwatch's own files** go to `/data`: the per-minute history (`rollups.jsonl`), the
  activity list (`events.jsonl`), and the first sighting of each altar's area
  (`blocks-baseline.json`), which blocks built is counted from.
- **The socket is used when it is there** (`ALTARWATCH_DOCKER_SOCKET`, default
  `/var/run/docker.sock`). Without it, Altarwatch still shows the server's state from its
  query port, the world from the save, and who's on from the log file.

Without the socket, the page loses:

| | Why |
| --- | --- |
| CPU, memory and network | They come from the container's stats |
| "Stopped" as against "not answering" | Only Docker knows whether the container is running |
| Who's on and tick time, on images that log to stdout | The log is read from the container's output (jsknnr's image) |
| Restart, stop and start | They are Docker API calls |

## Alternatives rejected

- **Reading CPU and memory from inside the game's container**, or a sidecar agent. More
  moving parts, and still needs a privilege of some kind.
- **A read-write mount, to make backups.** The images already make backups; Altarwatch
  reads them for the charts.
- **Requiring the socket.** It would make the read-only setup impossible.

## Consequences

- An Altarwatch bug can't damage the world save.
- The page has to handle every part being absent, and says why rather than showing a zero.
- The container's user must be able to read the socket: `group_add` its group, or run as
  root, as the Unraid template does.
