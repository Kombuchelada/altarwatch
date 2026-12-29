<p align="center">
  <img src="docs/images/icon.png" width="112" height="112" alt="Altarwatch icon: an ember flame over a hearth line">
</p>

<h1 align="center">Altarwatch</h1>

<p align="center">
  <a href="https://github.com/Kombuchelada/altarwatch/actions/workflows/ci.yml"><img src="https://github.com/Kombuchelada/altarwatch/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/Kombuchelada/altarwatch/releases/latest"><img src="https://img.shields.io/github/v/release/Kombuchelada/altarwatch" alt="Latest release"></a>
  <a href="https://github.com/Kombuchelada/altarwatch/pkgs/container/altarwatch"><img src="https://img.shields.io/badge/image-ghcr.io-2496ED?logo=docker&logoColor=white" alt="Docker image on GHCR"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Kombuchelada/altarwatch" alt="License: MIT"></a>
</p>

<p align="center">
  <b>A status page for an Enshrouded dedicated server.</b><br>
  Whether it's up and who's on, how it's running, and a map of your Flame Altars with what
  has been built at them, read straight from the world save.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.png">
    <img src="docs/screenshots/desktop-light.png" alt="Altarwatch: the server's state as a lit flame beside the headline 'Long Night is up.', two players with their ping, the join address, and a map of nine Flame Altars">
  </picture>
</p>

Altarwatch runs as one small container beside the game's, with the game's folder mounted
read-only. It works with
[mornedhels/enshrouded-server](https://github.com/mornedhels/enshrouded-server),
[jsknnr/enshrouded-server](https://github.com/jsknnr/enshrouded-server), or a plain
SteamCMD install. Players who can't reach your network can use a
[public mirror](#a-public-mirror) instead. More at
[kombuchelada.github.io/altarwatch](https://kombuchelada.github.io/altarwatch/).

<img align="right" src="docs/screenshots/phone-dark.png" width="240" alt="Altarwatch on a phone, dark theme">

## What it shows

- **Up or down**, as a flame: lit and moving while the server answers, a pulsing outline
  while it starts or restarts, a still outline when it's off. The headline says the same in
  words.
- **Who's on**, how long they've played, and their ping, from the game's log.
- **The world**: every Flame Altar at its true place and size, the blocks built and objects
  placed, and the villagers rescued. With the server's backups, how those grew over the
  week.
- **How it's running**: players, tick time, CPU, memory, network and ping, over the last
  hour to the last week, in the viewer's own time zone. Every chart can be shown as a
  table.
- **Restart, stop and start**, only if you set a password.

Anything Altarwatch can't read is left off the page rather than shown as a zero.

<br clear="right">

## Run it

### Docker Compose

Beside the game's container:

```yaml
services:
  altarwatch:
    image: ghcr.io/kombuchelada/altarwatch:latest
    restart: unless-stopped
    ports:
      - 8080:8080
    group_add:
      - "${DOCKER_GID}"   # stat -c %g /var/run/docker.sock
    volumes:
      - ./game:/server:ro                               # the game's folder
      - /var/run/docker.sock:/var/run/docker.sock:ro    # optional
      - altarwatch:/data
    environment:
      ALTARWATCH_QUERY: enshrouded:15637
      ALTARWATCH_CONTAINER: enshrouded
      ALTARWATCH_JOIN: play.example.com:15637
volumes:
  altarwatch:
```

Complete files for each image are in [examples/](examples/). Every setting is in
[docs/configuration.md](docs/configuration.md).

### Unraid

Altarwatch is in Community Applications: search for **Altarwatch** in the **Apps** tab. Point
**Server folder** at the game container's folder and **Query address** at the game's query
port. Questions about the Unraid setup go in the
[support thread](https://forums.unraid.net/topic/201612-support-altarwatch-a-status-page-for-your-enshrouded-server/).

### Try it without a server

```sh
docker run --rm -p 8080:8080 -e ALTARWATCH_DEMO=1 -e ALTARWATCH_PASSWORD=demo ghcr.io/kombuchelada/altarwatch
```

Then open <http://localhost:8080>. Demo mode shows a made-up server; the password `demo`
lets you try the restart button, which changes nothing.

## A public mirror

If the server is on a home network, run a second copy somewhere public with
`ALTARWATCH_MODE=mirror`. The host pushes to it every five seconds and the mirror never
connects back, so nothing at home is opened to the internet. Restarts from the mirror are
off unless both sides turn them on. See [docs/mirror.md](docs/mirror.md).

## Grafana

If you use Grafana, you can have your Enshrouded server in it: who's been on, how the server
runs, the Flame Altars on a map, and what's been built, for as far back as you keep it. You can
also be told when the server goes down or a backup is late.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/grafana-dark.png">
    <img src="docs/screenshots/grafana-light.png" width="760" alt="The Grafana dashboard with a week of a made-up server: up with two players on, a timeline of who was on, tick time, ping, CPU, memory and network, nine Flame Altars on a map, and blocks built and objects placed over time">
  </picture>
</p>

You need Altarwatch 0.2.0 or later, Prometheus, and Grafana 11 or later. Altarwatch gives its
readings at `/metrics` with nothing to turn on.

1. **Point Prometheus at Altarwatch.** Add this to `prometheus.yml`, with the address you open
   Altarwatch at, and restart Prometheus:

   ```yaml
   scrape_configs:
     - job_name: altarwatch
       static_configs:
         - targets: ['192.168.1.10:8080']
   ```

2. **Import the dashboard.** In Grafana, choose **Dashboards → New → Import**, enter `26310` and
   choose **Load**. That's its number [on grafana.com](https://grafana.com/grafana/dashboards/26310).
   If your Grafana can't reach the internet, upload
   [enshrouded.json](https://raw.githubusercontent.com/Kombuchelada/altarwatch/main/grafana/enshrouded.json)
   there instead (right-click, **Save link as**).
3. **Pick your Prometheus** under **Data source** at the top of the dashboard. The charts fill in
   from then on.

Don't have Prometheus and Grafana yet? [examples/grafana.compose.yaml](examples/grafana.compose.yaml)
runs both beside Altarwatch. [docs/grafana.md](docs/grafana.md) lists every metric, with alerts
to copy and what to check when the dashboard is empty.

## How it works

- **The world** comes from the save, decoded by
  [enshrouded-save](https://github.com/Kombuchelada/enshrouded-save), and from the zipped
  backups for the charts. Altarwatch reads the save at most once a minute.
- **Up or down, name, version and player count** come from the game's Steam query port
  (A2S_INFO), every five seconds.
- **Who's on, ping and tick time** come from the game's log: the log file, or the
  container's output through Docker when the image writes its log to stdout.
- **CPU, memory, network, and restart, stop and start** use the Docker Engine API over its
  socket.
- **The mirror** takes pushes from the host with a bearer token, and hands back any
  restart asked for there in its answer to the next push.

The server is plain TypeScript run by Node 24 with no framework; the page is React and Vite.
The design decisions are recorded in [docs/adr](docs/adr/README.md).

## FAQ

**Does it need Docker's socket?**
No. Without it you still get the server's state, players and the world. You lose CPU,
memory and network, the difference between "stopped" and "not answering", the log on
images that write it to stdout, and restart, stop and start. The socket is root on the
host, so mount it only if you want those ([SECURITY.md](SECURITY.md)).

**Can it change my server or my world?**
It can't change your world: the game's folder is mounted read-only and Altarwatch writes
only to its own `/data`. It can restart, stop and start the server's container only if
you set `ALTARWATCH_PASSWORD` and mount Docker's socket.

**Which server images does it work with?**
Altarwatch knows where mornedhels/enshrouded-server, jsknnr/enshrouded-server and a plain
SteamCMD install keep their files, and has been run against a mornedhels server. Others
will work if they keep `enshrouded_server.json` and the `savegame` folder in the usual
places; if not, each path can be set outright. If yours doesn't work,
[open a setup report](../../issues/new?template=setup-report.yml).

**Why is "blocks built" lower than the blocks in my base?**
An altar's area also holds the ruins the world was generated with, so a raw count would
credit your players with every ruined wall. Altarwatch counts the change since it first saw
each altar's area, starting from the oldest backup it finds. Blocks taken down count
against it.

**Can anyone who opens the page restart the server?**
No. Restart, stop and start appear only when you set a password, and need it.

**Does it run on Unraid, or on arm64?**
Yes to both. There's an Unraid template, and the image is built for amd64 and arm64. The
Enshrouded server itself needs x86, so on arm64 Altarwatch is most useful as a mirror.

## How it's built

Altarwatch is built by directing AI coding agents. The maintainer chose the problem, ran the
in-game experiments that cracked the save's block encoding, made the design calls, and
checked each build against a real server. [docs/HOW_IT_WAS_BUILT.md](docs/HOW_IT_WAS_BUILT.md)
tells the story, and [docs/adr](docs/adr/README.md) records the design decisions.

## Develop

Node 24 and pnpm.

```sh
pnpm install
pnpm demo                     # the server, with a made-up world, on :8080
pnpm dev                      # the page, with hot reload, on :5173
pnpm check                    # lint, types, build, tests, browser tests
pnpm coverage                 # the tests with coverage of server/
node scripts/screenshots.ts   # the screenshots above, from the demo
node scripts/build-site.ts    # the project site, into build/site
```

[AGENTS.md](AGENTS.md) has the behaviour that's a contract.

### Releases

Pushing a `v<version>` tag builds the image for amd64 and arm64, pushes it to GHCR, and
publishes a GitHub release with the notes from [CHANGELOG.md](CHANGELOG.md). See
[docs/RELEASING.md](docs/RELEASING.md).

## Not affiliated

Enshrouded is a trademark of Keen Games GmbH. Altarwatch is a fan project, not made or
endorsed by Keen Games.

## Support

- **Questions and ideas:** ask in [Discussions](https://github.com/Kombuchelada/kombuchelada.github.io/discussions), one forum for all my projects.
- **Bugs:** [open an issue](https://github.com/Kombuchelada/altarwatch/issues/new/choose).
- **No GitHub account:** [other ways to reach me](https://kombuchelada.github.io/#help).

If Altarwatch is useful to you, you can [support my work on Ko-fi](https://ko-fi.com/captain_dan).

## License

[MIT](LICENSE)
