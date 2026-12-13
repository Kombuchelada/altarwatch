// Talking to the server: the status every 5 seconds (paused while the tab is
// hidden), and the controls' posts.

import { useEffect, useRef, useState } from 'react';
import type { Answer, Range } from '../server/types.ts';

export const REFRESH_MS = 5_000;

/** A JSON request; throws an Error carrying the server's own message when it refuses. */
export async function send<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) throw new Error(data.message ?? `The server answered ${response.status}`);
  return data;
}

export type Status = { answer: Answer | null; error: string | null; refresh: () => void };

export function useStatus(range: Range): Status {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const next = await send<Answer>(`/api/status?range=${range}`);
        if (alive) {
          setAnswer(next);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    };
    reload.current = () => void load();
    void load();
    let timer = window.setInterval(() => void load(), REFRESH_MS);
    const onVisible = () => {
      window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        void load();
        timer = window.setInterval(() => void load(), REFRESH_MS);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [range]);

  return { answer, error, refresh: () => reload.current() };
}
