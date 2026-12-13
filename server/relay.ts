// The host's push to a mirror (mirror.ts): a public copy of the page, for
// players who can't reach the host. The host takes no connection from the
// internet for it. After each sample it POSTs to the mirror's /api/ingest
// what the mirror lacks; the mirror's answer carries any restarts, stops and
// starts asked for there, which run here (only when the host allows it) and
// are acknowledged in the next push.
//
//   POST <mirror>/api/ingest   Authorization: Bearer <token>
//     IngestBody  → IngestAnswer
//
// The mirror says what it has (`cursor`: the newest sample, rollup and event
// it holds), so an empty mirror gets the whole history in the next push, and a
// missed push is made up by the one after.

import { Refusal } from './control.ts';
import type { Backend } from './sampler.ts';
import { ACTIONS, type Action, type Sample, type ServerEvent, type Snapshot } from './types.ts';

export type Cursor = { raw: number; rollup: number; event: number };
export type Command = { id: string; action: Action; ageMs: number };
export type Ack = { id: string; ok: boolean; message: string };

export type IngestBody = {
  snapshot: Snapshot | null;
  samples: Sample[];
  rollups: Sample[];
  events: ServerEvent[];
  acks: Ack[];
  /** Whether the host will run restarts, stops and starts asked for on the mirror. */
  controls: boolean;
  /** How players join, as the host is configured. */
  join: string | null;
  /** Sent while the host doesn't yet know what the mirror holds: nothing above is history yet. */
  hello?: boolean;
};
export type IngestAnswer = { cursor: Cursor; commands: Command[] };

/** A command older than this when it reaches the host is dropped: whoever asked has given up on it. */
export const COMMAND_MAX_AGE_MS = 60_000;
const PUSH_TIMEOUT_MS = 30_000;

export type RelayStatus = { lastOkAt: number | null; error: string | null };

export function createRelay(options: {
  url: string;
  token: string;
  /** Whether to run what the mirror asks for (the backend must be able to, too). */
  acceptControls: boolean;
  join: string | null;
  backend: () => Backend | null;
  fetch: typeof globalThis.fetch;
  now: () => number;
}) {
  let cursor: Cursor | null = null;
  let acks: Ack[] = [];
  const seen = new Set<string>();
  const status: RelayStatus = { lastOkAt: null, error: null };

  async function push(): Promise<void> {
    const b = options.backend();
    if (!b) return;
    const controls = options.acceptControls && b.controllable;
    const body: IngestBody = cursor
      ? { snapshot: b.snapshot(), samples: b.history.rawSince(cursor.raw), rollups: b.history.rollupsSince(cursor.rollup), events: b.events().filter((e) => e.t > cursor!.event), acks, controls, join: options.join }
      : { snapshot: b.snapshot(), samples: [], rollups: [], events: [], acks, controls, join: options.join, hello: true };
    let answer: IngestAnswer;
    try {
      const response = await options.fetch(new URL('/api/ingest', options.url), {
        method: 'POST',
        headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(response.status === 401 ? 'The mirror refused the token' : `The mirror answered ${response.status}`);
      answer = (await response.json()) as IngestAnswer;
    } catch (error) {
      status.error = error instanceof Error ? (error.name === 'TimeoutError' ? 'The mirror didn’t answer in time' : error.message) : String(error);
      return;
    }
    acks = acks.filter((a) => !body.acks.includes(a));
    cursor = answer.cursor;
    status.lastOkAt = options.now();
    status.error = null;

    let ran = false;
    for (const command of answer.commands ?? []) {
      if (seen.has(command.id)) continue;
      seen.add(command.id);
      ran = true;
      if (!controls) acks.push({ id: command.id, ok: false, message: 'This server doesn’t take restarts from the mirror' });
      else if (!(ACTIONS as readonly string[]).includes(command.action)) acks.push({ id: command.id, ok: false, message: 'Not an action the server knows' });
      else if (!(command.ageMs <= COMMAND_MAX_AGE_MS)) acks.push({ id: command.id, ok: false, message: 'It reached the server too late, so it was dropped' });
      else {
        try {
          acks.push({ id: command.id, ok: true, message: await b.act(command.action, 'the mirror') });
        } catch (error) {
          acks.push({ id: command.id, ok: false, message: error instanceof Refusal || error instanceof Error ? error.message : String(error) });
        }
      }
    }
    if (seen.size > 1000) seen.clear();
    // Answer at once rather than at the next sample.
    if (ran) await push();
  }

  return { push, status: (): RelayStatus => ({ ...status }) };
}
