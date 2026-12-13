// The environment variables (server/config.ts, listed in
// docs/configuration.md): the defaults a host starts with, the query address
// in its forms, and the settings that are refused with a reason rather than
// started half-working.

import { expect, test } from 'vitest';
import { readConfig } from '../server/config.ts';

test('a host with nothing set reads /server, keeps /data, asks the game on 15637, and has no controls', () => {
  expect(readConfig({ ALTARWATCH_DOCKER_SOCKET: '/nonexistent.sock' })).toEqual({
    mode: 'host',
    port: 8080,
    password: null,
    sessionSecret: undefined,
    join: null,
    demo: false,
    serverDir: '/server',
    dataDir: '/data',
    paths: {},
    query: { host: '127.0.0.1', port: 15637 },
    dockerSocket: null,
    container: 'enshrouded',
    mirror: null,
  });
});

test.each([
  ['enshrouded:15637', { host: 'enshrouded', port: 15637 }],
  ['enshrouded', { host: 'enshrouded', port: 15637 }],
  ['[2001:db8::7]:15700', { host: '2001:db8::7', port: 15700 }],
])('the query address %s', (text, query) => {
  expect(readConfig({ ALTARWATCH_QUERY: text })).toMatchObject({ query });
});

test.each([
  [{ ALTARWATCH_MODE: 'mirror' }, 'A mirror needs ALTARWATCH_MIRROR_TOKEN, the token the host pushes with'],
  [{ ALTARWATCH_MIRROR_URL: 'https://status.example' }, 'ALTARWATCH_MIRROR_URL needs ALTARWATCH_MIRROR_TOKEN too'],
  [{ ALTARWATCH_MIRROR_URL: 'status.example', ALTARWATCH_MIRROR_TOKEN: 't' }, 'ALTARWATCH_MIRROR_URL is the mirror’s address, starting https://'],
  [{ ALTARWATCH_MODE: 'relay' }, 'ALTARWATCH_MODE is host or mirror, not relay'],
  [{ ALTARWATCH_PORT: '99999' }, 'ALTARWATCH_PORT must be a port number'],
])('%o is refused', (env, error) => {
  expect(readConfig(env)).toEqual({ errors: [error] });
});
