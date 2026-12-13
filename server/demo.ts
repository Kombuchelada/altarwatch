// ALTARWATCH_DEMO=1: a made-up server, for trying the page and for its tests.
// A week of rollups and six hours of samples from a seeded generator, so every
// run draws the same charts, ending when it starts; two players on now. A
// restart, stop or start reads as under way for a minute, then the server is
// back. Touches no socket, file or network.

import { Refusal, VERB } from './control.ts';
import { answerOf } from './answer.ts';
import { History, MINUTE, SAMPLE_MS } from './history.ts';
import type { Backend } from './sampler.ts';
import type { Action, Sample, ServerEvent, Snapshot, WorldSave } from './types.ts';

const GB = 1024 ** 3;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['Wren Ashdown', 'Toll the Hollow', 'Marigold'];

/** Who is on at `t`: evenings, Wren most, and two of them now. */
function onAt(t: number, end: number): string[] {
  if (end - t < 50 * MINUTE) return NAMES.slice(0, 2);
  const hour = new Date(t).getUTCHours();
  const day = Math.floor(t / DAY);
  const on: string[] = [];
  if (hour >= 0 && hour < 4 && day % 2 === 0) on.push(NAMES[0]!);
  if (hour >= 1 && hour < 3) on.push(NAMES[1]!);
  if (hour >= 18 && hour < 20 && day % 3 === 0) on.push(NAMES[2]!);
  return on;
}

function sampleAt(t: number, end: number, next: () => number): Sample {
  const on = onAt(t, end);
  const n = on.length;
  return {
    t,
    up: 1,
    players: n,
    cpu: 0.22 + n * 0.45 + next() * 0.12,
    mem: (1.1 + n * 1.3 + next() * 0.2) * GB,
    rx: (2 + n * 40 + next() * 8) * 1024,
    tx: (3 + n * 90 + next() * 15) * 1024,
    tickAvg: n ? 1.6 + n * 1.1 + next() * 0.4 : null,
    tickMax: n ? 18 + n * 6 + next() * 9 : null,
    entities: n ? Math.round(11_500 + n * 10_000 + next() * 300) : null,
    ping: Object.fromEntries(on.map((name, i) => [name, Math.round(48 + i * 32 + next() * 12)])),
    on,
  };
}

function world(end: number): WorldSave {
  return {
    savedAt: end - 40_000,
    name: 'Long Night',
    ageMs: 37 * DAY + 16 * HOUR,
    altars: [
      { id: 'a1', size: 160, x: 3714, z: 1295 },
      { id: 'a2', size: 160, x: 3738, z: 1431 },
      { id: 'a3', size: 120, x: 8021, z: 1523 },
      { id: 'a4', size: 120, x: 6068, z: 4768 },
      { id: 'a5', size: 40, x: 4332, z: 6597 },
      { id: 'a6', size: 40, x: 5120, z: 3010 },
      { id: 'a7', size: 40, x: 2460, z: 4410 },
      { id: 'a8', size: 40, x: 7010, z: 6120 },
      { id: 'a9', size: 40, x: 6610, z: 2240 },
    ],
    villagers: ['Alchemist', 'Bard', 'Cade Hawthorn, carpenter', 'Farmer', 'Hunter', 'Oswald Anders, blacksmith'],
    placed: {
      total: 1736,
      kinds: 379,
      top: [
        { name: 'Wide Carved Wooden Window Frame', count: 210 },
        { name: 'Stone Floor Drain', count: 59 },
        { name: 'Large Iron Window Frame', count: 53 },
        { name: 'Fine Stone Fence', count: 42 },
        { name: 'Wall Lantern', count: 34 },
        { name: 'Ancient Column', count: 28 },
      ],
    },
    blocks: {
      built: 54_303,
      since: end - 7 * DAY,
      top: [
        { name: 'Rough Stone Block', count: 15_272 },
        { name: 'Half-Timbered Block', count: 14_092 },
        { name: 'Citywall Block', count: 10_401 },
        { name: 'Roughly Cut Stone Block', count: 2_996 },
        { name: 'Granite Shingle Roof Block', count: 2_204 },
      ],
    },
    history: Array.from({ length: 28 }, (_, i) => ({
      t: end - (27 - i) * 6 * HOUR,
      altars: i < 20 ? 8 : 9,
      villagers: 4 + Math.floor(i / 10),
      placed: 900 + i * 31,
      built: Math.round(54_303 * (i / 27) ** 1.6),
    })),
  };
}

export function demoBackend(now: () => number = Date.now): Backend {
  const end = Math.floor(now() / SAMPLE_MS) * SAMPLE_MS;
  const next = random(1203620);
  const history = new History();
  const rawFrom = end - 6 * HOUR;
  const rollups: Sample[] = [];
  for (let t = Math.floor((end - 7 * DAY) / MINUTE) * MINUTE; t < rawFrom; t += MINUTE) {
    // An outage two days back: a gap with the server down.
    const down = t > end - 2 * DAY && t < end - 2 * DAY + 25 * MINUTE;
    rollups.push(down ? { ...sampleAt(t, end, next), up: 0, players: 0, cpu: null, mem: null, rx: null, tx: null, tickAvg: null, tickMax: null, entities: null, ping: {}, on: [] } : sampleAt(t, end, next));
  }
  history.mergeRollups(rollups);
  for (let t = rawFrom; t <= end; t += SAMPLE_MS) history.add(sampleAt(t, end, next));

  const events: ServerEvent[] = [
    { t: end - 2 * DAY, kind: 'down', text: 'Stopped' },
    { t: end - 2 * DAY + 25 * MINUTE, kind: 'action', text: 'Start, from the page' },
    { t: end - 2 * DAY + 27 * MINUTE, kind: 'online' },
    { t: end - 48 * MINUTE, kind: 'join', text: NAMES[0] },
    { t: end - 47 * MINUTE, kind: 'join', text: NAMES[1] },
  ];
  let action: Snapshot['action'] = null;
  const snapshot = (): Snapshot => {
    if (action && now() - action.since > MINUTE) action = null;
    return {
      at: end,
      state: action ? (action.action === 'stop' ? 'stopping' : action.action === 'start' ? 'starting' : 'restarting') : 'online',
      container: { running: true, status: 'running', startedAt: end - 2 * DAY + 25 * MINUTE, restarts: 0, image: 'mornedhels/enshrouded-server:latest', memLimit: 12 * GB },
      game: { name: 'Long Night', version: '0.9.1.0', players: 2, maxPlayers: 16 },
      players: [
        { name: NAMES[0]!, role: 'Admin', since: end - 48 * MINUTE, ping: 52, link: 'OperatingNormally' },
        { name: NAMES[1]!, role: 'Player', since: end - 47 * MINUTE, ping: 84, link: 'Congested' },
      ],
      world: world(end),
      backups: { count: 28, newestAt: end - 3 * HOUR },
      settings: { slots: 16, preset: 'Default', voice: 'Proximity', textChat: true },
      action,
    };
  };

  return {
    history,
    controllable: true,
    events: () => events,
    snapshot,
    answer: (range, source) => answerOf({ history, snapshot: snapshot(), events, range, now: now(), join: '203.0.113.7:15637', source: { mode: 'host', lastAt: end, ...source } }),
    async act(wanted: Action) {
      if (action && now() - action.since <= MINUTE) throw new Refusal('A restart, stop or start is already under way', 409);
      action = { action: wanted, since: now() };
      return `${VERB[wanted]} the server…`;
    },
    async close() {},
  };
}
