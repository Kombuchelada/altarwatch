// The charts' history (server/history.ts), which host and mirror both chart
// from: a gap stays a gap (nulls, never zeros); a bucket keeps its peak player
// count and longest tick while averaging the rest; a minute's rollup is written
// once the next minute starts; a short range falls back on the rollups for
// the time before a restart; and the week's playtime counts each player's
// minutes.

import { expect, test } from 'vitest';
import { History, MINUTE, SAMPLE_MS } from '../server/history.ts';
import type { Sample } from '../server/types.ts';

const T0 = Date.UTC(2026, 11, 8, 20, 0, 0);

const sample = (t: number, over: Partial<Sample> = {}): Sample => ({
  t,
  up: 1,
  players: 0,
  cpu: 0.5,
  mem: 1000,
  rx: 10,
  tx: 20,
  tickAvg: null,
  tickMax: null,
  entities: null,
  ping: {},
  on: [],
  ...over,
});

test('a bucket keeps the most players at once and the longest tick, averages the rest, and a missing bucket is null', () => {
  const history = new History();
  history.add(sample(T0 - 45_000));
  // Nothing in the next bucket: Altarwatch was down.
  // Then one 15 s bucket of the 1-hour chart: three samples.
  history.add(sample(T0 - 15_000, { players: 3, cpu: 1, tickMax: 30, ping: { Ash: 40 }, on: ['Ash'] }));
  history.add(sample(T0 - 10_000, { players: 1, cpu: 2, tickMax: 10, ping: { Ash: 60 }, on: ['Ash'] }));
  history.add(sample(T0 - 5_000, { players: 2, cpu: 3, tickMax: null, up: 0 }));
  const { step, points } = history.series('1h', T0);
  expect(step).toBe(3 * SAMPLE_MS);
  expect(points.at(-2)).toMatchObject({ t: T0 - 15_000, players: 3, cpu: 2, tickMax: 30, up: 2 / 3, ping: { Ash: 50 } });
  expect(points.at(-3)).toMatchObject({ t: T0 - 30_000, cpu: null, up: null, players: null });
  expect(points.at(-4)).toMatchObject({ t: T0 - 45_000, cpu: 0.5, up: 1 });
});

test('after a restart, a short range reads the rollups for the time before its first sample', () => {
  const before = new History();
  for (let t = T0 - 10 * MINUTE; t < T0 - 5 * MINUTE; t += SAMPLE_MS) before.add(sample(t, { players: 4, on: ['Ash'] }));
  before.add(sample(T0 - 5 * MINUTE)); // starts the minute that closes the last one
  // Altarwatch restarts: only the rollups were kept (sampler.ts's file).
  const after = new History();
  after.mergeRollups(before.rollups);
  after.add(sample(T0, { players: 1 }));

  const { points } = after.series('1h', T0);
  expect(points.find((p) => p.t === T0 - 8 * MINUTE)).toMatchObject({ players: 4, up: 1 });
  expect(points.find((p) => p.t === T0 - 2 * MINUTE)).toMatchObject({ players: null, up: null });
  expect(points.at(-1)).toMatchObject({ players: 1 });
  // Five minutes on, counted once each.
  expect(after.playtime()).toEqual([{ name: 'Ash', minutes: 5 }]);
});
