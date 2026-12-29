# Grafana and Prometheus

Altarwatch gives its readings at `/metrics`, in the format Prometheus reads, so you can chart
your server and its world in Grafana, keep the history for as long as you like, and set alerts.
It's always on, needs no setting, and says nothing the page doesn't already show. If you put a
password in front of the page at your proxy, cover `/metrics` too.

## Set it up

The steps are in the [README](../README.md#grafana). To start from nothing, use
[examples/grafana.compose.yaml](../examples/grafana.compose.yaml) with the Compose file
Altarwatch is in: it adds Prometheus, set to read Altarwatch, and Grafana, set to read Prometheus.

Charts start when Prometheus does. Altarwatch reads the server every five seconds and the world
once a minute, so a `scrape_interval` of 15 seconds or more loses little.

A [mirror](mirror.md) has `/metrics` too. When its host stops reporting, it leaves out every
`enshrouded_` metric rather than repeat old readings.

## When the dashboard is empty

- **Open `/metrics` on Altarwatch's address** (`http://192.168.1.10:8080/metrics`). You should see
  lines starting `enshrouded_`. If you get Altarwatch's page instead, it's older than 0.2.0.
- **In Prometheus, look at Status → Target health.** `altarwatch` should be up. If it isn't,
  Prometheus can't reach that address: inside a container, `localhost` is the container itself, so
  use the machine's address, or the container's name when both share a Docker network.
- **In Grafana, check the time range and the Data source** at the top of the dashboard. Nothing
  shows for the time before Prometheus was set up.
- **Only CPU, memory and network are missing?** They need Docker's socket: see
  [configuration.md](configuration.md#what-it-reads-and-what-each-part-of-the-page-needs).

## Alerts worth having

| When | Expression |
| --- | --- |
| The server is down, or Altarwatch can't be reached | `enshrouded_up == 0 or absent(enshrouded_up)` |
| No backup for a day | `time() - enshrouded_last_backup_timestamp_seconds > 86400` |
| The world hasn't saved for an hour with players on | `time() - enshrouded_world_save_timestamp_seconds > 3600 and on(instance) enshrouded_players > 0` |
| Close to the memory limit | `enshrouded_memory_bytes / enshrouded_memory_limit_bytes > 0.9` |

## The metrics

All are gauges. What can't be read is left out:
[configuration.md](configuration.md#what-it-reads-and-what-each-part-of-the-page-needs) says what
each part needs, such as Docker's socket for CPU and memory. New ones may be added; these names
and labels won't change without a note in the changelog.

| Metric | |
| --- | --- |
| `altarwatch_last_reading_timestamp_seconds` | When Altarwatch last read the server, or a mirror last heard from its host |
| `enshrouded_up` | 1 when the game answers its query port, else 0 |
| `enshrouded_info{name, version}` | The server's name and the game's version; always 1 |
| `enshrouded_players`, `enshrouded_players_max` | Players on, and slots |
| `enshrouded_player_online{player}` | 1 for each player who is on |
| `enshrouded_player_ping_seconds{player}` | Their ping |
| `enshrouded_tick_average_seconds`, `enshrouded_tick_longest_seconds` | The game's tick over the last minute |
| `enshrouded_entities` | Entities the game simulates |
| `enshrouded_cpu_cores` | CPU in use, in cores |
| `enshrouded_memory_bytes`, `enshrouded_memory_limit_bytes` | Memory in use, and the container's limit when it has one |
| `enshrouded_network_receive_bytes_per_second`, `enshrouded_network_transmit_bytes_per_second` | Network in and out |
| `enshrouded_container_start_timestamp_seconds` | When the game's container last started |
| `enshrouded_backups`, `enshrouded_last_backup_timestamp_seconds` | Zipped backups kept, and when the newest was made |
| `enshrouded_world_save_timestamp_seconds`, `enshrouded_world_age_seconds` | When the world was last saved, and how long it has run |
| `enshrouded_altars` | Flame Altars |
| `enshrouded_altar_size_meters{altar, x, z}` | Each altar's build area, with its place on the map: `x` east, `z` north |
| `enshrouded_villagers` | Villagers rescued |
| `enshrouded_objects_placed`, `enshrouded_objects_placed_top{object}` | Objects players placed, and the kinds placed most |
| `enshrouded_blocks_built`, `enshrouded_blocks_built_top{block}` | Blocks added less those taken down since each altar's area was first seen, and the kinds built most |

A kind that drops out of the most placed or built ends its `_top` series, so use those for a
ranking now, not for history.
