// Builds the whole film's timing from routes.json, which tools/prep.mjs writes from trip.json.
import routes from '../generated/routes.json';
import { V3, angle, bearing, clamp, mul, slerp, smooth, smoother, vec } from './geo';

export type Airport = { code: string; city: string; country: string; v: V3 };
export type Country = { code: string; name: string; iso: string | null };
export type Chapter = {
  id: string;
  title: string;
  kicker: string;
  color: string;
  idx: number;
  firstLeg: number;
  lastLeg: number;
  titleIn: number;
  titleOut: number;
};
export type Leg = {
  i: number;
  from: Airport;
  to: Airport;
  day: string;
  month: string;
  airline: string;
  flight: string;
  status: string;
  chapter: Chapter;
  theta: number;
  km: number;
  kind: 'long' | 'short' | 'repeat';
  pairCount: number;
  altH: number;
  start: number;
  end: number;
  newCountry: Country | null;
  /** how many countries have been visited once this leg lands */
  countryNo: number;
  newAirport: boolean;
  kmBefore: number;
  bearingMid: number;
  minutes: number;
  /** true when this leg starts somewhere other than where the last one landed (a ground hop) */
  transfer: boolean;
  gapBefore: number;
};

type RouteLeg = {
  chapter: string;
  date: string;
  dateLabel?: string;
  from: string;
  to: string;
  airline: string;
  flight: string;
  km: number;
  minutes: number;
  status: string;
};
type RoutesFile = {
  year: string;
  title: string;
  hook: string;
  airports: Record<string, { city: string; country: string; lat: number; lon: number }>;
  countries: Record<string, { name: string; isoNumeric: string | null }>;
  chapters: { id: string; title: string; kicker: string; color: string }[];
  legs: RouteLeg[];
  map: { tiles: number[]; tilePx: number; tileDeg: number; padDeg: number };
};
const R = routes as unknown as RoutesFile;

export const YEAR = R.year;
export const TITLE = R.title;
export const HOOK = R.hook;
export const MAP = R.map;

// ---- timing (frames @ 30 fps) ----------------------------------------------------------
export const T = {
  diveStart: 62,
  diveEnd: 104,
  firstLeg: 108,
  chapterGap: 16,
  transferGap: 22,
  dur: { long: 54, short: 30, repeat: 22 },
  recapIn: 36,
  recapHold: 44,
  endLen: 96,
};
const LONG_RAD = 0.4;
/** A hop over ground this long (radians) gets extra time for the camera to travel. */
const FAR_HOP = 0.5;

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const airports: Record<string, Airport> = {};
for (const [code, a] of Object.entries(R.airports)) {
  airports[code] = { code, city: a.city, country: a.country, v: vec(a.lat, a.lon) };
}
export const AIRPORTS = airports;
export const COUNTRIES: Record<string, Country> = {};
for (const [code, c] of Object.entries(R.countries)) {
  COUNTRIES[code] = { code, name: c.name, iso: c.isoNumeric };
}

export const CHAPTERS: Chapter[] = R.chapters.map((c, idx) => ({
  ...c,
  idx,
  firstLeg: -1,
  lastLeg: -1,
  titleIn: 0,
  titleOut: 0,
}));

// Many flights play faster and a few play slower, so the film stays between about 12 and 60 seconds.
const kindOf = (theta: number, repeat: boolean): Leg['kind'] => (theta > LONG_RAD ? 'long' : repeat ? 'repeat' : 'short');
const PACE = (() => {
  const seen = new Set<string>();
  const total = R.legs.reduce((a, l) => {
    const key = [l.from, l.to].sort().join('-');
    const kind = kindOf(angle(airports[l.from].v, airports[l.to].v), seen.has(key));
    seen.add(key);
    return a + T.dur[kind];
  }, 0);
  return clamp(total > 900 ? 900 / total : total < 200 ? 200 / total : 1, 0.5, 1.6);
})();

const pairSeen: Record<string, number> = {};
const seenCountries = new Set<string>();
const seenAirports = new Set<string>();
let f = T.firstLeg;
let kmRun = 0;
let landedInNew = false;

export const LEGS: Leg[] = R.legs.map((l, i) => {
  const from = airports[l.from];
  const to = airports[l.to];
  const chapter = CHAPTERS.find((c) => c.id === l.chapter) ?? CHAPTERS[0];
  if (i === 0) {
    seenCountries.add(from.country);
    seenAirports.add(from.code);
  }
  const theta = angle(from.v, to.v);
  const key = [l.from, l.to].sort().join('-');
  const pairCount = pairSeen[key] ?? 0;
  pairSeen[key] = pairCount + 1;
  const kind = kindOf(theta, pairCount > 0);
  const prev = i > 0 ? R.legs[i - 1] : null;
  const transfer = !!prev && prev.to !== l.from;
  let gapBefore = 0;
  // a chapter title waits until the last country name has cleared
  if (prev && prev.chapter !== l.chapter) gapBefore = landedInNew ? 34 : T.chapterGap;
  if (transfer) gapBefore = Math.max(gapBefore, angle(airports[prev.to].v, from.v) > FAR_HOP ? 44 : T.transferGap);
  f += gapBefore;
  const start = f;
  const end = start + Math.round(T.dur[kind] * PACE);
  f = end;
  if (chapter.firstLeg < 0) chapter.firstLeg = i;
  chapter.lastLeg = i;
  seenCountries.add(from.country); // reached over ground, if new
  const newCountry = seenCountries.has(to.country) ? null : COUNTRIES[to.country] ?? null;
  landedInNew = !!newCountry;
  seenCountries.add(to.country);
  const countryNo = seenCountries.size;
  const newAirport = !seenAirports.has(to.code);
  seenAirports.add(to.code);
  const km = l.km;
  const kmBefore = kmRun;
  kmRun += km;
  const [, mm, dd] = l.date.split('-');
  return {
    i,
    from,
    to,
    day: l.dateLabel ? '' : String(Number(dd)),
    month: l.dateLabel ? l.dateLabel.toUpperCase() : MON[Number(mm) - 1],
    airline: l.airline,
    flight: l.flight,
    status: l.status,
    chapter,
    theta,
    km,
    kind,
    pairCount,
    altH: (0.012 + 0.16 * theta) * (1 + 0.2 * (pairCount % 6)),
    start,
    end,
    newCountry,
    countryNo,
    newAirport,
    kmBefore,
    bearingMid: bearing(slerp(from.v, to.v, 0.5), to.v),
    minutes: l.minutes,
    transfer,
    gapBefore,
  };
});

export const LEGS_END = f;
export const RECAP_START = LEGS_END;
export const END_START = RECAP_START + T.recapIn + T.recapHold;
export const DURATION = END_START + T.endLen;

CHAPTERS.forEach((c) => {
  if (c.firstLeg < 0) return;
  const s = LEGS[c.firstLeg].start;
  const first = LEGS[c.firstLeg];
  const prevNew = c.firstLeg > 0 && LEGS[c.firstLeg - 1].newCountry;
  c.titleIn = c.firstLeg === 0 ? T.diveEnd - 22 : s - first.gapBefore + (prevNew ? 24 : 1);
  c.titleOut = c.firstLeg === 0 ? s + 34 : s + 30;
  if (first.newCountry) c.titleOut = Math.min(c.titleOut, first.end - 20);
});

// ---- totals ---------------------------------------------------------------------------
const allAirports = new Set<string>();
const allCountries = new Set<string>();
LEGS.forEach((l) => {
  allAirports.add(l.from.code);
  allAirports.add(l.to.code);
  allCountries.add(l.from.country);
  allCountries.add(l.to.country);
});
export const TOTALS = {
  flights: LEGS.length,
  km: Math.round(kmRun),
  minutes: Math.round(LEGS.reduce((a, l) => a + l.minutes, 0)),
  airports: allAirports.size,
  countries: allCountries.size,
};
export const VISITED_COUNTRIES = [...allCountries].map((c) => COUNTRIES[c]).filter(Boolean);
export const EARTH_KM = 40075;

// ---- per-frame helpers ----------------------------------------------------------------
/** Plane progress along a leg's great circle (0..1) at frame. */
export const legProgress = (leg: Leg, frame: number) => {
  const u = clamp((frame - leg.start) / (leg.end - leg.start), 0, 1);
  if (leg.kind === 'long') return 0.15 * u + 0.85 * smoother(u);
  return 0.45 * u + 0.55 * smooth(u);
};

/** 3D point on a leg's arc (with altitude) at progress s. */
export const arcPoint = (leg: Leg, s: number): V3 =>
  mul(slerp(leg.from.v, leg.to.v, s), 1 + leg.altH * Math.sin(Math.PI * s));

export const activeLegIndex = (frame: number) => {
  let idx = -1;
  for (const l of LEGS) if (frame >= l.start) idx = l.i;
  return idx;
};

export const statsAt = (frame: number) => {
  let flights = 0;
  let km = 0;
  const countries = new Set<string>();
  const ap = new Set<string>();
  if (frame >= T.diveEnd - 10 && LEGS[0]) {
    countries.add(LEGS[0].from.country);
    ap.add(LEGS[0].from.code);
  }
  for (const l of LEGS) {
    if (frame < l.start) break;
    flights++;
    ap.add(l.from.code);
    countries.add(l.from.country);
    const s = legProgress(l, frame);
    km += l.km * s;
    if (frame >= l.end) {
      countries.add(l.to.country);
      ap.add(l.to.code);
    }
  }
  return { flights, km, countries: countries.size, airports: ap.size };
};

/** Frame at which the plane belongs to this leg: mid-way through a ground hop, else the leg start. */
export const legSwitchFrame = (l: Leg) => (l.transfer && l.i > 0 ? Math.round((LEGS[l.i - 1].end + l.start) / 2) : l.start);

/** Plane visibility through ground hops: fade out where the last flight landed, fade in where the next one leaves. */
export const transferFade = (frame: number) => {
  for (const n of LEGS) {
    if (!n.transfer || n.i === 0) continue;
    const pEnd = LEGS[n.i - 1].end;
    if (frame < pEnd || frame > n.start) continue;
    const mid = legSwitchFrame(n);
    if (frame < mid) return 1 - smooth((frame - pEnd - 1) / Math.max(1, mid - 2 - pEnd - 1));
    return smooth((frame - mid - 2) / Math.max(1, n.start - 1 - mid - 2));
  }
  return 1;
};
