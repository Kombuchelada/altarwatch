// Restart, stop and start, through the Docker API. One at a time: a second
// while one runs is refused. Stop and restart give the game GRACE_S to write
// the world before Docker kills it.
//
// Stopped from here, a container with `restart: unless-stopped` stays down,
// through a reboot too, until it is started again.

import type { Docker } from './docker.ts';
import type { Action } from './types.ts';

export const GRACE_S = 90;

/** A refusal the page shows as it is, with its HTTP status. */
export class Refusal extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const VERB: Record<Action, string> = { restart: 'Restarting', stop: 'Stopping', start: 'Starting' };

export type Control = {
  /** Start `action`, or refuse it; the message to show. */
  run(action: Action, running: boolean | null): Promise<string>;
  /** The action in flight, or null. */
  inFlight(): { action: Action; since: number } | null;
};

export function createControl({ docker, container, now }: { docker: Docker; container: string; now: () => number }): Control {
  let pending: { action: Action; since: number } | null = null;
  const path: Record<Action, string> = {
    restart: `/containers/${encodeURIComponent(container)}/restart?t=${GRACE_S}`,
    stop: `/containers/${encodeURIComponent(container)}/stop?t=${GRACE_S}`,
    start: `/containers/${encodeURIComponent(container)}/start`,
  };

  return {
    async run(action, running) {
      if (pending) throw new Refusal('A restart, stop or start is already under way', 409);
      if (action === 'start' && running) throw new Refusal('The server is already running', 409);
      if (action === 'stop' && running === false) throw new Refusal('The server is already stopped', 409);
      pending = { action, since: now() };
      // Docker answers once the container has stopped or started: up to GRACE_S and then some.
      void docker
        .call('POST', path[action], (GRACE_S + 60) * 1000)
        .catch(() => {})
        .finally(() => {
          pending = null;
        });
      return `${VERB[action]} the server…`;
    },
    inFlight: () => pending,
  };
}
