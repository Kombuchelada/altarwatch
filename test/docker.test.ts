// Docker's API over its socket (server/docker.ts), against a stand-in on a
// real one. Each call comes on a connection of its own: a kept one is dropped
// by Node after 5 s idle, just as the sampler's next call goes out on it, and
// a server that is up then read as down. The race itself needs many 5 s
// rounds to show, so this holds what rules it out.

import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createDocker } from '../server/docker.ts';

test('each call to Docker has its own connection', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'altarwatch-docker-'));
  const path = join(dir, 'docker.sock');
  let connections = 0;
  const server = createServer((req, res) => res.end(req.url)).on('connection', () => connections++);
  await new Promise<void>((done) => server.listen(path, done));
  try {
    const docker = createDocker(path);
    for (const url of ['/a', '/b', '/c']) expect(await docker.call('GET', url, 1_000)).toEqual({ status: 200, body: url });
    expect(connections).toBe(3);
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true });
  }
});
