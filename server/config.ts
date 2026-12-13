// Altarwatch is set up with environment variables only. docs/configuration.md
// lists them; this reads and checks them.

import { existsSync } from 'node:fs';

export type Config =
  | {
      mode: 'host';
      port: number;
      password: string | null;
      sessionSecret: string | undefined;
      join: string | null;
      demo: boolean;
      serverDir: string;
      dataDir: string;
      paths: { config?: string; save?: string; log?: string; backups?: string };
      query: { host: string; port: number };
      /** Docker's socket, when it is mounted. */
      dockerSocket: string | null;
      container: string;
      mirror: { url: string; token: string; acceptControls: boolean } | null;
    }
  | {
      mode: 'mirror';
      port: number;
      password: string | null;
      sessionSecret: string | undefined;
      token: string;
    };

const on = (value: string | undefined) => /^(1|true|yes|on)$/i.test(value ?? '');

/** The settings from `env`, or the list of what's wrong with them. */
export function readConfig(env: NodeJS.ProcessEnv): Config | { errors: string[] } {
  const get = (name: string) => env[`ALTARWATCH_${name}`]?.trim() || undefined;
  const errors: string[] = [];
  const port = Number(get('PORT') ?? env.PORT ?? 8080);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) errors.push('ALTARWATCH_PORT must be a port number');
  const password = get('PASSWORD') ?? null;
  const sessionSecret = get('SESSION_SECRET');
  const mode = get('MODE') ?? 'host';

  if (mode === 'mirror') {
    const token = get('MIRROR_TOKEN');
    if (!token) errors.push('A mirror needs ALTARWATCH_MIRROR_TOKEN, the token the host pushes with');
    return errors.length ? { errors } : { mode, port, password, sessionSecret, token: token! };
  }
  if (mode !== 'host') return { errors: [`ALTARWATCH_MODE is host or mirror, not ${mode}`] };

  const [queryHost, queryPort] = (() => {
    const text = get('QUERY') ?? '127.0.0.1:15637';
    const at = text.lastIndexOf(':');
    return at > 0 ? [text.slice(0, at).replace(/^\[|\]$/g, ''), Number(text.slice(at + 1))] : [text, 15637];
  })();
  if (!Number.isInteger(queryPort) || queryPort <= 0) errors.push('ALTARWATCH_QUERY is host:port, the game’s query port (15637 unless changed)');

  const socket = get('DOCKER_SOCKET') ?? '/var/run/docker.sock';
  const mirrorUrl = get('MIRROR_URL');
  const mirrorToken = get('MIRROR_TOKEN');
  if (mirrorUrl && !mirrorToken) errors.push('ALTARWATCH_MIRROR_URL needs ALTARWATCH_MIRROR_TOKEN too');
  if (mirrorUrl && !/^https?:\/\//.test(mirrorUrl)) errors.push('ALTARWATCH_MIRROR_URL is the mirror’s address, starting https://');

  if (errors.length) return { errors };
  return {
    mode: 'host',
    port,
    password,
    sessionSecret,
    join: get('JOIN') ?? null,
    demo: on(get('DEMO')),
    serverDir: get('SERVER_DIR') ?? '/server',
    dataDir: get('DATA_DIR') ?? '/data',
    paths: {
      ...(get('CONFIG_FILE') ? { config: get('CONFIG_FILE') } : {}),
      ...(get('SAVE_FILE') ? { save: get('SAVE_FILE') } : {}),
      ...(get('LOG_FILE') ? { log: get('LOG_FILE') } : {}),
      ...(get('BACKUPS_DIR') ? { backups: get('BACKUPS_DIR') } : {}),
    },
    query: { host: queryHost, port: queryPort },
    dockerSocket: existsSync(socket) ? socket : null,
    container: get('CONTAINER') ?? 'enshrouded',
    mirror: mirrorUrl && mirrorToken ? { url: mirrorUrl, token: mirrorToken, acceptControls: on(get('MIRROR_CONTROLS')) } : null,
  };
}
