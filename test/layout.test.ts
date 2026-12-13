// Finding the server's files (server/layout.ts) in the folders the common
// images give it, built here as empty files in a temporary folder: the
// mornedhels image's server/ tree with zipped backups; the jsknnr image's bare
// savegame volume (log on stdout); and a SteamCMD install whose config moves
// the save and log elsewhere, which the config's own paths must win.

import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { findLayout } from '../server/layout.ts';

const made: string[] = [];
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'altarwatch-layout-'));
  made.push(root);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return root;
}

test('mornedhels: everything under server/, backups in server/backups', async () => {
  const dir = tree({
    'server/enshrouded_server.json': JSON.stringify({ saveDirectory: './savegame', logDirectory: './logs' }),
    'server/savegame/world0.ksd': '',
    'server/logs/enshrouded_server.log': '',
    'server/backups/2026-12-12_10-00-00-savegame.zip': '',
  });
  expect(await findLayout(dir)).toEqual({
    config: join(dir, 'server/enshrouded_server.json'),
    save: join(dir, 'server/savegame/world0.ksd'),
    log: join(dir, 'server/logs/enshrouded_server.log'),
    backups: join(dir, 'server/backups'),
  });
});

test('jsknnr: the savegame volume alone, a world not named world0, no log file', async () => {
  const dir = tree({ 'old.ksd': '', 'renamed.ksd': '' });
  utimesSync(join(dir, 'old.ksd'), new Date('2026-12-01'), new Date('2026-12-01'));
  expect(await findLayout(dir)).toEqual({ config: null, save: join(dir, 'renamed.ksd'), log: null, backups: null });
});

test('a config that moves the save and log is followed, and a path set outright wins', async () => {
  const dir = tree({
    'enshrouded_server.json': JSON.stringify({ saveDirectory: 'data/worlds', logDirectory: 'data/text' }),
    'savegame/world0.ksd': '', // the usual place, but the config says otherwise
    'data/worlds/world0.ksd': '',
    'data/text/enshrouded_server.log': '',
  });
  const found = await findLayout(dir);
  expect(found.save).toBe(join(dir, 'data/worlds/world0.ksd'));
  expect(found.log).toBe(join(dir, 'data/text/enshrouded_server.log'));
  expect((await findLayout(dir, { save: '/elsewhere/world0.ksd' })).save).toBe('/elsewhere/world0.ksd');
});
