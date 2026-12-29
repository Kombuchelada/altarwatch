// GET /metrics (server/metrics.ts) over a real socket, the server being demo
// mode's made-up one: the names, labels and units people's dashboards and
// alerts are written against, and every metric the dashboard we ship asks
// for. And a mirror whose host has gone quiet stops giving readings, so an
// old one is never taken for the server now.

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createAuth } from '../server/auth.ts';
import { demoBackend } from '../server/demo.ts';
import { createApp, type Side } from '../server/http.ts';
import { metricsOf } from '../server/metrics.ts';
import { createMirror, STALE_MS } from '../server/mirror.ts';

async function scrape(side: Side): Promise<string[]> {
  const server = createServer(createApp({ side, auth: createAuth({ password: null }), publicDir: '/nonexistent' }));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/metrics`);
    expect(response.headers.get('content-type')).toBe('text/plain; version=0.0.4; charset=utf-8');
    return (await response.text()).split('\n');
  } finally {
    server.close();
  }
}

test('a host gives its newest reading in Prometheus’s format and units, and all the shipped dashboard asks for', async () => {
  const lines = await scrape({ mode: 'host', backend: Promise.resolve(demoBackend()), relay: null });
  for (const line of [
    '# TYPE enshrouded_up gauge',
    'enshrouded_up 1',
    'enshrouded_players 2',
    'enshrouded_players_max 16',
    'enshrouded_player_online{player="Wren Ashdown"} 1',
    'enshrouded_player_ping_seconds{player="Wren Ashdown"} 0.052',
    'enshrouded_memory_limit_bytes 12884901888',
    'enshrouded_world_age_seconds 3254400',
    'enshrouded_altar_size_meters{altar="a1",x="3714",z="1295"} 160',
    'enshrouded_objects_placed 1736',
    'enshrouded_blocks_built 54303',
    'enshrouded_blocks_built_top{block="Half-Timbered Block"} 14092',
  ]) expect(lines).toContain(line);

  const given = new Set(lines.filter((l) => l && !l.startsWith('#')).map((l) => l.match(/^\w+/)![0]));
  const asked = new Set(readFileSync(join(import.meta.dirname, '../grafana/enshrouded.json'), 'utf8').match(/\b(?:enshrouded|altarwatch)_\w+/g));
  expect(asked.size).toBeGreaterThan(15);
  expect([...asked].filter((name) => !given.has(name))).toEqual([]);
});

test('a mirror gives its host’s readings while they come, then only when the last one was', async () => {
  let at = Date.now();
  const host = demoBackend(() => at);
  const mirror = createMirror(() => at);
  mirror.ingest({ snapshot: host.snapshot()!, samples: [host.history.latest()!], rollups: [], events: [], acks: [], controls: false, join: null });
  const side: Side = { mode: 'mirror', mirror, token: 't' };
  expect(await scrape(side)).toContain('enshrouded_players 2');

  const last = at / 1000;
  at += STALE_MS + 1;
  expect((await scrape(side)).filter((l) => l && !l.startsWith('#'))).toEqual([`altarwatch_last_reading_timestamp_seconds ${last}`]);
});

test('a name with quotes, backslashes or a line break stays one label', () => {
  const snapshot = { ...demoBackend().snapshot()!, players: [{ name: 'a"b\\c\nd', role: 'Player' as const, since: 0, ping: null, link: null }] };
  expect(metricsOf({ sample: null, snapshot, lastAt: null }).split('\n')).toContain('enshrouded_player_online{player="a\\"b\\\\c\\nd"} 1');
});
