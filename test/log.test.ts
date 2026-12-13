// The log reader (server/log.ts) over lines recorded from a real server
// (test/fixtures/server.log): who is on and whether they're an admin, each
// player's link by the machine they logged in on, the minute's tick stats, the
// joins and leaves, and the clock that starts over after 24 hours. Every
// figure below is read off the recorded lines.

import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ServerLog } from '../server/log.ts';

const LOG = readFileSync(new URL('./fixtures/server.log', import.meta.url), 'utf8');
const ANCHOR = Date.UTC(2026, 11, 8, 2, 7, 55);
const at = (h: number, m: number, s: number, ms: number) => ANCHOR + ((h * 60 + m) * 60 + s) * 1000 + ms;

test('the recorded log reads as who is on, their links, the tick, and the joins and leaves', () => {
  const log = new ServerLog(ANCHOR);
  // Fed in two pieces cut mid-line, as a read of a growing file is.
  const cut = LOG.indexOf('Fern Runner') + 3;
  log.feed(LOG.slice(0, cut));
  log.feed(LOG.slice(cut));

  expect(log.hostOnline).toBe(true);
  // Machine 2 is Fern Runner's (its login line); Ash Warden (machine 1) left.
  // Stone Keeper logged in at 23:59:40 with CanKickBan, and their link was read
  // 30 s later, at 00:00:10 the next day.
  const now = at(24, 0, 10, 622) + 1000;
  expect(log.online(now)).toEqual([
    { name: 'Fern Runner', role: 'Player', since: at(0, 2, 2, 47), ping: null, link: null },
    { name: 'Stone Keeper', role: 'Admin', since: at(23, 59, 40, 102), ping: 31, link: 'Congested' },
  ]);
  // 3,601 updates in 60,017 ms; busy 11,908 of them.
  expect(log.tick).toEqual({ rate: 3601 / 60.017, load: 11908 / 60017, max: 22, avg: 3.3, entities: 31920, at: at(2, 24, 1, 39) });
  expect(log.drain()).toEqual([
    { t: at(0, 0, 1, 238), kind: 'online' },
    { t: at(0, 1, 28, 924), kind: 'join', text: 'Ash Warden' },
    { t: at(0, 2, 2, 47), kind: 'join', text: 'Fern Runner' },
    { t: at(2, 23, 42, 499), kind: 'leave', text: 'Ash Warden' },
    { t: at(23, 59, 40, 102), kind: 'join', text: 'Stone Keeper' },
  ]);
  expect(log.drain()).toEqual([]);
});

test('a link read within the last 75 s gives a ping; an older one gives none', () => {
  const log = new ServerLog(ANCHOR);
  log.feed(LOG.slice(0, LOG.indexOf('[I 02:23:42')));
  const fern = (now: number) => log.online(now).find((p) => p.name === 'Fern Runner')!;
  // Fern Runner's last link reading: 00:02:30,638, ping 51.
  expect(fern(at(0, 2, 30, 638) + 75_000).ping).toBe(51);
  expect(fern(at(0, 2, 30, 638) + 75_001).ping).toBeNull();
});
