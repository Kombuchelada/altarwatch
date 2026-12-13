// The game's log, read as it grows: who is on, their connection, the game's
// tick, and the joins and leaves. Pure: the sampler feeds it new text (from
// the log file, or from Docker when the image sends its log to stdout); a test
// feeds it a recorded log.
//
// A line is `[I 01:02:03,456] text`, the time being how long the server has
// run (it starts at 00:00:00), so `anchor` (when the server started) turns
// it into a date. Past 24 hours the clock starts over, so a time that goes
// back by more than an hour is the next day. The lines read:
//
//   [Session] 'HostOnline' (up)!                          the server is up
//   [server] Machine '2': Player '1(1)' logged in         the next login is machine 2
//   [server] Player 'Rattus latrinum' logged in with Permissions:
//   \t - CanKickBan                                        one line a permission
//   [server] Remove Player 'Rattus latrinum'               they left
//   m#2(258): up 225 (255), down 45 (52), …, lost 134, ping 51 ms, OperatingNormally
//                                                          a machine's link, every 30 s
//   [ecss] Stats:  Upd:3,601  (16.7ms)  Time:60,017ms  Total:11,908ms  Max:22ms  Avg:3.3ms  Ent:31,920
//                                                          the last minute's ticks
//
// Machine 0 is the server's own.

import type { Player, ServerEvent } from './types.ts';

const LINE = /^\[\w (\d{2}):(\d{2}):(\d{2}),(\d{3})\] ?(.*)$/;
const MACHINE_LOGIN = /^\[server\] Machine '(\d+)': Player '[^']*' logged in/;
const PLAYER_LOGIN = /^\[server\] Player '(.+)' logged in with Permissions:/;
const PERMISSION = /^\t - (\w+)/;
const PLAYER_REMOVE = /^\[server\] Remove Player '(.+)'$/;
const MACHINE = /^\s*m#(\d+)\(\d+\): .*?lost ([\d,]+), ping (\d+) ms, (\w+)/;
const STATS = /^\[ecss\] Stats:\s+Upd:([\d,]+)\s+\(([\d.]+)ms\)\s+Time:([\d,]+)ms\s+Total:([\d,]+)ms\s+Max:([\d,]+)ms\s+Avg:([\d.]+)ms\s+Ent:([\d,]+)/;

const DAY = 86_400_000;
const int = (text: string) => Number(text.replaceAll(',', ''));

/** A link reading older than this is stale (the game writes one every 30 s). */
const LINK_FRESH_MS = 75_000;

type Link = { ping: number; link: string; at: number };

export type Tick = { avg: number; max: number; load: number; rate: number; entities: number; at: number };

export class ServerLog {
  readonly anchor: number;
  hostOnline = false;
  tick: Tick | null = null;
  /** Events since the last `drain()`. */
  private fresh: ServerEvent[] = [];
  private players = new Map<string, { machine: number | null; since: number; perms: string[] }>();
  private links = new Map<number, Link>();
  private nextMachine: number | null = null;
  private permsOf: string | null = null;
  private lastElapsed = 0;
  private days = 0;
  /** A line cut off at the end of the last read. */
  private carry = '';
  /** When the last line was written. */
  lastAt: number;

  constructor(anchor: number) {
    this.anchor = Math.round(anchor);
    this.lastAt = this.anchor;
  }

  /** Feed the text read since the last call; a partial last line waits for the rest. */
  feed(text: string): void {
    const lines = (this.carry + text).split('\n');
    this.carry = lines.pop() ?? '';
    for (const line of lines) this.line(line.replace(/\r$/, ''));
  }

  private line(raw: string): void {
    const match = LINE.exec(raw);
    if (!match) return;
    const elapsed = ((int(match[1]!) * 60 + int(match[2]!)) * 60 + int(match[3]!)) * 1000 + int(match[4]!);
    if (elapsed + 3_600_000 < this.lastElapsed) this.days++;
    this.lastElapsed = elapsed;
    const t = this.anchor + this.days * DAY + elapsed;
    this.lastAt = t;
    const text = match[5]!;

    const perm = PERMISSION.exec(text);
    if (perm && this.permsOf) {
      this.players.get(this.permsOf)?.perms.push(perm[1]!);
      return;
    }
    this.permsOf = null;

    let m: RegExpExecArray | null;
    if ((m = MACHINE.exec(text))) {
      const machine = int(m[1]!);
      if (machine !== 0) this.links.set(machine, { ping: int(m[3]!), link: m[4]!, at: t });
    } else if ((m = STATS.exec(text))) {
      const time = int(m[3]!);
      this.tick = { rate: time ? int(m[1]!) / (time / 1000) : 0, load: time ? int(m[4]!) / time : 0, max: int(m[5]!), avg: Number(m[6]), entities: int(m[7]!), at: t };
    } else if ((m = MACHINE_LOGIN.exec(text))) {
      this.nextMachine = int(m[1]!);
    } else if ((m = PLAYER_LOGIN.exec(text))) {
      const name = m[1]!;
      this.players.set(name, { machine: this.nextMachine, since: t, perms: [] });
      this.nextMachine = null;
      this.permsOf = name;
      this.fresh.push({ t, kind: 'join', text: name });
    } else if ((m = PLAYER_REMOVE.exec(text))) {
      const name = m[1]!;
      const player = this.players.get(name);
      if (player) {
        if (player.machine !== null) this.links.delete(player.machine);
        this.players.delete(name);
        this.fresh.push({ t, kind: 'leave', text: name });
      }
    } else if (text.startsWith("[Session] 'HostOnline' (up)!")) {
      this.hostOnline = true;
      this.fresh.push({ t, kind: 'online' });
    }
  }

  /** The events since the last drain, oldest first. */
  drain(): ServerEvent[] {
    const out = this.fresh;
    this.fresh = [];
    return out;
  }

  /** Who is on now, by when they joined, each with their link's last reading. */
  online(now: number): Player[] {
    return [...this.players]
      .map(([name, p]) => {
        const link = p.machine === null ? undefined : this.links.get(p.machine);
        const fresh = link && now - link.at <= LINK_FRESH_MS ? link : undefined;
        return {
          name,
          role: p.perms.includes('CanKickBan') ? ('Admin' as const) : ('Player' as const),
          since: p.since,
          ping: fresh?.ping ?? null,
          link: fresh?.link ?? null,
        };
      })
      .toSorted((a, b) => a.since - b.since);
  }
}
