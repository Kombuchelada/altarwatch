// Altarwatch: start the page in the mode the environment asks for.
//
//   host    beside the game server: reads its folder (read-only), asks it over
//           its query port, and, with Docker's socket, reads the container
//           and can restart it; pushes to a mirror when one is set
//   mirror  a public copy that a host pushes to

import { createServer } from 'node:http';
import { join } from 'node:path';
import { createAuth } from './auth.ts';
import { readConfig } from './config.ts';
import { createControl } from './control.ts';
import { demoBackend } from './demo.ts';
import { createDocker } from './docker.ts';
import { createApp, type Side } from './http.ts';
import { createMirror } from './mirror.ts';
import { queryGame } from './probe.ts';
import { createRelay } from './relay.ts';
import { createSampler, type Backend } from './sampler.ts';

const QUERY_TIMEOUT_MS = 2_000;

const config = readConfig(process.env);
if ('errors' in config) {
  for (const error of config.errors) console.error(`altarwatch: ${error}`);
  process.exit(1);
}

const auth = createAuth({ password: config.password, secret: config.sessionSecret });
const publicDir = process.env.ALTARWATCH_PUBLIC_DIR ?? join(import.meta.dirname, '../dist');
let side: Side;
let close = async () => {};

if (config.mode === 'mirror') {
  side = { mode: 'mirror', mirror: createMirror(), token: config.token };
  console.log(`altarwatch: mirror mode; restart, stop and start ${config.password ? 'on, if the host allows them' : 'off (no ALTARWATCH_PASSWORD)'}`);
} else if (config.demo) {
  side = { mode: 'host', backend: Promise.resolve(demoBackend()), relay: null };
  console.log('altarwatch: demo mode, a made-up server');
} else {
  let sampler: Backend | null = null;
  const docker = config.dockerSocket ? createDocker(config.dockerSocket) : null;
  const relay = config.mirror ? createRelay({ ...config.mirror, join: config.join, backend: () => sampler, fetch: globalThis.fetch, now: Date.now }) : null;
  const backend = createSampler({
    dir: config.serverDir,
    paths: config.paths,
    dataDir: config.dataDir,
    docker: docker && { api: docker, container: config.container },
    query: () => queryGame(config.query.host, config.query.port, QUERY_TIMEOUT_MS),
    control: docker && config.password ? createControl({ docker, container: config.container, now: Date.now }) : null,
    join: config.join,
    now: Date.now,
    ...(relay ? { afterTick: () => relay.push() } : {}),
  }).then((b) => (sampler = b));
  side = { mode: 'host', backend, relay: relay && relay.status };
  close = async () => (await backend).close();
  console.log(
    [
      `altarwatch: reading ${config.serverDir}, asking ${config.query.host}:${config.query.port}`,
      docker ? `Docker: on (container ${config.container})` : 'Docker: off (no socket mounted): no CPU, memory or controls',
      `restart, stop and start: ${docker && config.password ? 'on' : 'off'}`,
      relay ? `pushing to ${config.mirror!.url}` : null,
    ]
      .filter(Boolean)
      .join('; '),
  );
}

const server = createServer(createApp({ side, auth, publicDir }));
server.listen(config.port, () => console.log(`altarwatch: on :${config.port}`));

const stop = () => {
  server.close();
  void close().finally(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
