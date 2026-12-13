# A public mirror

The host, beside the game, may be on a home network that players can't
reach. A mirror is a second Altarwatch, somewhere public, that shows the same
page. The host pushes to it every five seconds; the mirror never connects to
the host, so nothing at home is opened to the internet.

```
  game ── host Altarwatch ──push──▶ mirror Altarwatch ◀── players
          (your network)           (a VPS, Railway, Fly…)
```

## Set it up

1. Make a token: `openssl rand -hex 32`.
2. Start the mirror with `ALTARWATCH_MODE=mirror` and
   `ALTARWATCH_MIRROR_TOKEN=<token>`. It needs no volume: it keeps what the
   host sends in memory, and an empty mirror is sent the whole week the next
   time the host pushes. [examples/mirror.compose.yaml](../examples/mirror.compose.yaml)
   is one way; on Railway or Fly, deploy `ghcr.io/kombuchelada/altarwatch`
   with the same two variables, and give it HTTPS.
3. On the host, set `ALTARWATCH_MIRROR_URL=https://<the mirror>` and the same
   `ALTARWATCH_MIRROR_TOKEN`, and restart it.

The page on the host notes when a push fails, and the mirror's page notes
when the host has gone quiet for more than 30 seconds.

## Restarting from the mirror

Off unless both sides turn it on:

- the host sets `ALTARWATCH_PASSWORD` (and has Docker's socket) and
  `ALTARWATCH_MIRROR_CONTROLS=true`;
- the mirror sets its own `ALTARWATCH_PASSWORD`.

A restart asked on the mirror waits for the host's next push, runs on the
host, and the host's answer comes back with the push after. The mirror
refuses one while the host is quiet, and the host drops one more than a
minute old.
