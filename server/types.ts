// The shapes the server sends and the page reads. Plain types only, shared by
// both sides.
//
//   GET  /api/status?range=1h          Answer
//   POST /api/actions/<action>         { message }   action: restart | stop | start
//   POST /api/login, /api/logout       the controls' password session

/** One reading of the server, every SAMPLE_MS; a minute's rollup has the same shape. */
export type Sample = {
  /** When, ms since the epoch (a rollup: its minute's start). */
  t: number;
  /** 1 when the game answered its Steam query; a rollup: the share of its samples that did. */
  up: number;
  /** Players the game reports (a rollup: the most at once). */
  players: number | null;
  /** CPU in cores (1 = one core busy). Needs Docker. */
  cpu: number | null;
  /** Memory in bytes, page cache left out. Needs Docker. */
  mem: number | null;
  /** Network in and out, bytes a second. Needs Docker. */
  rx: number | null;
  tx: number | null;
  /** The game's tick, from its log's minute stats: average and longest tick in ms. */
  tickAvg: number | null;
  tickMax: number | null;
  /** Entities the game simulates. */
  entities: number | null;
  /** Each connected player's ping, ms, by name. */
  ping: Record<string, number>;
  /** Who was on (a rollup: anyone on during its minute). */
  on: string[];
};

export const RANGES = ['1h', '6h', '24h', '7d'] as const;
export type Range = (typeof RANGES)[number];

export const ACTIONS = ['restart', 'stop', 'start'] as const;
export type Action = (typeof ACTIONS)[number];

/** What the server is doing. */
export type ServerState = 'online' | 'starting' | 'not-answering' | 'stopped' | 'restarting' | 'stopping' | 'unknown';

export type Player = {
  name: string;
  /** The role the log names at login: Admin when it may kick and ban, else the rest. */
  role: 'Admin' | 'Player';
  /** When they logged in, ms. */
  since: number;
  ping: number | null;
  /** The game's word for the connection: OperatingNormally, Congested… */
  link: string | null;
};

export type EventKind = 'join' | 'leave' | 'online' | 'down' | 'action';

export type ServerEvent = {
  t: number;
  kind: EventKind;
  /** A player's name (join, leave), or what was asked and from where (action). */
  text?: string;
};

export type Altar = { id: string; size: number; x: number; z: number };

/** What the world save holds, read again when it changes. */
export type WorldSave = {
  /** When the save was written, ms. */
  savedAt: number;
  name: string | null;
  /** How long the world has existed, by the game's clock, ms. */
  ageMs: number | null;
  /** One per Flame Altar, widest first: its build area's width and centre, in metres. */
  altars: Altar[];
  /** The villagers rescued, by name or role. */
  villagers: string[];
  /** Objects players placed, not building blocks: the total, and the kinds placed most. */
  placed: { total: number; kinds: number; top: { name: string; count: number }[] };
  /**
   * Building blocks in the altar areas, as a change since each area was first
   * seen (an area also holds the ruins the world put there). Null when not
   * worked out.
   */
  blocks: { built: number; since: number | null; top: { name: string; count: number }[] } | null;
  /** The same figures from the backups, oldest first. */
  history: { t: number; altars: number; villagers: number; placed: number; built: number | null }[];
};

export type Snapshot = {
  at: number;
  state: ServerState;
  /** Why it reads so, when that isn't plain (Docker's error, a missing file). */
  note?: string;
  /** The container, when Altarwatch can see Docker. */
  container: { running: boolean; status: string; startedAt: number | null; restarts: number; image: string; memLimit: number | null } | null;
  /** What the game says over its Steam query. */
  game: { name: string; version: string; players: number; maxPlayers: number } | null;
  players: Player[];
  world: WorldSave | null;
  backups: { count: number; newestAt: number | null } | null;
  settings: { slots: number; preset: string; voice: string; textChat: boolean } | null;
  /** A restart, stop or start in flight. */
  action: { action: Action; since: number } | null;
};

/** A chart's point: a sample, or a bucket of them; a bucket with none is all nulls (`up` too). */
export type Point = Omit<Sample, 'on' | 'up'> & { up: number | null };

export type Answer = {
  now: number;
  range: Range;
  /** The range's points, oldest first, evenly spaced by `step`; a gap is a point of nulls. */
  step: number;
  points: Point[];
  snapshot: Snapshot | null;
  /** Newest first. */
  events: ServerEvent[];
  /** Minutes each player was on over the last 7 days, most first. */
  playtime: { name: string; minutes: number }[];
  /** How players join, as configured: "203.0.113.7:15637". */
  join: string | null;
  source: {
    /** host: this reads the server; mirror: a public copy the host pushes to. */
    mode: 'host' | 'mirror';
    /** The newest reading's time. */
    lastAt: number | null;
    /** Whether this page may restart, stop and start the server, and whether this browser has signed in to. */
    controls: { enabled: boolean; signedIn: boolean };
    /** The host's pushes to a mirror, when it has one. */
    relay?: { lastOkAt: number | null; error: string | null };
  };
};
