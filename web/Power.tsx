// Restart, stop and start, when the page has them turned on. Anyone may look;
// these need the password, asked for the first time one is pressed. Each asks
// before it runs, saying what it will do to the people playing.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Action, Answer } from '../server/types.ts';
import { send } from './api.ts';

const WORDS: Record<Action, { verb: string; done: string }> = {
  restart: { verb: 'Restart', done: 'restarts' },
  stop: { verb: 'Stop', done: 'stops' },
  start: { verb: 'Start', done: 'starts' },
};

/** A modal dialog that opens when mounted and calls `onClose` on Escape or a click outside. */
function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={onClose} onClick={(event) => event.target === ref.current && onClose()}>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}

function SignIn({ onDone }: { onDone: (signedIn: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await send('/api/login', { password });
      onDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Enter the password" onClose={() => onDone(false)}>
      <form onSubmit={(event) => void submit(event)}>
        <p>Restarting, stopping and starting the server need the password. This browser stays signed in for 30 days.</p>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'password-error' : undefined}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && (
          <p id="password-error" className="dialog__error">
            {error}
          </p>
        )}
        <div className="dialog__actions">
          <button type="button" className="button" onClick={() => onDone(false)}>
            Cancel
          </button>
          <button type="submit" className="button button--fire" disabled={busy || !password}>
            Sign in
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Confirm({ action, players, onDone }: { action: Action; players: number; onDone: (go: boolean) => void }) {
  const who = players === 0 ? 'Nobody is playing.' : players === 1 ? 'The one person playing is disconnected.' : `The ${players} people playing are disconnected.`;
  const body: Record<Action, string> = {
    restart: `${who} The server saves the world, stops, and comes back in a few minutes.`,
    stop: `${who} The server saves the world and stays off until someone starts it.`,
    start: 'The server starts. It takes a few minutes before anyone can join.',
  };
  return (
    <Dialog title={`${WORDS[action].verb} the server?`} onClose={() => onDone(false)}>
      <p>{body[action]}</p>
      <div className="dialog__actions">
        <button type="button" className="button" onClick={() => onDone(false)}>
          Cancel
        </button>
        <button type="button" className="button button--fire" autoFocus onClick={() => onDone(true)}>
          {WORDS[action].verb}
        </button>
      </div>
    </Dialog>
  );
}

export function Power({ answer, onChange, say }: { answer: Answer; onChange: () => void; say: (message: string) => void }) {
  const { controls } = answer.source;
  const [step, setStep] = useState<{ action: Action; at: 'sign-in' | 'confirm' } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!controls.enabled) return null;

  const snapshot = answer.snapshot;
  const running = snapshot?.container ? snapshot.container.running : snapshot?.state !== 'stopped';
  const inFlight = snapshot?.action ?? null;
  const actions: Action[] = running ? ['restart', 'stop'] : ['start'];

  const run = async (action: Action) => {
    setBusy(true);
    try {
      say((await send<{ message: string }>(`/api/actions/${action}`, {})).message);
    } catch (e) {
      say(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      onChange();
    }
  };

  return (
    <div className="power">
      {actions.map((action) => (
        <button key={action} type="button" className={`button${action === 'start' ? ' button--fire' : ''}`} disabled={busy || inFlight !== null} onClick={() => setStep({ action, at: controls.signedIn ? 'confirm' : 'sign-in' })}>
          {WORDS[action].verb}
        </button>
      ))}
      {controls.signedIn && (
        <button type="button" className="button button--plain" onClick={() => void send('/api/logout', {}).finally(onChange)}>
          Sign out
        </button>
      )}
      {step?.at === 'sign-in' && (
        <SignIn
          onDone={(ok) => {
            setStep(ok ? { action: step.action, at: 'confirm' } : null);
            if (ok) onChange();
          }}
        />
      )}
      {step?.at === 'confirm' && (
        <Confirm
          action={step.action}
          players={snapshot?.players.length ?? 0}
          onDone={(go) => {
            setStep(null);
            if (go) void run(step.action);
          }}
        />
      )}
    </div>
  );
}
