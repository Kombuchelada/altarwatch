// Where the server keeps its files, under the folder Altarwatch is given
// (mounted read-only). Images lay it out differently:
//
//   mornedhels/enshrouded-server   <dir>/server/enshrouded_server.json, savegame/,
//                                  logs/, and its zipped backups in backups/
//   jsknnr/enshrouded-server       only savegame/ is a volume: <dir> is it,
//                                  world0.ksd at its top; the log goes to stdout
//   a plain SteamCMD install       <dir>/enshrouded_server.json, savegame/, logs/
//
// So: find enshrouded_server.json and follow its saveDirectory and
// logDirectory; else look for the save where the images put it. Every path
// can also be set outright. Looked up again on every slow read, since a
// fresh server writes its files only once it has started.

import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export type Layout = {
  /** enshrouded_server.json, if found. */
  config: string | null;
  /** The world save, if found. */
  save: string | null;
  /** The log file, if it is a file (some images send the log to stdout). */
  log: string | null;
  /** A folder of zipped backups, if found. */
  backups: string | null;
};

export type LayoutOverrides = { config?: string; save?: string; log?: string; backups?: string };

const isFile = (path: string) => stat(path).then((s) => s.isFile(), () => false);
const isDir = (path: string) => stat(path).then((s) => s.isDirectory(), () => false);

async function first(paths: string[], test: (path: string) => Promise<boolean>): Promise<string | null> {
  for (const path of paths) if (await test(path)) return path;
  return null;
}

/** The newest .ksd in a folder, for a world not named world0. */
async function newestSave(dir: string): Promise<string | null> {
  try {
    const names = (await readdir(dir)).filter((n) => n.endsWith('.ksd'));
    const dated = await Promise.all(names.map(async (n) => ({ path: join(dir, n), t: (await stat(join(dir, n))).mtimeMs })));
    return dated.toSorted((a, b) => b.t - a.t)[0]?.path ?? null;
  } catch {
    return null;
  }
}

export async function findLayout(dir: string, set: LayoutOverrides = {}): Promise<Layout> {
  const config = set.config ?? (await first([join(dir, 'enshrouded_server.json'), join(dir, 'server/enshrouded_server.json')], isFile));
  let saveDirs = [join(dir, 'savegame'), join(dir, 'server/savegame'), dir];
  let logFiles = [join(dir, 'logs/enshrouded_server.log'), join(dir, 'server/logs/enshrouded_server.log')];
  if (config) {
    const base = dirname(config);
    try {
      const json = JSON.parse(await readFile(config, 'utf8')) as { saveDirectory?: string; logDirectory?: string };
      saveDirs = [resolve(base, json.saveDirectory ?? 'savegame'), ...saveDirs];
      logFiles = [join(resolve(base, json.logDirectory ?? 'logs'), 'enshrouded_server.log'), ...logFiles];
    } catch {
      // An unreadable config: fall back to the usual places.
    }
  }
  let save = set.save ?? null;
  if (!save) {
    save = await first(
      saveDirs.map((d) => join(d, 'world0.ksd')),
      isFile,
    );
    for (const d of saveDirs) save ??= await newestSave(d);
  }
  return {
    config,
    save,
    log: set.log ?? (await first(logFiles, isFile)),
    backups: set.backups ?? (await first([join(dir, 'backups'), join(dir, 'server/backups')], isDir)),
  };
}
