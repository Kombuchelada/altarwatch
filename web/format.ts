// The page's figures in words: sizes, rates, spans, times.

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** "1.2 GB", "340 MB": powers of 1024, one decimal under 10. */
export function bytes(value: number): string {
  let v = value;
  let unit = 0;
  while (Math.abs(v) >= 1024 && unit < UNITS.length - 1) {
    v /= 1024;
    unit++;
  }
  return `${v < 10 && unit > 0 ? v.toFixed(1) : Math.round(v)} ${UNITS[unit]}`;
}

/** A unit for a series of byte amounts by its largest: its divisor and name. */
export function byteScale(max: number): { divisor: number; unit: string } {
  const unit = max >= 1024 ** 3 ? 3 : max >= 1024 ** 2 ? 2 : max >= 1024 ? 1 : 0;
  return { divisor: 1024 ** unit, unit: UNITS[unit]! };
}

/** "3 h 12 min", "2 d 4 h", "45 s". */
export function span(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** "4 min ago", "just now". */
export const ago = (t: number, now: number) => (now - t < 10_000 ? 'just now' : `${span(now - t)} ago`);

/** "2 h 5 min" of playtime from minutes. */
export const minutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

/** A figure trimmed to `places` decimals without trailing zeros: 2.5, 3, 0.25. */
export const trim = (value: number, places = 1) => String(Number(value.toFixed(places)));

// Times of day in the viewer's own zone, named ("8:15 PM PST"): players read
// the page from more than one zone.
const zoneName = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const dateTimeFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('en-CA');

/** The viewer's zone at `t` as a short name: "EST", "PDT", "GMT+1". */
export const zoneOf = (t: number) => zoneName.formatToParts(t).find((p) => p.type === 'timeZoneName')?.value ?? '';

/** The time alone on the viewer's day of `now`, else the date and time, with the zone. */
export const when = (t: number, now: number) =>
  `${(dayFormat.format(t) === dayFormat.format(now) ? timeFormat : dateTimeFormat).format(t)} ${zoneOf(t)}`;

/** "54,303". */
export const count = (n: number) => n.toLocaleString('en-US');

/** "Dec 2": a day, without the year unless it isn't this one. */
const dayOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const dayYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const day = (t: number, now: number) => (new Date(t).getFullYear() === new Date(now).getFullYear() ? dayOnly : dayYear).format(t);
