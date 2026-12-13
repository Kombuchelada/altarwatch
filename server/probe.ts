// The live readings: the container (Docker), the game (its Steam query,
// A2S_INFO), and the settings and backups from its folder.

import { createSocket } from 'node:dgram';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Docker } from './docker.ts';
import type { Snapshot } from './types.ts';

type Inspect = {
  State: { Status: string; Running: boolean; StartedAt: string };
  RestartCount: number;
  Config: { Image: string };
  HostConfig: { Memory: number };
};

type Stats = {
  read: string;
  cpu_stats: { cpu_usage: { total_usage: number } };
  memory_stats: { usage?: number; stats?: { inactive_file?: number } };
  networks?: Record<string, { rx_bytes: number; tx_bytes: number }>;
};

/** A counter reading, to turn the next one into a rate. */
export type Counters = { at: number; cpuNs: number; rx: number; tx: number };

const DOCKER_TIMEOUT_MS = 5_000;

const dateOf = (text: string) => {
  const t = Date.parse(text);
  return Number.isFinite(t) && t > 0 ? t : null;
};

/** The container, or null when Docker has none by that name. Throws when Docker itself fails. */
export async function readContainer(docker: Docker, name: string): Promise<Snapshot['container']> {
  const { status, body } = await docker.call('GET', `/containers/${encodeURIComponent(name)}/json`, DOCKER_TIMEOUT_MS);
  if (status === 404) return null;
  if (status !== 200) throw new Error(`Docker answered ${status}`);
  const c = JSON.parse(body) as Inspect;
  return {
    running: c.State.Running,
    status: c.State.Status,
    startedAt: dateOf(c.State.StartedAt),
    restarts: c.RestartCount,
    image: c.Config.Image,
    memLimit: c.HostConfig.Memory || null,
  };
}

/** One reading of the running container's counters, and its memory now. */
export async function readStats(docker: Docker, name: string): Promise<{ counters: Counters; mem: number | null }> {
  const { status, body } = await docker.call('GET', `/containers/${encodeURIComponent(name)}/stats?stream=false&one-shot=true`, DOCKER_TIMEOUT_MS);
  if (status !== 200) throw new Error(`Docker answered ${status}`);
  const s = JSON.parse(body) as Stats;
  const nets = Object.values(s.networks ?? {});
  const usage = s.memory_stats.usage;
  return {
    counters: {
      at: dateOf(s.read) ?? Date.now(),
      cpuNs: s.cpu_stats.cpu_usage.total_usage,
      rx: nets.reduce((sum, n) => sum + n.rx_bytes, 0),
      tx: nets.reduce((sum, n) => sum + n.tx_bytes, 0),
    },
    mem: usage === undefined ? null : usage - (s.memory_stats.stats?.inactive_file ?? 0),
  };
}

/** The rates between two counter readings; null where a counter went back (a restart). */
export function ratesOf(before: Counters | null, after: Counters): { cpu: number | null; rx: number | null; tx: number | null } {
  const seconds = before ? (after.at - before.at) / 1000 : 0;
  if (!before || seconds <= 0) return { cpu: null, rx: null, tx: null };
  const rate = (a: number, b: number) => (b >= a ? (b - a) / seconds : null);
  const cpu = rate(before.cpuNs, after.cpuNs);
  return { cpu: cpu === null ? null : cpu / 1e9, rx: rate(before.rx, after.rx), tx: rate(before.tx, after.tx) };
}

export type GameInfo = { name: string; version: string; players: number; maxPlayers: number };

/** Parse an A2S_INFO answer (after the 0xFFFFFFFF 'I' header). */
export function parseInfo(data: Buffer): GameInfo | null {
  if (data.length < 6 || data[4] !== 0x49) return null;
  let at = 6;
  const str = () => {
    const end = data.indexOf(0, at);
    if (end < 0) throw new Error('short');
    const text = data.subarray(at, end).toString('utf8');
    at = end + 1;
    return text;
  };
  try {
    const name = str();
    str(); // map
    str(); // folder
    str(); // game
    at += 2; // app id
    const players = data[at++]!;
    const maxPlayers = data[at++]!;
    at += 5; // bots, server type, environment, visibility, VAC
    const version = str();
    return { name, version, players, maxPlayers };
  } catch {
    return null;
  }
}

/** Ask the game for its A2S_INFO, answering the challenge newer servers send; null when it doesn't answer in time. */
export function queryGame(host: string, port: number, timeoutMs: number): Promise<GameInfo | null> {
  return new Promise((resolve) => {
    const socket = createSocket(host.includes(':') ? 'udp6' : 'udp4');
    const request = Buffer.concat([Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.from('TSource Engine Query\0', 'latin1')]);
    const done = (value: GameInfo | null) => {
      clearTimeout(timer);
      socket.close();
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    socket.on('error', () => done(null));
    socket.on('message', (data) => {
      if (data[4] === 0x41 && data.length >= 9) {
        socket.send(Buffer.concat([request, data.subarray(5, 9)]), port, host);
        return;
      }
      done(parseInfo(data));
    });
    socket.send(request, port, host);
  });
}

/** The zipped backups in a folder: how many, and the newest's time. */
export async function readBackups(folder: string | null): Promise<Snapshot['backups']> {
  if (!folder) return null;
  try {
    const names = (await readdir(folder)).filter((n) => n.endsWith('.zip'));
    const times = await Promise.all(names.map((n) => stat(join(folder, n)).then((s) => s.mtimeMs, () => null)));
    const found = times.filter((t) => t !== null);
    return { count: found.length, newestAt: found.length ? Math.max(...found) : null };
  } catch {
    return null;
  }
}

type ServerJson = { slotCount?: number; gameSettingsPreset?: string; voiceChatMode?: string; enableVoiceChat?: boolean; enableTextChat?: boolean };

/** The settings worth showing; never the role passwords the file also holds. */
export async function readSettings(config: string | null): Promise<Snapshot['settings']> {
  if (!config) return null;
  try {
    const json = JSON.parse(await readFile(config, 'utf8')) as ServerJson;
    return {
      slots: json.slotCount ?? 0,
      preset: json.gameSettingsPreset ?? 'Default',
      voice: json.enableVoiceChat === false ? 'Off' : (json.voiceChatMode ?? 'On'),
      textChat: json.enableTextChat !== false,
    };
  } catch {
    return null;
  }
}
