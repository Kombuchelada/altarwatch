// The Flame Altars where they stand: each one's build area drawn to scale at
// its place in the world (from the save), north up, as a light in the fog,
// with a kilometre grid. The smallest areas are drawn a little larger than
// they are, so they can still be seen; the caption says so when that happens.

import { useState } from 'react';
import type { Altar } from '../server/types.ts';
import { count } from './format.ts';

const KM = 1000;
/** Short of this share of the view's width, a square is drawn at this share instead. */
const MIN_SHARE = 0.014;

/** "2 at 160 m, 5 at 40 m": the altars by the width of their area. */
export function altarSizes(altars: Altar[]): string {
  const by = new Map<number, number>();
  for (const a of altars) by.set(a.size, (by.get(a.size) ?? 0) + 1);
  return [...by]
    .toSorted((a, b) => b[0] - a[0])
    .map(([size, n]) => `${n} at ${size} m`)
    .join(', ');
}

const label = (a: Altar) => `Flame Altar, ${a.size} m across, at ${count(a.x)} east, ${count(a.z)} north`;

export function AltarMap({ altars }: { altars: Altar[] }) {
  const [focus, setFocus] = useState<number | null>(null);

  if (!altars.length) {
    return (
      <figure className="map">
        <p className="map__empty">No Flame Altars yet. Each one placed in the world shows here, where it stands.</p>
      </figure>
    );
  }

  // The view: every area with a margin, at least 2 km across, between square and 16:10.
  const x0 = Math.min(...altars.map((a) => a.x - a.size / 2));
  const x1 = Math.max(...altars.map((a) => a.x + a.size / 2));
  const z0 = Math.min(...altars.map((a) => a.z - a.size / 2));
  const z1 = Math.max(...altars.map((a) => a.z + a.size / 2));
  let width = Math.max(x1 - x0, 2 * KM) * 1.16;
  let height = Math.max(z1 - z0, 2 * KM) * 1.16;
  if (width / height > 1.6) height = width / 1.6;
  if (width / height < 1) width = height;
  const left = (x0 + x1) / 2 - width / 2;
  const north = (z0 + z1) / 2 + height / 2;
  const sx = (x: number) => x - left;
  const sy = (z: number) => north - z;
  const least = width * MIN_SHARE;
  const enlarged = altars.some((a) => a.size < least);

  const lines: { d: string; key: string }[] = [];
  for (let k = Math.ceil(left / KM) * KM; k < left + width; k += KM) lines.push({ key: `x${k}`, d: `M${sx(k)} 0V${height}` });
  for (let k = Math.ceil((north - height) / KM) * KM; k < north; k += KM) lines.push({ key: `z${k}`, d: `M0 ${sy(k)}H${width}` });

  const shown = focus === null ? null : altars[focus];

  return (
    <figure className="map">
      <div className="map__plot">
        <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Map of the Flame Altars, north up">
          <defs>
            <radialGradient id="altar-glow">
              <stop offset="0%" className="map__glow-core" />
              <stop offset="35%" className="map__glow-mid" />
              <stop offset="100%" className="map__glow-edge" />
            </radialGradient>
          </defs>
          <g aria-hidden="true">
            {lines.map(({ key, d }) => (
              <path key={key} className="map__grid" d={d} />
            ))}
          </g>
          <g aria-hidden="true">
            {altars.map((a) => (
              <circle key={a.id} cx={sx(a.x)} cy={sy(a.z)} r={Math.max(a.size, least) * 2.2 + width * 0.03} fill="url(#altar-glow)" />
            ))}
          </g>
          {altars.map((a, i) => {
            const side = Math.max(a.size, least);
            return (
              <g key={a.id}>
                <rect className={`map__altar${focus === i ? ' map__altar--focus' : ''}`} x={sx(a.x) - side / 2} y={sy(a.z) - side / 2} width={side} height={side} rx={side * 0.08} />
                <rect
                  className="map__hit"
                  x={sx(a.x) - side / 2 - least}
                  y={sy(a.z) - side / 2 - least}
                  width={side + 2 * least}
                  height={side + 2 * least}
                  tabIndex={0}
                  role="img"
                  aria-label={label(a)}
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(null)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(null)}
                />
              </g>
            );
          })}
        </svg>
        {shown && (
          <div className="map__tip" style={{ left: `${(sx(shown.x) / width) * 100}%`, top: `${((sy(shown.z) - Math.max(shown.size, least) / 2) / height) * 100}%` }}>
            {shown.size} m altar
          </div>
        )}
      </div>
      <div className="map__ruler" aria-hidden="true">
        <span style={{ width: `${(KM / width) * 100}%` }} />
        1 km
      </div>
      <figcaption className="map__caption">
        <span>
          <strong>
            {altars.length} Flame Altar{altars.length === 1 ? '' : 's'}
          </strong>
          , {altarSizes(altars)}
        </span>
        <span>{enlarged ? 'To scale, north up; the smallest enlarged to be seen' : 'To scale, north up'}</span>
      </figcaption>
    </figure>
  );
}
