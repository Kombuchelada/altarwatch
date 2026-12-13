// The charts' history: every sample for the last RAW_KEEP_MS, and a rollup
// per minute for the last ROLLUP_KEEP_MS. The host keeps one (the rollups also
// on disk, sampler.ts) and a mirror keeps a copy of what the host sends it
// (relay.ts, mirror.ts). Pure: no I/O.
//
// A minute's rollup is written once the first sample of a later minute
// arrives. A chart reads the samples for ranges up to RAW_KEEP_MS, with the
// rollups filling in before the oldest sample (after a restart), and the
// rollups alone for longer ranges, each range in about POINTS buckets.

import type { Point, Range, Sample } from './types.ts';

export const SAMPLE_MS = 5_000;
export const MINUTE = 60_000;
export const RAW_KEEP_MS = 6 * 60 * MINUTE;
export const ROLLUP_KEEP_MS = 7 * 24 * 60 * MINUTE;

export const RANGE_MS: Record<Range, number> = {
  '1h': 60 * MINUTE,
  '6h': 6 * 60 * MINUTE,
  '24h': 24 * 60 * MINUTE,
  '7d': 7 * 24 * 60 * MINUTE,
};

/** Each range's bucket: about 180 to 240 points a chart. */
export const STEP_MS: Record<Range, number> = {
  '1h': 15_000,
  '6h': 90_000,
  '24h': 6 * MINUTE,
  '7d': 42 * MINUTE,
};

const AVERAGED = ['cpu', 'mem', 'rx', 'tx', 'tickAvg', 'entities'] as const;

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** Several samples as one: the peaks for players and the longest tick, the mean of the rest; null where none had a value. */
export function combine(t: number, samples: Sample[]): Sample {
  const out: Sample = {
    t,
    up: mean(samples.map((s) => s.up)) ?? 0,
    players: null,
    cpu: null,
    mem: null,
    rx: null,
    tx: null,
    tickAvg: null,
    tickMax: null,
    entities: null,
    ping: {},
    on: [],
  };
  for (const key of AVERAGED) out[key] = mean(samples.flatMap((s) => (s[key] === null ? [] : [s[key]])));
  const players = samples.flatMap((s) => (s.players === null ? [] : [s.players]));
  out.players = players.length ? Math.max(...players) : null;
  const ticks = samples.flatMap((s) => (s.tickMax === null ? [] : [s.tickMax]));
  out.tickMax = ticks.length ? Math.max(...ticks) : null;
  const pings = new Map<string, number[]>();
  for (const s of samples) for (const [name, ms] of Object.entries(s.ping)) pings.set(name, [...(pings.get(name) ?? []), ms]);
  for (const [name, list] of pings) out.ping[name] = Math.round(mean(list)!);
  out.on = [...new Set(samples.flatMap((s) => s.on))].toSorted();
  return out;
}

const gap = (t: number): Point => ({
  t,
  up: null,
  players: null,
  cpu: null,
  mem: null,
  rx: null,
  tx: null,
  tickAvg: null,
  tickMax: null,
  entities: null,
  ping: {},
});

const toPoint = ({ on: _on, ...rest }: Sample): Point => rest;

export class History {
  raw: Sample[] = [];
  rollups: Sample[] = [];
  /** The open minute's samples, rolled up once a later minute starts. */
  private open: Sample[] = [];

  /** Add a sample, newest last; an older one than the newest is dropped. */
  add(sample: Sample): void {
    const last = this.raw.at(-1);
    if (last && sample.t <= last.t) return;
    const minute = Math.floor(sample.t / MINUTE) * MINUTE;
    const openMinute = this.open[0] ? Math.floor(this.open[0].t / MINUTE) * MINUTE : null;
    if (openMinute !== null && openMinute !== minute) {
      this.putRollup(combine(openMinute, this.open));
      this.open = [];
    }
    this.open.push(sample);
    this.raw.push(sample);
    this.prune(sample.t);
  }

  /** The rollups closed since `t` (exclusive), oldest first. */
  rollupsSince(t: number): Sample[] {
    return this.rollups.filter((r) => r.t > t);
  }

  /** The samples since `t` (exclusive), oldest first. */
  rawSince(t: number): Sample[] {
    return this.raw.filter((s) => s.t > t);
  }

  /** Merge rollups from elsewhere (a file, the host's backfill): one per minute, a later copy replacing an earlier. */
  mergeRollups(list: Sample[]): void {
    if (!list.length) return;
    const byMinute = new Map(this.rollups.map((r) => [r.t, r]));
    for (const r of list) byMinute.set(r.t, r);
    this.rollups = [...byMinute.values()].toSorted((a, b) => a.t - b.t);
    const newest = Math.max(this.rollups.at(-1)!.t, this.raw.at(-1)?.t ?? 0);
    this.prune(newest);
  }

  /** Called with each closed rollup (the sampler appends it to its file). */
  onRollup: ((rollup: Sample) => void) | null = null;

  private putRollup(rollup: Sample): void {
    const last = this.rollups.at(-1);
    if (last && last.t >= rollup.t) this.mergeRollups([rollup]);
    else this.rollups.push(rollup);
    this.onRollup?.(rollup);
  }

  private prune(now: number): void {
    const rawFrom = now - RAW_KEEP_MS;
    if (this.raw[0] && this.raw[0].t < rawFrom) this.raw = this.raw.filter((s) => s.t >= rawFrom);
    const rollupFrom = now - ROLLUP_KEEP_MS;
    if (this.rollups[0] && this.rollups[0].t < rollupFrom) this.rollups = this.rollups.filter((r) => r.t >= rollupFrom);
  }

  /** The newest sample, if any. */
  latest(): Sample | undefined {
    return this.raw.at(-1);
  }

  /** A range's points ending at `now`, oldest first, one per bucket of STEP_MS[range]. */
  series(range: Range, now: number): { step: number; points: Point[] } {
    const step = STEP_MS[range];
    const end = Math.floor(now / step) * step;
    const start = end - Math.round(RANGE_MS[range] / step) * step + step;
    const firstRaw = this.raw[0]?.t ?? Infinity;
    const useRaw = RANGE_MS[range] <= RAW_KEEP_MS;
    const source = useRaw
      ? [...this.rollups.filter((r) => r.t + MINUTE <= firstRaw), ...this.raw]
      : [...this.rollups, ...(this.open.length ? [combine(Math.floor(this.open[0]!.t / MINUTE) * MINUTE, this.open)] : [])];

    const points: Point[] = [];
    let i = 0;
    while (i < source.length && source[i]!.t < start) i++;
    for (let b = start; b <= end; b += step) {
      const bucket: Sample[] = [];
      while (i < source.length && source[i]!.t < b + step) bucket.push(source[i++]!);
      points.push(bucket.length === 0 ? gap(b) : bucket.length === 1 ? { ...toPoint(bucket[0]!), t: b } : toPoint(combine(b, bucket)));
    }
    return { step, points };
  }

  /** Minutes each player was on, over the rollups kept (7 days), most first. */
  playtime(): { name: string; minutes: number }[] {
    const minutes = new Map<string, number>();
    for (const r of this.rollups) for (const name of r.on) minutes.set(name, (minutes.get(name) ?? 0) + 1);
    return [...minutes].map(([name, m]) => ({ name, minutes: m })).toSorted((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
  }
}
