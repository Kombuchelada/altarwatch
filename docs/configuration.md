# Configuration

Altarwatch is set up with environment variables alone. It checks them at
start and, if one is wrong, says which and stops.

## What it reads, and what each part of the page needs

| On the page | Needs |
| --- | --- |
| Up or down, name, players, version | The game's query port (`ALTARWATCH_QUERY`) |
| The map, blocks built, objects placed, villagers | The world save, in the server folder |
| The blocks built and objects placed charts | The server's zipped backups, if it keeps them |
| Who's on, ping, tick time | The game's log: a file in the server folder, or the container's output through Docker's socket |
| CPU, memory, network; "stopped" rather than "not answering" | Docker's socket |
| Restart, stop and start | Docker's socket and `ALTARWATCH_PASSWORD` |
| Slots, difficulty, voice and text chat | `enshrouded_server.json`, in the server folder |

Anything it can't read is left off the page rather than shown empty. The same readings are at
`/metrics` for Prometheus and Grafana: see [grafana.md](grafana.md).

## Host mode (the default)

| Variable | Default | |
| --- | --- | --- |
| `ALTARWATCH_PORT` | `8080` | The page's port. `PORT` is read too, for hosts that set it. |
| `ALTARWATCH_SERVER_DIR` | `/server` | The game's folder, mounted read-only. Altarwatch finds `enshrouded_server.json` at its top or under `server/`, follows its `saveDirectory` and `logDirectory`, and otherwise looks for the save where the common images keep it. |
| `ALTARWATCH_DATA_DIR` | `/data` | Altarwatch's own files: a week of chart history, and the first sighting of each altar's area, which blocks built are counted from. Keep it on a volume. |
| `ALTARWATCH_QUERY` | `127.0.0.1:15637` | The game's Steam query port, as `host:port`. Beside the game in Compose, that is `enshrouded:15637`. An IPv6 address goes in brackets: `[2001:db8::7]:15637`. |
| `ALTARWATCH_DOCKER_SOCKET` | `/var/run/docker.sock` | Docker's socket. Used when it exists. The container's user must be able to read it: `group_add` the socket's group, or run as root. |
| `ALTARWATCH_CONTAINER` | `enshrouded` | The game container's name. |
| `ALTARWATCH_JOIN` | none | The address players type into the game, shown with a Copy button. |
| `ALTARWATCH_PASSWORD` | none | Turns on restart, stop and start for whoever signs in with it. Without it, the page only reads, and the buttons aren't shown. |
| `ALTARWATCH_SESSION_SECRET` | from the password | Signs the sign-in cookie, which lasts 30 days. Changing the password signs everyone out. |
| `ALTARWATCH_DEMO` | off | `1` shows a made-up server, for trying the page without one. |

### Paths, when the folder is laid out some other way

| Variable | |
| --- | --- |
| `ALTARWATCH_CONFIG_FILE` | `enshrouded_server.json` |
| `ALTARWATCH_SAVE_FILE` | The world save, `world0.ksd` or another `.ksd` |
| `ALTARWATCH_LOG_FILE` | `enshrouded_server.log` |
| `ALTARWATCH_BACKUPS_DIR` | A folder of zipped backups, each holding the save |

### Pushing to a mirror

| Variable | |
| --- | --- |
| `ALTARWATCH_MIRROR_URL` | The mirror's address, starting `https://`. |
| `ALTARWATCH_MIRROR_TOKEN` | The token the mirror was started with. |
| `ALTARWATCH_MIRROR_CONTROLS` | `true` lets someone signed in on the mirror restart, stop and start this server. Off unless set, and it needs `ALTARWATCH_PASSWORD` and the socket here too. |

See [mirror.md](mirror.md).

## Mirror mode

| Variable | Default | |
| --- | --- | --- |
| `ALTARWATCH_MODE` | `host` | `mirror` for a mirror. |
| `ALTARWATCH_MIRROR_TOKEN` | required | The token the host pushes with. |
| `ALTARWATCH_PASSWORD` | none | Turns on restart, stop and start here, when the host allows them too. |
| `ALTARWATCH_PORT`, `ALTARWATCH_SESSION_SECRET` | | As above. |

## Behind a proxy

Altarwatch speaks plain HTTP. Behind a proxy that ends HTTPS, pass
`X-Forwarded-Proto: https` so the sign-in cookie is marked Secure, and
`X-Forwarded-For` so wrong passwords are counted per visitor (ten in fifteen
minutes locks an address out for a while).
