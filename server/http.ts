// The HTTP side, the same in both modes:
//
//   GET  /                          the page (web/, built to dist/)
//   GET  /api/status?range=1h       Answer (types.ts); range 1h, 6h, 24h or 7d
//   POST /api/login                 { password } → a session cookie   (same origin, JSON)
//   POST /api/logout                ends the session                  (same origin)
//   POST /api/actions/<action>      restart | stop | start            (session, same origin, JSON)
//   POST /api/ingest                the host's push (mirror mode)     (Bearer token)
//   GET  /metrics                   the newest reading, for Prometheus (metrics.ts)
//   GET  /healthz                   ok

import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, normalize, resolve } from 'node:path';
import { rangeOf } from './answer.ts';
import { same, type Auth } from './auth.ts';
import { Refusal } from './control.ts';
import { METRICS_TYPE, metricsOf } from './metrics.ts';
import type { Mirror } from './mirror.ts';
import type { IngestBody, RelayStatus } from './relay.ts';
import type { Backend } from './sampler.ts';
import { ACTIONS, type Action, type Answer, type Range } from './types.ts';

const MAX_INGEST_BYTES = 16 * 1024 * 1024;
const MAX_LOGIN_BYTES = 4 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  // Not no-referrer: under it a browser may send `Origin: null` with a write, which crossSite() refuses.
  'referrer-policy': 'same-origin',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

function readBody(req: IncomingMessage, limit: number): Promise<Buffer | null> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        done(null);
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => done(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

/** A browser's write from another site: its Origin names a host other than the one it was sent to. */
function crossSite(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) {
    const site = req.headers['sec-fetch-site'];
    return site !== undefined && site !== 'same-origin' && site !== 'none';
  }
  try {
    const host = new URL(origin).host.toLowerCase();
    const forwarded = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim().toLowerCase();
    return host !== req.headers.host?.toLowerCase() && host !== forwarded;
  } catch {
    return true;
  }
}

function send(res: ServerResponse, status: number, body: string | Buffer, headers: Record<string, string> = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'cache-control': 'no-store', ...headers });
  res.end(body);
}
const isJson = (req: IncomingMessage) => req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() === 'application/json';
const json = (res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}) =>
  send(res, status, JSON.stringify(value), { 'content-type': 'application/json; charset=utf-8', ...headers });

/** What the routes run over: a host's sampler, or a mirror. */
export type Side =
  | { mode: 'host'; backend: Promise<Backend>; relay: (() => RelayStatus) | null }
  | { mode: 'mirror'; mirror: Mirror; token: string };

export function createApp(options: { side: Side; auth: Auth; publicDir: string }) {
  const { side, auth } = options;

  async function file(res: ServerResponse, path: string, cache: string): Promise<boolean> {
    const root = resolve(options.publicDir);
    const full = resolve(root, normalize(path).replace(/^([/\\])+/, ''));
    if (!full.startsWith(root)) return false;
    try {
      const body = await readFile(full);
      send(res, 200, body, { 'content-type': TYPES[extname(full)] ?? 'application/octet-stream', 'cache-control': cache });
      return true;
    } catch {
      return false;
    }
  }

  async function answer(req: IncomingMessage, range: Range): Promise<Answer> {
    const signedIn = auth.signedIn(req);
    if (side.mode === 'mirror') return side.mirror.answer(range, { enabled: auth.enabled && side.mirror.hostTakesControls(), signedIn });
    const backend = await side.backend;
    const relay = side.relay?.();
    return backend.answer(range, { controls: { enabled: auth.enabled && backend.controllable, signedIn }, ...(relay ? { relay } : {}) });
  }

  async function metrics(): Promise<string> {
    if (side.mode === 'mirror') {
      const { snapshot, lastPush } = side.mirror.state();
      // A host that stopped reporting has no readings: old ones would look current.
      const reporting = side.mirror.reporting();
      return metricsOf({ sample: (reporting && side.mirror.history.latest()) || null, snapshot: reporting ? snapshot : null, lastAt: lastPush });
    }
    const backend = await side.backend;
    const snapshot = backend.snapshot();
    return metricsOf({ sample: backend.history.latest() ?? null, snapshot, lastAt: snapshot?.at ?? null });
  }

  async function act(action: Action): Promise<{ status: number; message: string }> {
    if (side.mode === 'mirror') return side.mirror.ask(action);
    const backend = await side.backend;
    try {
      return { status: 202, message: await backend.act(action, 'the page') };
    } catch (error) {
      return { status: error instanceof Refusal ? error.status : 502, message: error instanceof Error ? error.message : String(error) };
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    const method = req.method ?? 'GET';

    if (path === '/healthz') return send(res, 200, 'ok', { 'content-type': 'text/plain' });
    if (path === '/metrics' && method === 'GET') return send(res, 200, await metrics(), { 'content-type': METRICS_TYPE });

    if (path === '/api/ingest' && method === 'POST' && side.mode === 'mirror') {
      const header = req.headers.authorization ?? '';
      if (!header.startsWith('Bearer ') || !same(header.slice(7), side.token)) return json(res, 401, { message: 'Wrong token' });
      const raw = await readBody(req, MAX_INGEST_BYTES);
      if (!raw) return json(res, 413, { message: 'Too large' });
      let body: IngestBody;
      try {
        body = JSON.parse(raw.toString('utf8')) as IngestBody;
      } catch {
        return json(res, 400, { message: 'Not JSON' });
      }
      return json(res, 200, side.mirror.ingest(body));
    }

    if (path === '/api/status' && method === 'GET') {
      const range = rangeOf(url.searchParams.get('range'));
      if (!range) return json(res, 400, { message: 'range is 1h, 6h, 24h or 7d' });
      return json(res, 200, await answer(req, range));
    }

    if (path === '/api/login' && method === 'POST') {
      if (crossSite(req)) return json(res, 403, { message: 'Sign in from this page' });
      if (!isJson(req)) return json(res, 415, { message: 'Send it as application/json' });
      const raw = await readBody(req, MAX_LOGIN_BYTES);
      let password = '';
      try {
        const body = raw ? (JSON.parse(raw.toString('utf8')) as { password?: unknown }) : {};
        if (typeof body.password === 'string') password = body.password;
      } catch {
        return json(res, 400, { message: 'Not JSON' });
      }
      const result = auth.login(req, password);
      if ('status' in result) return json(res, result.status, { message: result.message });
      return json(res, 200, { message: 'Signed in' }, { 'set-cookie': result.cookie });
    }

    if (path === '/api/logout' && method === 'POST') {
      if (crossSite(req)) return json(res, 403, { message: 'Sign out from this page' });
      return json(res, 200, { message: 'Signed out' }, { 'set-cookie': auth.logoutCookie(req) });
    }

    const action = path.match(/^\/api\/actions\/(\w+)$/)?.[1];
    if (action && method === 'POST') {
      if (crossSite(req)) return json(res, 403, { message: 'Restarts come from this page' });
      if (!auth.enabled) return json(res, 404, { message: 'Restart, stop and start are off on this page' });
      if (!auth.signedIn(req)) return json(res, 401, { message: 'Sign in to restart, stop or start the server' });
      if (!isJson(req)) return json(res, 415, { message: 'Send it as application/json' });
      if (!(ACTIONS as readonly string[]).includes(action)) return json(res, 404, { message: 'No such action' });
      const result = await act(action as Action);
      return json(res, result.status, { message: result.message });
    }

    if (path.startsWith('/api/')) return json(res, 404, { message: 'Not found' });

    if (method !== 'GET' && method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (path.startsWith('/assets/')) {
      if (await file(res, path, 'public, max-age=31536000, immutable')) return;
      return send(res, 404, 'Not found');
    }
    if (path !== '/' && (await file(res, path, 'public, max-age=3600'))) return;
    if (await file(res, 'index.html', 'no-store')) return;
    return send(res, 500, 'The page was not built: run pnpm build');
  }

  return (req: IncomingMessage, res: ServerResponse) =>
    void handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, 'Error');
      else res.end();
    });
}
