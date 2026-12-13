# One image, two modes

Altarwatch is one image. `ALTARWATCH_MODE=host`, the default, runs beside the game and reads
it. `ALTARWATCH_MODE=mirror` runs anywhere public and shows what a host pushes to it.

## Context

A dedicated server often runs on a home network, and the people who play on it don't. The
page is most useful to them, but opening a port at home for a status page trades a small
convenience for a standing exposure, and many home connections can't take an inbound port
at all (CGNAT).

## Decision

- **The host pushes; the mirror never connects back.** After each 5-second sample the host
  POSTs to the mirror's `/api/ingest` what the mirror lacks (`server/relay.ts`). The mirror
  answers with what it holds (a cursor), so an empty or restarted mirror gets the whole week
  in the next push, and a missed push is made up by the one after.
- **The mirror keeps nothing on disk.** It holds the pushed history in memory
  (`server/mirror.ts`). It needs no volume, so any container host will do.
- **A bearer token** set on both sides authorises the pushes. The mirror refuses to start
  without one.
- **Restarts asked on the mirror ride the push's answer**, run on the host, and the host's
  reply comes back with the push after ([0002](0002-controls-off-by-default.md)).
- **One image and one page** for both modes. On a mirror, the page's footer says it is a
  copy, and a notice says when the host has been quiet for more than 30 seconds.

## Alternatives rejected

- **A tunnel or reverse proxy to the host.** It works, but it is the inbound exposure the
  mirror exists to avoid, and it is one more service to run.
- **The mirror polling the host.** That needs the host reachable from outside, the same
  problem.
- **A separate mirror image or app.** Two things to version, build and document for one
  page, and they would drift.

## Consequences

- Nothing at home is reachable from the internet. If the mirror is compromised, the
  attacker gets the pushed statistics and, at most, queued restart requests that the host
  only honours when it allows them.
- The host and the mirror can run different versions, so the push is a protocol: fields are
  added, never renamed or removed ([AGENTS.md](../../AGENTS.md#behaviour-thats-a-contract)).
- The mirror lags the host by one push, about five seconds.
