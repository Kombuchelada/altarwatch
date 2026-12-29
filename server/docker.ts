// The Docker Engine API over its socket, for what Altarwatch reads and does
// when the socket is mounted: the container's state and stats, its log when
// the image sends the game's log to stdout, and restart, stop and start.

import { request } from 'node:http';

export type Docker = {
  /** A request to the API: its status and body. Rejects when Docker can't be reached. */
  call(method: 'GET' | 'POST', path: string, timeoutMs: number): Promise<{ status: number; body: string }>;
  /**
   * Follow a container's output from `since` (s since the epoch), calling
   * `onText` with it as it comes. Resolves when the stream ends (the container
   * stopped) or `signal` aborts it.
   */
  follow(container: string, since: number, onText: (text: string) => void, signal: AbortSignal): Promise<void>;
};

export function createDocker(socketPath: string): Docker {
  return {
    call(method, path, timeoutMs) {
      return new Promise((done, fail) => {
        // A connection of its own for each call. Node drops a kept one after 5 s idle, and the
        // sampler calls every 5 s: the drop would land on the new request as a timeout.
        const req = request({ socketPath, method, path, headers: { host: 'docker' }, timeout: timeoutMs, agent: false }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
          res.on('error', fail);
        });
        req.on('timeout', () => req.destroy(new Error('Docker didn’t answer in time')));
        req.on('error', fail);
        req.end();
      });
    },

    follow(container, since, onText, signal) {
      return new Promise((done) => {
        const path = `/containers/${encodeURIComponent(container)}/logs?follow=1&stdout=1&stderr=1&since=${Math.floor(since)}`;
        const req = request({ socketPath, method: 'GET', path, headers: { host: 'docker' }, signal }, (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            res.on('end', () => done());
            return;
          }
          // Without a TTY, Docker frames the output: 8 bytes (stream, 0, 0, 0,
          // u32 length big-endian), then that many bytes. With one, it's raw.
          const framed = res.headers['content-type'] !== 'application/vnd.docker.raw-stream';
          let pending = Buffer.alloc(0);
          res.on('data', (chunk: Buffer) => {
            if (!framed) return onText(chunk.toString('utf8'));
            pending = Buffer.concat([pending, chunk]);
            while (pending.length >= 8) {
              const length = pending.readUInt32BE(4);
              if (pending.length < 8 + length) break;
              onText(pending.subarray(8, 8 + length).toString('utf8'));
              pending = pending.subarray(8 + length);
            }
          });
          res.on('end', () => done());
          res.on('error', () => done());
        });
        req.on('error', () => done());
        req.end();
      });
    },
  };
}
