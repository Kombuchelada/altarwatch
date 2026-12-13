// The controls' password: anyone may look; restarting, stopping and starting
// need it. A correct password gets a signed session cookie for 30 days.
// Wrong passwords are limited per address.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const SESSION_COOKIE = 'altarwatch_session';
const SESSION_MS = 30 * 24 * 3_600_000;
const MAX_FAILS = 10;
const FAIL_WINDOW_MS = 15 * 60_000;

const sha256 = (text: string) => createHash('sha256').update(text).digest();
/** Equal, in time that doesn't depend on where they differ. */
export const same = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

const cookieOf = (req: IncomingMessage, name: string) =>
  req.headers.cookie
    ?.split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === name)?.[1];

/** The client's address, as a proxy in front names it. */
export const clientOf = (req: IncomingMessage) => (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.socket.remoteAddress || '?';

/** Whether the page was reached over HTTPS (directly or through a proxy): only then is the cookie marked Secure. */
const secure = (req: IncomingMessage) => 'encrypted' in req.socket || (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() === 'https';

const attributes = (req: IncomingMessage) => `Path=/; HttpOnly; SameSite=Strict${secure(req) ? '; Secure' : ''}`;

export type Auth = ReturnType<typeof createAuth>;

/** Sessions for `password`; null `password` means the controls are off and nobody signs in. */
export function createAuth(options: { password: string | null; secret?: string; now?: () => number }) {
  const now = options.now ?? Date.now;
  const secret = options.secret || sha256(`altarwatch-session:${options.password ?? ''}`).toString('hex');
  const fails = new Map<string, number[]>();
  const sign = (expires: number) => createHmac('sha256', secret).update(String(expires)).digest('base64url');

  return {
    enabled: options.password !== null,
    signedIn(req: IncomingMessage): boolean {
      if (options.password === null) return false;
      const [expires, mac] = (cookieOf(req, SESSION_COOKIE) ?? '').split('.');
      const until = Number(expires);
      return Boolean(mac) && Number.isFinite(until) && until > now() && same(mac!, sign(until));
    },
    /** Check a password: the cookie to set, or why not. */
    login(req: IncomingMessage, password: string): { cookie: string } | { status: number; message: string } {
      if (options.password === null) return { status: 404, message: 'There is no password: the controls are off' };
      const client = clientOf(req);
      const recent = (fails.get(client) ?? []).filter((t) => now() - t < FAIL_WINDOW_MS);
      if (recent.length >= MAX_FAILS) return { status: 429, message: 'Too many wrong passwords. Wait 15 minutes.' };
      if (!same(password, options.password)) {
        fails.set(client, [...recent, now()]);
        return { status: 401, message: 'That isn’t the password' };
      }
      fails.delete(client);
      const expires = now() + SESSION_MS;
      return { cookie: `${SESSION_COOKIE}=${expires}.${sign(expires)}; ${attributes(req)}; Max-Age=${Math.floor(SESSION_MS / 1000)}` };
    },
    logoutCookie: (req: IncomingMessage) => `${SESSION_COOKIE}=; ${attributes(req)}; Max-Age=0`,
  };
}
