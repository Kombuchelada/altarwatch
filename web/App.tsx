// The page, top to bottom:
//
//   opening     the server's state as a flame and a sentence, how to join, who
//               is on, the controls (when on), and the map of the Flame Altars
//   the world   blocks built, objects placed, villagers, from the world save
//   running     players, CPU, memory, network, the game's tick, ping, over a range
//   people      playtime over the week, recent activity, the server's settings
//
// A reading the server didn't give is a dash or a sentence saying why, never
// a zero.

import { useEffect, useState } from 'react';
import type { Answer, Point, Range, ServerState } from '../server/types.ts';
import { RANGES } from '../server/types.ts';
import { AltarMap } from './AltarMap.tsx';
import { useStatus } from './api.ts';
import { Bars, TimeChart, type Series } from './charts.tsx';
import { Flame, flameOf } from './Flame.tsx';
import { ago, byteScale, count, day, minutes, span, trim, when } from './format.ts';
import { Power } from './Power.tsx';

/** A mirror is stale once the host has been quiet this long. */
const STALE_MS = 30_000;

const RANGE_WORDS: Record<Range, string> = { '1h': 'the last hour', '6h': 'the last 6 hours', '24h': 'the last day', '7d': 'the last week' };

const HEADLINE: Record<ServerState, (name: string) => string> = {
  online: (n) => `${n} is up.`,
  starting: (n) => `${n} is starting.`,
  restarting: (n) => `${n} is restarting.`,
  stopping: (n) => `${n} is stopping.`,
  stopped: (n) => `${n} is stopped.`,
  'not-answering': (n) => `${n} isn’t answering.`,
  unknown: (n) => `Can’t tell whether ${n} is up.`,
};

const ONLY_IN_PLAY = 'The game reports this only while someone is playing.';
const empty = (values: (number | null)[]) => values.every((v) => v === null);

function rangeFromUrl(): Range {
  const wanted = new URLSearchParams(window.location.search).get('range');
  return wanted && (RANGES as readonly string[]).includes(wanted) ? (wanted as Range) : '1h';
}

function Opening({ answer, refresh, say }: { answer: Answer; refresh: () => void; say: (m: string) => void }) {
  const s = answer.snapshot;
  const state = s?.state ?? 'unknown';
  const name = s?.game?.name || s?.world?.name || 'The server';
  const [copied, setCopied] = useState(false);
  const players = s?.players ?? [];
  const detail =
    state === 'online' && s?.game
      ? s.game.players === 0
        ? `Nobody playing. ${s.game.maxPlayers} slots.`
        : `${s.game.players} of ${s.game.maxPlayers} playing.`
      : state === 'online'
        ? null
        : s?.container?.startedAt && state === 'not-answering'
          ? `Started ${ago(s.container.startedAt, answer.now)}; the game hasn’t answered since.`
          : null;

  const copy = async () => {
    if (!answer.join) return;
    await navigator.clipboard.writeText(answer.join).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <header className="opening">
      <div className={`state${flameOf(state) === 'out' ? ' state--dim' : ''}`}>
        <div className="state__line">
          <Flame kind={flameOf(state)} />
          <div>
            <h1 className="state__headline">{HEADLINE[state](name)}</h1>
            {detail && <p className="state__detail">{detail}</p>}
          </div>
        </div>
        {answer.join && (
          <p className="join">
            <span className="join__label">Join at</span>
            <span className="join__address">{answer.join}</span>
            <button type="button" className="button button--plain" onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </p>
        )}
        <Power answer={answer} onChange={refresh} say={say} />
        {state === 'online' && (
          <section aria-labelledby="on-now">
            <h2 className="block__title" id="on-now">
              On now<span>{players.length}</span>
            </h2>
            {players.length === 0 ? (
              <p className="quiet">Nobody is on.</p>
            ) : (
              <ul className="people">
                {players.map((p) => (
                  <li key={p.name} className="person">
                    <span className="person__name">{p.name}</span>
                    <span className="person__meta">
                      {p.role === 'Admin' ? 'Admin, ' : ''}on for {span(answer.now - p.since)}
                    </span>
                    {p.ping !== null && (
                      <span className={`person__ping${p.link === 'Congested' ? ' person__ping--congested' : ''}`}>
                        <strong>{p.ping} ms</strong>
                        <span>{p.link === 'Congested' ? 'congested' : 'ping'}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {s?.note && <p className="state__note">{s.note}</p>}
      </div>
      <AltarMap altars={s?.world?.altars ?? []} />
    </header>
  );
}

function World({ answer }: { answer: Answer }) {
  const w = answer.snapshot?.world;
  if (!w) {
    return (
      <section className="part" aria-labelledby="world-title">
        <div className="part__head">
          <h2 className="part__title" id="world-title">
            The world
          </h2>
        </div>
        <p className="quiet">The world save hasn’t been read yet. It is read once the server has saved, about a minute after it starts.</p>
      </section>
    );
  }
  const b = w.blocks;
  const built = w.history.filter((p) => p.built !== null);
  return (
    <section className="part" aria-labelledby="world-title">
      <div className="part__head">
        <div>
          <h2 className="part__title" id="world-title">
            {w.name ?? 'The world'}
          </h2>
          <p className="part__lede">
            {w.ageMs === null ? '' : `${span(w.ageMs)} old by the game’s clock. `}Read from the save {ago(w.savedAt, answer.now)}.
          </p>
        </div>
      </div>
      {b && b.since !== null && (
        <p className="built">
          {b.built > 0 ? (
            <>
              <span className="built__figure">{count(b.built)}</span> blocks built since {day(b.since, answer.now)}, not counting the ruins already there.
            </>
          ) : b.built < 0 ? (
            <>
              <span className="built__figure">{count(-b.built)}</span> more blocks taken down than built since {day(b.since, answer.now)}.
            </>
          ) : (
            <>No blocks built since {day(b.since, answer.now)}.</>
          )}
        </p>
      )}
      <ul className="facts">
        <li>
          <strong>{count(w.placed.total)}</strong> objects placed, of {count(w.placed.kinds)} kinds
        </li>
        <li>
          <strong>{w.villagers.length}</strong> villager{w.villagers.length === 1 ? '' : 's'} rescued
        </li>
        <li>
          <strong>{w.altars.length}</strong> Flame Altar{w.altars.length === 1 ? '' : 's'}
        </li>
      </ul>
      <div className="grid">
        <div>
          <h3 className="block__title">Most built</h3>
          {b?.top.length ? (
            <Bars label="The blocks built most" rows={b.top.map((x) => ({ name: x.name, value: x.count, text: count(x.count) }))} />
          ) : (
            <p className="quiet">Blocks count from when Altarwatch first saw each altar’s area, so the ruins already there are left out. Nothing built since.</p>
          )}
        </div>
        <div>
          <h3 className="block__title">Most placed</h3>
          {w.placed.top.length ? <Bars label="The objects placed most" rows={w.placed.top.map((x) => ({ name: x.name, value: x.count, text: count(x.count) }))} /> : <p className="quiet">Nothing placed yet.</p>}
        </div>
        {built.length > 1 && (
          <div>
            <h3 className="block__title">
              Blocks built<span>from the backups</span>
            </h3>
            <TimeChart label="Blocks built over time" times={built.map((p) => p.t)} series={[{ name: 'Built', values: built.map((p) => p.built) }]} format={(v) => count(Math.round(v))} stepped long />
          </div>
        )}
        {w.history.length > 1 && (
          <div>
            <h3 className="block__title">
              Objects placed<span>from the backups</span>
            </h3>
            <TimeChart label="Objects placed over time" times={w.history.map((p) => p.t)} series={[{ name: 'Placed', values: w.history.map((p) => p.placed) }]} format={(v) => count(Math.round(v))} stepped long />
          </div>
        )}
      </div>
      {w.villagers.length > 0 && (
        <div className="grid" style={{ marginTop: 40 }}>
          <div>
            <h3 className="block__title">
              Villagers<span>{w.villagers.length}</span>
            </h3>
            <ul className="rows">
              {w.villagers.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function Running({ answer, range, setRange }: { answer: Answer; range: Range; setRange: (r: Range) => void }) {
  const { points } = answer;
  const times = points.map((p) => p.t);
  const long = range === '7d' || range === '24h';
  const col = (key: keyof Omit<Point, 'ping' | 't'>, divide = 1) => points.map((p) => (p[key] === null ? null : (p[key] as number) / divide));
  const mem = byteScale(Math.max(0, ...points.map((p) => p.mem ?? 0)));
  const net = byteScale(Math.max(0, ...points.flatMap((p) => [p.rx ?? 0, p.tx ?? 0])));
  const cpu = col('cpu');
  const max = answer.snapshot?.game?.maxPlayers ?? answer.snapshot?.settings?.slots ?? 4;
  const names = [...new Set(points.flatMap((p) => Object.keys(p.ping)))].slice(0, 3);
  const ping: Series[] = names.map((name) => ({ name, values: points.map((p) => p.ping[name] ?? null) }));
  const docker = !empty(cpu) || !empty(col('mem'));

  return (
    <section className="part" aria-labelledby="running-title">
      <div className="part__head">
        <div>
          <h2 className="part__title" id="running-title">
            How it’s running
          </h2>
          <p className="part__lede">Over {RANGE_WORDS[range]}, in your time zone.</p>
        </div>
        <div className="range" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
      </div>
      <div className="grid">
        <div>
          <h3 className="block__title">Players</h3>
          <TimeChart label="Players online" times={times} series={[{ name: 'Players', values: col('players') }]} format={(v) => trim(v, 0)} floor={Math.min(max, 4)} stepped long={long} />
        </div>
        <div>
          <h3 className="block__title">
            Tick time<span>ms per tick</span>
          </h3>
          {empty(col('tickAvg')) ? (
            <p className="chart__empty">{ONLY_IN_PLAY}</p>
          ) : (
            <TimeChart
              label="Tick time"
              times={times}
              series={[
                { name: 'Average', values: col('tickAvg') },
                { name: 'Longest', values: col('tickMax') },
              ]}
              format={(v) => `${trim(v)} ms`}
              floor={20}
              long={long}
            />
          )}
        </div>
        {docker ? (
          <>
            <div>
              <h3 className="block__title">
                CPU<span>cores busy</span>
              </h3>
              <TimeChart label="CPU, cores busy" times={times} series={[{ name: 'CPU', values: cpu }]} format={(v) => trim(v)} floor={1} long={long} />
            </div>
            <div>
              <h3 className="block__title">Memory</h3>
              <TimeChart label="Memory" times={times} series={[{ name: 'Memory', values: col('mem', mem.divisor) }]} format={(v) => `${trim(v)} ${mem.unit}`} long={long} />
            </div>
            <div>
              <h3 className="block__title">Network</h3>
              <TimeChart
                label="Network"
                times={times}
                series={[
                  { name: 'In', values: col('rx', net.divisor) },
                  { name: 'Out', values: col('tx', net.divisor) },
                ]}
                format={(v) => `${trim(v)} ${net.unit}/s`}
                long={long}
              />
            </div>
          </>
        ) : (
          <div>
            <h3 className="block__title">CPU, memory and network</h3>
            <p className="chart__empty">Altarwatch reads these from Docker, and can’t see Docker here.</p>
          </div>
        )}
        <div>
          <h3 className="block__title">
            Ping<span>ms, by player</span>
          </h3>
          {ping.length ? <TimeChart label="Each player’s ping" times={times} series={ping} format={(v) => `${trim(v, 0)} ms`} floor={50} long={long} /> : <p className="chart__empty">{ONLY_IN_PLAY}</p>}
        </div>
      </div>
    </section>
  );
}

const EVENT_WORDS: Record<string, (text?: string) => string> = {
  join: (t) => `${t} joined`,
  leave: (t) => `${t} left`,
  online: () => 'Server came up',
  down: (t) => `Server went down${t ? ` (${t.toLowerCase()})` : ''}`,
  action: (t) => t ?? 'Asked',
};

function People({ answer }: { answer: Answer }) {
  const settings = answer.snapshot?.settings;
  const backups = answer.snapshot?.backups;
  return (
    <section className="part" aria-labelledby="people-title">
      <div className="part__head">
        <h2 className="part__title" id="people-title">
          Who plays
        </h2>
      </div>
      <div className="grid grid--three">
        <div>
          <h3 className="block__title">
            Playtime<span>last 7 days</span>
          </h3>
          {answer.playtime.length ? (
            <Bars label="Time on over the last 7 days" rows={answer.playtime.slice(0, 10).map((p) => ({ name: p.name, value: p.minutes, text: minutes(p.minutes) }))} />
          ) : (
            <p className="quiet">Nobody has played since Altarwatch started keeping track.</p>
          )}
        </div>
        <div>
          <h3 className="block__title">Activity</h3>
          {answer.events.length ? (
            <ul className="rows">
              {answer.events.slice(0, 12).map((e) => (
                <li key={`${e.t}-${e.kind}-${e.text ?? ''}`}>
                  <span>{EVENT_WORDS[e.kind]?.(e.text) ?? e.kind}</span>
                  <time dateTime={new Date(e.t).toISOString()}>{when(e.t, answer.now)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="quiet">Nothing yet. Joins, leaves and restarts show here.</p>
          )}
        </div>
        <div>
          <h3 className="block__title">The server</h3>
          <dl className="rows">
            {settings && (
              <>
                <div>
                  <dt>Slots</dt>
                  <dd>{settings.slots}</dd>
                </div>
                <div>
                  <dt>Difficulty</dt>
                  <dd>{settings.preset}</dd>
                </div>
                <div>
                  <dt>Voice chat</dt>
                  <dd>{settings.voice}</dd>
                </div>
                <div>
                  <dt>Text chat</dt>
                  <dd>{settings.textChat ? 'On' : 'Off'}</dd>
                </div>
              </>
            )}
            {answer.snapshot?.game && (
              <div>
                <dt>Version</dt>
                <dd>{answer.snapshot.game.version}</dd>
              </div>
            )}
            {backups && (
              <div>
                <dt>Backups</dt>
                <dd>{backups.newestAt === null ? 'None' : `${backups.count}, newest ${ago(backups.newestAt, answer.now)}`}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </section>
  );
}

/** What to tell the reader about where the figures come from, when it matters. */
function Notice({ answer }: { answer: Answer }) {
  const { source, now } = answer;
  if (source.mode === 'mirror') {
    if (source.lastAt === null) return <p className="notice">This page hasn’t heard from the server yet. It fills in once the server sends its first update.</p>;
    if (now - source.lastAt > STALE_MS) return <p className="notice">The server hasn’t sent an update for {span(now - source.lastAt)}. What follows is how it was at {when(source.lastAt, now)}.</p>;
  }
  if (source.relay?.error) return <p className="notice">The public copy of this page isn’t getting updates: {source.relay.error}</p>;
  return null;
}

export function App() {
  const [range, setRangeState] = useState<Range>(rangeFromUrl);
  const { answer, error, refresh } = useStatus(range);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const s = answer?.snapshot;
    const name = s?.game?.name || s?.world?.name;
    if (name) document.title = `${name}: ${s?.state === 'online' ? `${s.game?.players ?? 0} on` : (s?.state ?? '')}`;
  }, [answer]);

  const setRange = (r: Range) => {
    setRangeState(r);
    const url = new URL(window.location.href);
    url.searchParams.set('range', r);
    window.history.replaceState(null, '', url);
  };

  if (!answer) return <p className="loading">{error ? `Can’t reach Altarwatch: ${error}` : 'Reading the server…'}</p>;

  return (
    <main className="page">
      <Notice answer={answer} />
      {error && <p className="notice">Lost touch with Altarwatch ({error}). Showing the last reading.</p>}
      <Opening answer={answer} refresh={refresh} say={setToast} />
      <World answer={answer} />
      <Running answer={answer} range={range} setRange={setRange} />
      <People answer={answer} />
      <footer className="foot">
        <span>{answer.source.mode === 'mirror' ? 'A copy of the server’s own page, updated every few seconds.' : 'Updated every 5 seconds.'}</span>
        <a href="https://github.com/Kombuchelada/altarwatch">Altarwatch</a>
      </footer>
      <div className="toast-region" aria-live="polite">
        {toast && <p className="toast">{toast}</p>}
      </div>
    </main>
  );
}
