// A mirror's backend: what the host last pushed (relay.ts), and the queue of
// restarts, stops and starts asked for here, handed to the host in its next
// push's answer. It holds no connection to the host.

import { randomUUID } from 'node:crypto';
import { answerOf } from './answer.ts';
import { History } from './history.ts';
import type { Ack, Command, Cursor, IngestAnswer, IngestBody } from './relay.ts';
import type { Action, Answer, Range, ServerEvent, Snapshot } from './types.ts';

/** The host pushes every 5 s: past this it is gone, and a command is refused rather than queued. */
export const STALE_MS = 30_000;
/** A command the host hasn't taken by then is dropped (the host drops one older than 60 s too). */
const COMMAND_TTL_MS = 60_000;
const ACK_WAIT_MS = 20_000;
const EVENTS_KEPT = 500;

type Pending = { command: Command & { queuedAt: number }; delivered: boolean; done: Promise<Ack | null>; resolve: (ack: Ack | null) => void };

export type Mirror = ReturnType<typeof createMirror>;

export function createMirror(now: () => number = Date.now) {
  const history = new History();
  let snapshot: Snapshot | null = null;
  let events: ServerEvent[] = [];
  let lastPush: number | null = null;
  let hostControls = false;
  let join: string | null = null;
  const pending = new Map<string, Pending>();

  const cursor = (): Cursor => ({ raw: history.raw.at(-1)?.t ?? 0, rollup: history.rollups.at(-1)?.t ?? 0, event: events.at(-1)?.t ?? 0 });
  const fresh = () => lastPush !== null && now() - lastPush <= STALE_MS;

  return {
    history,
    state: () => ({ snapshot, events, lastPush }),
    /** Whether the host has pushed lately. */
    reporting: fresh,
    /** Whether the host, reporting now, will take a restart from here. */
    hostTakesControls: () => fresh() && hostControls,

    ingest(body: IngestBody): IngestAnswer {
      lastPush = now();
      if (body.snapshot) snapshot = body.snapshot;
      hostControls = body.controls === true;
      join = body.join ?? null;
      history.mergeRollups(body.rollups ?? []);
      for (const sample of body.samples ?? []) history.add(sample);
      const last = events.at(-1)?.t ?? 0;
      for (const event of body.events ?? []) if (event.t > last) events.push(event);
      if (events.length > EVENTS_KEPT * 2) events = events.slice(-EVENTS_KEPT);
      for (const ack of body.acks ?? []) {
        pending.get(ack.id)?.resolve(ack);
        pending.delete(ack.id);
      }
      const commands: Command[] = [];
      for (const [id, p] of pending) {
        if (now() - p.command.queuedAt > COMMAND_TTL_MS) {
          p.resolve(null);
          pending.delete(id);
        } else if (!p.delivered) {
          p.delivered = true;
          commands.push({ id, action: p.command.action, ageMs: now() - p.command.queuedAt });
        }
      }
      return { cursor: cursor(), commands };
    },

    answer(range: Range, controls: Answer['source']['controls']): Answer {
      return answerOf({ history, snapshot, events, range, now: now(), join, source: { mode: 'mirror', lastAt: lastPush, controls } });
    },

    /** Queue an action for the host and wait a while for its answer: the status and message to send back. */
    async ask(action: Action): Promise<{ status: number; message: string }> {
      if (!fresh()) return { status: 503, message: 'The server isn’t reporting, so it can’t be asked. Try again once it is.' };
      if (!hostControls) return { status: 403, message: 'This server doesn’t take restarts from here' };
      let settle!: (ack: Ack | null) => void;
      const done = new Promise<Ack | null>((r) => (settle = r));
      const id = randomUUID();
      pending.set(id, { command: { id, action, ageMs: 0, queuedAt: now() }, delivered: false, done, resolve: settle });
      const ack = await Promise.race([done, new Promise<'wait'>((r) => setTimeout(() => r('wait'), ACK_WAIT_MS))]);
      if (ack === 'wait') return { status: 202, message: 'Sent to the server; it hasn’t answered yet' };
      if (ack === null) return { status: 504, message: 'The server didn’t take it in time, so it was dropped' };
      return { status: ack.ok ? 202 : 409, message: ack.message };
    },
  };
}
