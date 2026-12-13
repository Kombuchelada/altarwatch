// The charts, hand-drawn in SVG. A series is never told apart by its hue: the
// first is solid with a disc, the second dashed with a square, the third
// dotted with a diamond, and a chart with more than one has a legend that
// draws them. A gap in the data (the server or Altarwatch down) is a break in
// the line, never a line drawn to zero.
//
//   TimeChart   one to three series over time, one scale, a crosshair and a
//               tooltip on hover, tap and the arrow keys, and its figures as a
//               table on demand
//   Bars        a few named amounts, each printed at its bar's end

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { zoneOf } from './format.ts';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A scale from 0 to a round top at or above `max`: steps of 1, 2, 2.5 or 5 times a power of ten, fractions too. */
export function niceTicks(max: number, floor = 0): number[] {
  const top = Math.max(max, floor, 1e-9);
  const rough = top / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((s) => s * power >= rough) ?? 10) * power;
  const count = Math.max(1, Math.ceil(top / step - 1e-9));
  return Array.from({ length: count + 1 }, (_, i) => Number((i * step).toPrecision(6)));
}

export type LineStyle = 1 | 2 | 3;

const latest = (values: (number | null)[]) => values.findLast((v) => v !== null) ?? null;

export type Series = { name: string; values: (number | null)[] };

const HEIGHT = 168;
const TOP = 12;
const BOTTOM = 22;
const RIGHT = 8;

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const dayClock = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

/** A point's time in its tooltip and table: the clock, with the day for spans past a day, and the zone. */
export const timeOf = (t: number, long: boolean) => `${(long ? dayClock : clock).format(t)} ${zoneOf(t)}`;

function Marker({ style, x, y, size = 4 }: { style: LineStyle; x: number; y: number; size?: number }) {
  const className = `chart__marker chart__marker--${style}`;
  if (style === 1) return <circle className={className} cx={x} cy={y} r={size} />;
  if (style === 2) return <rect className={className} x={x - size} y={y - size} width={size * 2} height={size * 2} rx="1" />;
  return <path className={className} d={`M${x} ${y - size - 1}l${size + 1} ${size + 1}l${-size - 1} ${size + 1}l${-size - 1} ${-size - 1}z`} />;
}

function LineKey({ style }: { style: LineStyle }) {
  return (
    <svg width="30" height="12" aria-hidden="true">
      <line className={`chart__line chart__line--${style}`} x1="1" x2="29" y1="6" y2="6" />
      <Marker style={style} x={15} y={6} size={3.5} />
    </svg>
  );
}

/** A path through the values, broken at every null; `stepped` holds each value until the next. */
function pathOf(values: (number | null)[], x: (i: number) => number, y: (v: number) => number, stepped: boolean): string {
  let d = '';
  let drawing = false;
  values.forEach((value, i) => {
    if (value === null) {
      drawing = false;
      return;
    }
    const px = x(i).toFixed(1);
    const py = y(value).toFixed(1);
    if (!drawing) d += `M${px} ${py}`;
    else if (stepped) d += `H${px}V${py}`;
    else d += `L${px} ${py}`;
    drawing = true;
  });
  return d;
}

export type TimeChartProps = {
  /** The chart's name, for its figure and the screen reader. */
  label: string;
  times: number[];
  series: Series[];
  /** A value as the axis and the tooltip print it ('2.1 GB', '84 ms'). */
  format: (value: number) => string;
  /** The scale's top is at least this (16 players, 100 %). */
  floor?: number;
  /** Each value held until the next (a count, as players). */
  stepped?: boolean;
  /** Whether the span is longer than a day: the times carry the weekday. */
  long: boolean;
};

export function TimeChart({ label, times, series, format, floor = 0, stepped = false, long }: TimeChartProps) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const last = times.length - 1;

  useEffect(() => {
    if (active === null) return;
    const outside = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [active, ref]);

  const max = Math.max(0, ...series.flatMap(({ values }) => values.filter((v) => v !== null)));
  const ticks = niceTicks(max, floor);
  const top = ticks.at(-1)!;
  const tickLabels = ticks.map((t) => format(t));
  const left = Math.max(...tickLabels.map((t) => t.length * 6.2)) + 12;
  const plotWidth = Math.max(0, width - left - RIGHT);
  const x = (i: number) => left + (last > 0 ? (i / last) * plotWidth : plotWidth);
  const y = (value: number) => HEIGHT - BOTTOM - (value / top) * (HEIGHT - TOP - BOTTOM);
  const at = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(last, Math.max(0, Math.round(((event.clientX - box.left - left) / Math.max(plotWidth, 1)) * last)));
  };
  const step = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, (active ?? last) + by)));
  };

  // About five times along the axis, on the step's own round marks.
  const axis: { x: number; text: string }[] = [];
  if (last > 0) {
    const every = Math.max(1, Math.round(last / 5));
    for (let i = last; i >= 0; i -= every) {
      const text = long ? weekday.format(times[i]!) : clock.format(times[i]!).replace(/ [AP]M$/, '');
      axis.unshift({ x: x(i), text });
    }
  }
  const shownAxis = axis.filter((a, i) => a.x - (a.text.length * 6.2) / 2 >= left - 4 && (i === 0 || a.x - axis[i - 1]!.x > 44));

  const valueText = (value: number | null) => (value === null ? 'no reading' : format(value));
  const summary = `${label}. ${series.map(({ name, values }) => `${name}: ${valueText(latest(values))}`).join(', ')}.`;
  const shown = active ?? null;

  return (
    <figure className="chart">
      {series.length > 1 && (
        <figcaption className="chart__legend">
          {series.map(({ name }, i) => (
            <span key={name} className="chart__key">
              <LineKey style={(i + 1) as LineStyle} />
              {name}
            </span>
          ))}
        </figcaption>
      )}
      <div className="chart__plot" ref={ref}>
        {width > 0 && last >= 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={shown === null ? summary : `${timeOf(times[shown]!, long)}. ${series.map(({ name, values }) => `${name}: ${valueText(values[shown] ?? null)}`).join(', ')}.`}
            tabIndex={0}
            className="chart__svg"
            onPointerMove={(event) => setActive(at(event))}
            onPointerDown={(event) => setActive(at(event))}
            onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}
            onKeyDown={step}
            onBlur={() => setActive(null)}
          >
            <g aria-hidden="true">
              {ticks.map((tick, i) => (
                <g key={tick}>
                  <line className={tick === 0 ? 'chart__axis' : 'chart__grid'} x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
                  <text className="chart__tick" x={left - 6} y={y(tick) + 4} textAnchor="end">
                    {tickLabels[i]}
                  </text>
                </g>
              ))}
              {shownAxis.map(({ x: ax, text }) => (
                <text key={ax} className="chart__tick" x={Math.min(ax, width - RIGHT - (text.length * 6.2) / 2)} y={HEIGHT - 6} textAnchor="middle">
                  {text}
                </text>
              ))}
            </g>
            {shown !== null && <line className="chart__cross" x1={x(shown)} x2={x(shown)} y1={TOP - 4} y2={HEIGHT - BOTTOM} />}
            {series.map(({ name, values }, i) => {
              const style = (i + 1) as LineStyle;
              const markAt = shown ?? values.findLastIndex((v) => v !== null);
              const markValue = markAt >= 0 ? (values[markAt] ?? null) : null;
              return (
                <g key={name}>
                  <path className={`chart__line chart__line--${style}`} d={pathOf(values, x, y, stepped)} />
                  {markValue !== null && <Marker style={style} x={x(markAt)} y={y(markValue)} />}
                </g>
              );
            })}
          </svg>
        )}
        {shown !== null && times[shown] !== undefined && (
          <div className="chart__tip" style={{ left: Math.min(Math.max(x(shown), 80), Math.max(80, width - 80)) }}>
            {series.map(({ name, values }, i) => (
              <span key={name}>
                {series.length > 1 && <LineKey style={(i + 1) as LineStyle} />}
                <b>{valueText(values[shown] ?? null)}</b>
                {series.length > 1 && ` ${name.toLowerCase()}`}
              </span>
            ))}
            <span>{timeOf(times[shown], long)}</span>
          </div>
        )}
      </div>
      <details className="table" onToggle={(event) => setTable(event.currentTarget.open)}>
        <summary>Show as a table</summary>
        {table && (
          <div className="table__scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  {series.map(({ name }) => (
                    <th key={name} scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {times
                  .map((t, i) => (
                    <tr key={t}>
                      <td>{timeOf(t, long)}</td>
                      {series.map(({ name, values }) => (
                        <td key={name}>{values[i] === null || values[i] === undefined ? '—' : format(values[i])}</td>
                      ))}
                    </tr>
                  ))
                  .toReversed()}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </figure>
  );
}

/** A few named amounts as bars from one edge, each with its figure at the end. */
export function Bars({ label, rows }: { label: string; rows: { name: string; value: number; text: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars" aria-label={label}>
      {rows.map(({ name, value, text }) => (
        <li key={name} className="bar">
          <span className="bar__name">{name}</span>
          <span className="bar__value">{text}</span>
          <span className="bar__track" aria-hidden="true">
            <span className="bar__fill" style={{ width: `${Math.max(1, (value / max) * 100)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
