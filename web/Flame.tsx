// The server's state as a flame: lit (filled, bright, flickering) while it is
// up, kindling (a dashed outline that pulses) while it starts, stops or
// restarts, and out (a still, dim outline) otherwise. Decorative: the
// headline beside it says the same in words.

import type { ServerState } from '../server/types.ts';

export type FlameKind = 'lit' | 'kindling' | 'out';

export const flameOf = (state: ServerState): FlameKind =>
  state === 'online' ? 'lit' : state === 'starting' || state === 'restarting' || state === 'stopping' ? 'kindling' : 'out';

export function Flame({ kind }: { kind: FlameKind }) {
  return (
    <svg className={`flame flame--${kind}`} viewBox="0 0 44 56" aria-hidden="true">
      <path
        className="flame__body"
        d="M22 4c1.6 7.4 13.5 12.2 13.5 27.4A13.5 13.5 0 0 1 22 45 13.5 13.5 0 0 1 8.5 31.4c0-7.1 3.6-10.9 6.3-15 .9 3.9 2.6 6.3 5 7.5C18.6 16.9 18.4 10.6 22 4Z"
      />
      <path className="flame__core" d="M22 26.5c1.7 4.4 6 6.1 6 10.6a6 6 0 0 1-12 0c0-3.9 3.9-5.8 6-10.6Z" />
      <line className="flame__hearth" x1="9" x2="35" y1="51.5" y2="51.5" />
    </svg>
  );
}
