// GET /metrics: the newest reading as Prometheus gauges, for Grafana and
// alerts. It says nothing the page doesn't. The names are a contract with
// people's dashboards and alerts, listed in docs/grafana.md: add to them, but
// don't rename or remove one. Units are Prometheus's base ones (seconds,
// bytes), and what couldn't be read is left out, not zero.

import type { Sample, Snapshot } from './types.ts';

export const METRICS_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

type Labels = Record<string, string | number>;

const escape = (value: string | number) => String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');
const labelled = (labels: Labels) => {
  const pairs = Object.entries(labels).map(([name, value]) => `${name}="${escape(value)}"`);
  return pairs.length ? `{${pairs.join(',')}}` : '';
};
const seconds = (ms: number | null | undefined) => (typeof ms === 'number' ? ms / 1000 : null);

export function metricsOf({ sample, snapshot, lastAt }: {
  /** The newest sample and snapshot; null when there is none, or a mirror's host has stopped reporting. */
  sample: Sample | null;
  snapshot: Snapshot | null;
  /** When the server was last read, ms. */
  lastAt: number | null;
}): string {
  const lines: string[] = [];
  const gauges = (name: string, help: string, values: [Labels, number | null | undefined][]) => {
    const known = values.filter((v): v is [Labels, number] => typeof v[1] === 'number' && Number.isFinite(v[1]));
    if (known.length) lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, ...known.map(([labels, value]) => `${name}${labelled(labels)} ${value}`));
  };
  const gauge = (name: string, help: string, value: number | null | undefined) => gauges(name, help, [[{}, value]]);

  gauge('altarwatch_last_reading_timestamp_seconds', 'When Altarwatch last read the server, or a mirror last heard from its host.', seconds(lastAt));

  gauge('enshrouded_up', 'Whether the game answers its query port: 1 or 0.', sample?.up);
  const game = snapshot?.game;
  if (game) gauges('enshrouded_info', 'The server’s name and the game’s version. Always 1.', [[{ name: game.name, version: game.version }, 1]]);
  gauge('enshrouded_players', 'Players on.', sample?.players);
  gauge('enshrouded_players_max', 'Player slots.', game?.maxPlayers ?? snapshot?.settings?.slots);
  const players = snapshot?.players ?? [];
  gauges('enshrouded_player_online', 'Each player who is on. Always 1; the series ends when they leave.', players.map((p) => [{ player: p.name }, 1]));
  gauges('enshrouded_player_ping_seconds', 'Each player’s ping.', players.map((p) => [{ player: p.name }, seconds(p.ping)]));

  gauge('enshrouded_tick_average_seconds', 'The game’s average tick over the last minute.', seconds(sample?.tickAvg));
  gauge('enshrouded_tick_longest_seconds', 'The game’s longest tick over the last minute.', seconds(sample?.tickMax));
  gauge('enshrouded_entities', 'Entities the game simulates.', sample?.entities);
  gauge('enshrouded_cpu_cores', 'CPU in use, in cores.', sample?.cpu);
  gauge('enshrouded_memory_bytes', 'Memory in use, without the page cache.', sample?.mem);
  gauge('enshrouded_memory_limit_bytes', 'The container’s memory limit, when it has one.', snapshot?.container?.memLimit);
  gauge('enshrouded_network_receive_bytes_per_second', 'Network in.', sample?.rx);
  gauge('enshrouded_network_transmit_bytes_per_second', 'Network out.', sample?.tx);
  gauge('enshrouded_container_start_timestamp_seconds', 'When the game’s container last started.', seconds(snapshot?.container?.startedAt));

  gauge('enshrouded_backups', 'Zipped backups the server keeps.', snapshot?.backups?.count);
  gauge('enshrouded_last_backup_timestamp_seconds', 'When the newest backup was made.', seconds(snapshot?.backups?.newestAt));

  const world = snapshot?.world;
  if (world) {
    gauge('enshrouded_world_save_timestamp_seconds', 'When the world was last saved.', seconds(world.savedAt));
    gauge('enshrouded_world_age_seconds', 'How long the world has run, by the game’s clock.', seconds(world.ageMs));
    gauge('enshrouded_altars', 'Flame Altars in the world.', world.altars.length);
    gauges('enshrouded_altar_size_meters', 'The width of each Flame Altar’s build area, with its place on the map in meters: x east, z north.', world.altars.map((a) => [{ altar: a.id, x: a.x, z: a.z }, a.size]));
    gauge('enshrouded_villagers', 'Villagers rescued.', world.villagers.length);
    gauge('enshrouded_objects_placed', 'Objects players have placed, not counting building blocks.', world.placed.total);
    gauges('enshrouded_objects_placed_top', 'The kinds of object placed most.', world.placed.top.map((o) => [{ object: o.name }, o.count]));
    gauge('enshrouded_blocks_built', 'Building blocks added, less those taken down, since each altar’s area was first seen.', world.blocks?.built);
    gauges('enshrouded_blocks_built_top', 'The kinds of building block built most, counted the same way.', (world.blocks?.top ?? []).map((b) => [{ block: b.name }, b.count]));
  }
  return lines.length ? `${lines.join('\n')}\n` : '';
}
