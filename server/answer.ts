// The page's answer from what a backend holds: the host's sampler, or a
// mirror's copy of it. Pure, and shared, so both pages read the same.

import type { History } from './history.ts';
import { RANGES, type Answer, type Range, type ServerEvent, type Snapshot } from './types.ts';

/** How many events an answer carries, newest first. */
export const EVENTS_SHOWN = 40;

export const rangeOf = (value: string | null | undefined): Range | null =>
  value === null || value === undefined ? '1h' : (RANGES as readonly string[]).includes(value) ? (value as Range) : null;

export function answerOf(options: {
  history: History;
  snapshot: Snapshot | null;
  events: ServerEvent[];
  range: Range;
  now: number;
  join: string | null;
  source: Answer['source'];
}): Answer {
  const { history, snapshot, events, range, now, join, source } = options;
  const { step, points } = history.series(range, now);
  return { now, range, step, points, snapshot, events: events.slice(-EVENTS_SHOWN).toReversed(), playtime: history.playtime(), join, source };
}
