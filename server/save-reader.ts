// The world save as the sampler sees it (enshrouded-save reads it): read
// again only when the file changes (the game writes it every 30 s or so while
// people play), and each backup zip read once, for the figures over time. A
// save that won't read leaves the last good reading in place.
//
// Blocks built count from each Flame Altar area's first sighting, since an
// area also holds the ruins the world generated there. The first sightings
// are kept in `dataDir`/blocks-baseline.json, so the count keeps its start
// after a restart and after the backups it came from are gone. Backups are
// read oldest first, so on a first run each area's baseline is the oldest
// backup that holds it.

import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { blocksBuilt, extractFromZip, readWorld, type Baseline } from 'enshrouded-save';
import type { WorldSave } from './types.ts';

type Point = WorldSave['history'][number];

const TOP_PLACED = 10;
const TOP_BLOCKS = 8;

export function createSaveReader(dataDir: string) {
  const baselineFile = join(dataDir, 'blocks-baseline.json');
  let baseline: Baseline | null = null;
  let current: { key: string; world: WorldSave } | null = null;
  const points = new Map<string, Point | null>();

  /** A save's figures, its blocks counted against (and added to) the baseline. */
  function read(save: Buffer, t: number): WorldSave {
    const w = readWorld(save, { blocks: true });
    const built = blocksBuilt(
      w.altars.map((a) => ({ id: a.id, blocks: a.blocks ?? {} })),
      baseline!,
      t,
    );
    return {
      savedAt: t,
      name: w.name,
      ageMs: w.ageMs,
      altars: w.altars.map(({ id, size, x, z }) => ({ id, size, x, z })),
      villagers: w.villagers,
      placed: { total: w.placed.total, kinds: w.placed.items.length, top: w.placed.items.slice(0, TOP_PLACED).map(({ name, count }) => ({ name, count })) },
      blocks: {
        built: built.net,
        since: built.since,
        top: built.byBlock.filter((b) => b.count > 0).slice(0, TOP_BLOCKS),
      },
      history: [],
    };
  }

  async function history(folder: string | null): Promise<Point[]> {
    if (!folder) return [];
    let files: { key: string; path: string; t: number }[];
    try {
      const listed = (await readdir(folder)).filter((n) => n.endsWith('.zip'));
      const stats = await Promise.all(listed.map((n) => stat(join(folder, n)).then((s) => ({ n, t: s.mtimeMs }), () => null)));
      files = stats.filter((s) => s !== null).map(({ n, t }) => ({ key: `${n}:${t}`, path: join(folder, n), t }));
    } catch {
      return [];
    }
    for (const { key, path, t } of files.toSorted((a, b) => a.t - b.t)) {
      if (points.has(key)) continue;
      try {
        const save = extractFromZip(await readFile(path), 'world0.ksd');
        const world = save && read(save, t);
        points.set(key, world && { t, altars: world.altars.length, villagers: world.villagers.length, placed: world.placed.total, built: world.blocks?.built ?? null });
      } catch {
        points.set(key, null);
      }
    }
    const seen = new Set(files.map((f) => f.key));
    for (const key of points.keys()) if (!seen.has(key)) points.delete(key);
    return [...points.values()].filter((p) => p !== null).toSorted((a, b) => a.t - b.t);
  }

  async function keepBaseline(before: number) {
    if (Object.keys(baseline!).length === before) return;
    const temp = `${baselineFile}.tmp`;
    await writeFile(temp, JSON.stringify(baseline));
    await rename(temp, baselineFile);
  }

  /** The world in `save` (a path), with `backups` (a folder of zips) as its history; null until one reads. */
  return async function readSave(save: string | null, backups: string | null): Promise<WorldSave | null> {
    baseline ??= await readFile(baselineFile, 'utf8').then(
      (text) => JSON.parse(text) as Baseline,
      () => ({}),
    );
    const before = Object.keys(baseline).length;
    const past = await history(backups).catch(() => current?.world.history ?? []);
    if (save) {
      try {
        const { mtimeMs } = await stat(save);
        const key = `${basename(save)}:${mtimeMs}`;
        if (current?.key !== key) current = { key, world: read(await readFile(save), mtimeMs) };
      } catch {
        // Keep the last good reading.
      }
    }
    await keepBaseline(before).catch(() => {});
    if (!current) return null;
    current.world.history = past;
    return current.world;
  };
}
