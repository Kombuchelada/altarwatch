// The host's backend: every SAMPLE_MS it reads the game (its Steam query), the
// new lines of its log, and (with Docker) the container; every minute, the
// slower things: the settings, the backups and the world save. It keeps the
// result as the snapshot and as a sample in the history. The rollups and
// events also go to JSON-lines files in `dataDir`, so a restart keeps the
// charts' last 7 days.
//
// The log comes from its file when the image keeps one, else from Docker's
// copy of the container's output (images that send it to stdout).

import { appendFile, mkdir, open, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { answerOf } from './answer.ts';
import type { Control } from './control.ts';
import type { Docker } from './docker.ts';
import { History, MINUTE, ROLLUP_KEEP_MS, SAMPLE_MS } from './history.ts';
import { findLayout, type Layout, type LayoutOverrides } from './layout.ts';
import { ServerLog } from './log.ts';
import { ratesOf, readBackups, readContainer, readSettings, readStats, type Counters, type GameInfo } from './probe.ts';
import { createSaveReader } from './save-reader.ts';
import type { Action, Answer, Range, Sample, ServerEvent, ServerState, Snapshot } from './types.ts';

const EVENTS_KEPT = 500;
/** Bytes of log read at most in one tick (a first read of a long log takes a few). */
const LOG_CHUNK = 4 * 1024 * 1024;
const SLOW_EVERY_MS = 60_000;

export type SamplerOptions = {
  /** The server's folder, as mounted. */
  dir: string;
  paths?: LayoutOverrides;
  /** Where the history, events and blocks baseline are kept. */
  dataDir: string;
  /** Docker, and the container's name, when the socket is mounted. */
  docker: { api: Docker; container: string } | null;
  query: () => Promise<GameInfo | null>;
  control: Control | null;
  join: string | null;
  now: () => number;
  /** Called after every tick (the relay's push). */
  afterTick?: () => Promise<void>;
};

export type Backend = {
  answer(range: Range, source: Pick<Answer['source'], 'controls'> & Partial<Answer['source']>): Answer;
  /** Run an action; `from` says who asked, for the activity list. */
  act(action: Action, from: string): Promise<string>;
  /** Whether restart, stop and start can run here. */
  controllable: boolean;
  history: History;
  events(): ServerEvent[];
  snapshot(): Snapshot | null;
  close(): Promise<void>;
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function readLines<T>(file: string): Promise<T[]> {
  try {
    return (await readFile(file, 'utf8')).split('\n').flatMap((line) => {
      try {
        return line ? [JSON.parse(line) as T] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

async function rewrite(file: string, rows: unknown[]): Promise<void> {
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  await rename(temp, file);
}

/** The server's state from what could be read. Without Docker, only the game's answer says anything. */
export function stateOf(docker: boolean, container: Snapshot['container'], game: GameInfo | null, hostOnline: boolean, action: Snapshot['action']): ServerState {
  if (action) return action.action === 'restart' ? 'restarting' : action.action === 'stop' ? 'stopping' : 'starting';
  if (!docker) return game ? 'online' : 'not-answering';
  if (!container) return 'unknown';
  if (!container.running) return container.status === 'restarting' ? 'restarting' : 'stopped';
  if (game) return 'online';
  return hostOnline ? 'not-answering' : 'starting';
}

export async function createSampler(options: SamplerOptions): Promise<Backend> {
  const { dir, dataDir, docker, query, control, now } = options;
  const history = new History();
  const rollupFile = join(dataDir, 'rollups.jsonl');
  const eventFile = join(dataDir, 'events.jsonl');

  await mkdir(dataDir, { recursive: true });
  const keepFrom = now() - ROLLUP_KEEP_MS;
  history.mergeRollups((await readLines<Sample>(rollupFile)).filter((r) => r.t >= keepFrom));
  let events = (await readLines<ServerEvent>(eventFile)).filter((e) => e.t >= keepFrom).slice(-EVENTS_KEPT);
  await rewrite(rollupFile, history.rollups);
  await rewrite(eventFile, events);

  let writes = Promise.resolve();
  const append = (file: string, row: unknown) => {
    writes = writes.then(() => appendFile(file, `${JSON.stringify(row)}\n`)).catch(() => {});
  };
  history.onRollup = (rollup) => append(rollupFile, rollup);
  const addEvent = (event: ServerEvent) => {
    if (events.length && event.t < events.at(-1)!.t) return;
    events.push(event);
    if (events.length > EVENTS_KEPT * 2) events = events.slice(-EVENTS_KEPT);
    append(eventFile, event);
  };

  let layout: Layout = await findLayout(dir, options.paths);
  const readSave = createSaveReader(dataDir);
  let slow: Pick<Snapshot, 'backups' | 'settings' | 'world'> & { at: number } = { backups: null, settings: null, world: null, at: 0 };

  // The log, from its file or from Docker.
  let file: { ino: number; offset: number; parser: ServerLog } | null = null;
  let stream: { startedAt: number; parser: ServerLog; abort: AbortController } | null = null;

  async function fromFile(path: string, fallbackAnchor: number | null): Promise<ServerLog | null> {
    let s;
    try {
      s = await stat(path);
    } catch {
      return file?.parser ?? null;
    }
    if (!file || file.ino !== s.ino || s.size < file.offset) {
      const anchor = s.birthtimeMs > 0 ? s.birthtimeMs : (fallbackAnchor ?? s.mtimeMs);
      file = { ino: s.ino, offset: 0, parser: new ServerLog(anchor) };
    }
    if (s.size > file.offset) {
      const length = Math.min(LOG_CHUNK, s.size - file.offset);
      const handle = await open(path, 'r');
      try {
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, file.offset);
        file.offset += bytesRead;
        file.parser.feed(buffer.subarray(0, bytesRead).toString('utf8'));
      } finally {
        await handle.close();
      }
    }
    return file.parser;
  }

  function fromDocker(startedAt: number): ServerLog {
    if (stream?.startedAt !== startedAt) {
      stream?.abort.abort();
      const parser = new ServerLog(startedAt);
      const abort = new AbortController();
      stream = { startedAt, parser, abort };
      void docker!.api.follow(docker!.container, startedAt / 1000, (text) => parser.feed(text), abort.signal);
    }
    return stream.parser;
  }

  let counters: Counters | null = null;
  let snapshot: Snapshot | null = null;
  let wasRunning: boolean | null = null;

  async function tick(): Promise<void> {
    const at = now();
    let container: Snapshot['container'] = null;
    const notes: string[] = [];
    if (docker) {
      try {
        container = await readContainer(docker.api, docker.container);
        if (!container) notes.push(`Docker has no container named ${docker.container}.`);
      } catch (error) {
        notes.push(`Docker: ${errorText(error)}`);
      }
    }
    const running = docker ? (container?.running ?? false) : true;
    if (wasRunning === true && container && !container.running) addEvent({ t: at, kind: 'down', text: container.status === 'exited' ? 'Stopped' : container.status });
    if (container) wasRunning = container.running;

    let mem: number | null = null;
    let rates: ReturnType<typeof ratesOf> = { cpu: null, rx: null, tx: null };
    if (docker && container?.running) {
      try {
        const stats = await readStats(docker.api, docker.container);
        rates = ratesOf(counters, stats.counters);
        counters = stats.counters;
        mem = stats.mem;
      } catch (error) {
        notes.push(`Docker stats: ${errorText(error)}`);
      }
    } else counters = null;

    if (at - slow.at >= SLOW_EVERY_MS) {
      layout = await findLayout(dir, options.paths);
      const [backups, settings, world] = await Promise.all([readBackups(layout.backups), readSettings(layout.config), readSave(layout.save, layout.backups).catch(() => slow.world)]);
      slow = { backups, settings, world, at };
    }
    if (!layout.save) notes.push('No world save found in the server’s folder.');

    const game = running ? await query() : null;
    let parser: ServerLog | null = null;
    if (layout.log) parser = await fromFile(layout.log, container?.startedAt ?? null);
    else if (docker && container?.running && container.startedAt) parser = fromDocker(container.startedAt);
    if (parser) {
      const last = events.at(-1)?.t ?? 0;
      for (const event of parser.drain()) if (event.t > last) addEvent(event);
    }

    // A log older than the container's start is the last run's: nobody is on.
    const current = parser && running && (!container?.startedAt || parser.lastAt >= container.startedAt - MINUTE) ? parser : null;
    const players = current?.online(at) ?? [];
    const ticks = current?.tick && at - current.tick.at < 3 * MINUTE ? current.tick : null;
    const action = control?.inFlight() ?? null;

    snapshot = {
      at,
      state: stateOf(docker !== null, container, game, current?.hostOnline ?? false, action),
      ...(notes.length ? { note: notes.join(' ') } : {}),
      container,
      game,
      players,
      world: slow.world,
      backups: slow.backups,
      settings: slow.settings,
      action,
    };
    history.add({
      t: at,
      up: game ? 1 : 0,
      players: game ? game.players : running ? null : 0,
      cpu: rates.cpu,
      mem,
      rx: rates.rx,
      tx: rates.tx,
      tickAvg: ticks?.avg ?? null,
      tickMax: ticks?.max ?? null,
      entities: ticks?.entities ?? null,
      ping: Object.fromEntries(players.flatMap((p) => (p.ping === null ? [] : [[p.name, p.ping]]))),
      on: players.map((p) => p.name),
    });
    await options.afterTick?.();
  }

  let busy: Promise<void> | null = null;
  const run = () => {
    if (busy) return;
    busy = tick()
      .catch(() => {})
      .finally(() => {
        busy = null;
      });
  };
  run();
  const timer = setInterval(run, SAMPLE_MS);

  return {
    history,
    controllable: control !== null,
    events: () => events,
    snapshot: () => snapshot,
    answer: (range, source) => answerOf({ history, snapshot, events, range, now: now(), join: options.join, source: { mode: 'host', lastAt: snapshot?.at ?? null, ...source } }),
    async act(action, from) {
      if (!control) throw new Error('Restart, stop and start are off on this server');
      const message = await control.run(action, snapshot?.container?.running ?? null);
      addEvent({ t: now(), kind: 'action', text: `${action[0]!.toUpperCase()}${action.slice(1)}, from ${from}` });
      setTimeout(run, 1_000);
      return message;
    },
    async close() {
      clearInterval(timer);
      stream?.abort.abort();
      await busy;
      await writes;
    },
  };
}
