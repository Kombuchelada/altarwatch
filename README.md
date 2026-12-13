# Altarwatch

A status page for an Enshrouded dedicated server. It tells your players
whether the server is up and who's on, charts how it is running, and maps
the Flame Altars in your world with what has been built at them, read
straight from the save.

![Altarwatch, dark](docs/screenshots/desktop-dark.png)

It runs as one small container beside the game's, with the game's folder
mounted read-only. It works with
[mornedhels/enshrouded-server](https://github.com/mornedhels/enshrouded-server),
[jsknnr/enshrouded-server](https://github.com/jsknnr/enshrouded-server), or a
plain SteamCMD install.

<p>
  <img src="docs/screenshots/desktop-light.png" alt="Altarwatch, light" width="66%">
  <img src="docs/screenshots/phone-dark.png" alt="Altarwatch on a phone" width="30%">
</p>

## What it shows

- **Up or down**, as a flame: lit and moving while the server answers, a
  pulsing outline while it starts or restarts, a still outline when it is
  off. The headline says the same in words.
- **Who's on**, how long they've played, and their ping, from the game's log.
- **The world**: every Flame Altar at its true place and size, the blocks
  built and objects placed, and the villagers rescued. With the server's
  backups, how those grew over the week.
- **How it's running**: players, tick time, CPU, memory, network and ping,
  over the last hour to the last week, in the viewer's own time zone.
- **Restart, stop and start**, only if you set a password.

### Blocks built

An altar's area also holds the ruins the world was generated with, so a raw
count of blocks would credit your players with every ruined wall. Altarwatch
counts the change since it first saw each altar's area instead, from the
oldest backup it finds. Blocks taken down count against it.

## Run it

With Docker Compose, beside the game's container:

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

Complete files for each image are in [examples/](examples/). Docker's socket
is optional: without it the page still shows the server's state, players and
world, but not CPU, memory or network, and has no restart button.

On **Unraid**, install it from Community Applications, or add
[unraid/altarwatch.xml](unraid/altarwatch.xml) as a template.

To try the page without a server: `docker run -p 8080:8080 -e
ALTARWATCH_DEMO=1 ghcr.io/kombuchelada/altarwatch`.

Every setting is in [docs/configuration.md](docs/configuration.md).

## A public mirror

If the server is on a home network, run a second copy somewhere public in
mirror mode. The host pushes to it and it never connects back, so nothing
at home is opened to the internet. See [docs/mirror.md](docs/mirror.md).

## Reading saves yourself

The save reading is its own package,
[enshrouded-save](https://github.com/Kombuchelada/enshrouded-save): a
library and a command line tool, with the save format written up.

## Develop

Node 24 and pnpm.

```sh
pnpm install
pnpm demo          # the server, with a made-up world, on :8080
pnpm dev           # the page, with hot reload, on :5173
pnpm check         # lint, types, build, tests, browser tests
node scripts/screenshots.ts   # these screenshots, from the demo
```

The server is plain TypeScript run by Node, with no framework and no
compile step; the page is React and Vite.

## Not affiliated

Enshrouded is a trademark of Keen Games GmbH. Altarwatch is a fan project,
not made or endorsed by Keen Games.

## License

MIT
