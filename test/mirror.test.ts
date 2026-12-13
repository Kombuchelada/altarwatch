// The page's HTTP side (server/http.ts) on a real socket, for a host and for a
// mirror the host pushes to (server/relay.ts, server/mirror.ts), the host
// being demo mode's made-up server: anyone may look; restart, stop and start
// need the password's session, and are off without a password, or on a mirror
// whose host doesn't allow them; /api/ingest takes only the mirror token;
// after two pushes the mirror answers what the host answers; and a restart
// asked on the mirror runs on the host and comes back with the host's words.

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { createAuth, SESSION_COOKIE } from '../server/auth.ts';
import { demoBackend } from '../server/demo.ts';
import { createApp, type Side } from '../server/http.ts';
import { createMirror } from '../server/mirror.ts';
import { createRelay } from '../server/relay.ts';
import type { Answer } from '../server/types.ts';

const PASSWORD = 'correct horse battery';
const TOKEN = 'mirror-token';
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((done) => s.close(done))));
});

async function listen(side: Side, password: string | null): Promise<string> {
  const server = createServer(createApp({ side, auth: createAuth({ password }), publicDir: '/nonexistent' }));
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

// One clock for both ends, stopped, so their charts' buckets line up.
async function start(options: { hostControls: boolean; mirrorPassword?: string | null } = { hostControls: true }) {
  const at = Date.now();
  const now = () => at;
  const host = demoBackend(now);
  const base = await listen({ mode: 'mirror', mirror: createMirror(now), token: TOKEN }, options.mirrorPassword === undefined ? PASSWORD : options.mirrorPassword);
  const relayWith = (token: string) => createRelay({ url: base, token, acceptControls: options.hostControls, join: '203.0.113.7:15637', backend: () => host, fetch, now });
  return { base, host, relay: relayWith(TOKEN), relayWith };
}

const signIn = (base: string, password = PASSWORD) =>
  fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ password }) });
const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!;
const read = async (base: string, cookie?: string, range = '1h') =>
  (await (await fetch(`${base}/api/status?range=${range}`, { headers: cookie ? { cookie } : {} })).json()) as Answer;
const act = (base: string, action: string, cookie?: string, origin = base) =>
  fetch(`${base}/api/actions/${action}`, { method: 'POST', headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: '{}' });
const settle = () => new Promise((done) => setTimeout(done, 50));

test('anyone may look; a restart needs the password’s session, signed in from the page', async () => {
  const { base, relay } = await start();
  await relay.push();

  expect((await read(base)).source.controls).toEqual({ enabled: true, signedIn: false });
  expect((await act(base, 'restart')).status).toBe(401);

  const wrong = await signIn(base, 'nope');
  expect(wrong.status).toBe(401);
  expect(wrong.headers.get('set-cookie')).toBeNull();

  const right = await signIn(base);
  expect(right.status).toBe(200);
  // Plain HTTP here: not marked Secure, or the browser would drop it.
  expect(right.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict; Max-Age=/);
  const cookie = cookieOf(right);
  expect((await read(base, cookie)).source.controls.signedIn).toBe(true);
  // A session whose signature is changed is no session.
  const forged = cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  expect(forged).toContain(SESSION_COOKIE);
  expect((await read(base, forged)).source.controls.signedIn).toBe(false);
  expect((await act(base, 'restart', forged)).status).toBe(401);
  // Signing in, or restarting, from another site is refused.
  const elsewhere = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://elsewhere.example' }, body: JSON.stringify({ password: PASSWORD }) });
  expect(elsewhere.status).toBe(403);
  expect((await act(base, 'restart', cookie, 'https://elsewhere.example')).status).toBe(403);
});

test('ten wrong passwords from one address lock it out for a while, the right one too', async () => {
  const { base } = await start();
  for (let i = 0; i < 10; i++) expect((await signIn(base, `guess ${i}`)).status).toBe(401);
  expect((await signIn(base)).status).toBe(429);
});

test('the host’s pushes need the mirror token, and two of them give the mirror what the host shows', async () => {
  const { base, host, relay, relayWith } = await start();
  const impostor = relayWith('wrong');
  await impostor.push();
  expect(impostor.status().error).toBe('The mirror refused the token');

  await relay.push(); // hello: the mirror says what it has (nothing)
  await relay.push(); // the history
  expect(relay.status().error).toBeNull();

  for (const range of ['1h', '7d']) {
    const mirrored = await read(base, undefined, range);
    const there = host.answer(range as '1h', { controls: { enabled: false, signedIn: false } });
    expect(mirrored.points).toEqual(there.points);
    expect(mirrored.snapshot).toEqual(there.snapshot);
    expect(mirrored.events).toEqual(there.events);
    expect(mirrored.playtime).toEqual(there.playtime);
    expect(mirrored.join).toBe('203.0.113.7:15637');
    expect(mirrored.source.mode).toBe('mirror');
  }
});

test('a restart asked on the mirror runs on the host at its next push, and the host’s answer comes back', async () => {
  const { base, host, relay } = await start();
  const cookie = cookieOf(await signIn(base));

  // The host hasn't reported yet: nothing to ask.
  expect((await act(base, 'restart', cookie)).status).toBe(503);
  await relay.push();

  const asked = act(base, 'restart', cookie);
  // The queued command reaches the host with the next push, which runs it and answers at once.
  await settle();
  await relay.push();
  const answer = await asked;
  expect(answer.status).toBe(202);
  expect(await answer.json()).toEqual({ message: 'Restarting the server…' });
  expect(host.snapshot()?.action?.action).toBe('restart');

  // The host's refusal (one action at a time) comes back as a refusal.
  const again = act(base, 'stop', cookie);
  await settle();
  await relay.push();
  expect((await again).status).toBe(409);
});

test('restart, stop and start are off on a host without a password, and on a mirror whose host doesn’t allow them', async () => {
  const at = Date.now();
  const host = await listen({ mode: 'host', backend: Promise.resolve(demoBackend(() => at)), relay: null }, null);
  expect((await read(host)).source.controls).toEqual({ enabled: false, signedIn: false });
  expect((await signIn(host)).status).toBe(404);
  expect((await act(host, 'restart')).status).toBe(404);

  const { base, relay } = await start({ hostControls: false });
  await relay.push();
  const cookie = cookieOf(await signIn(base));
  expect((await read(base, cookie)).source.controls).toEqual({ enabled: false, signedIn: true });
  expect((await act(base, 'restart', cookie)).status).toBe(403);
});
