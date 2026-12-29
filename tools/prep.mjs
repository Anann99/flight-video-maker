// trip.json -> everything the video needs: src/generated/routes.json, map tiles and flags in public/.
// Usage: node tools/prep.mjs [path/to/trip.json]   (or TRIP=path; default trip.json, else the bundled example)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const rel = (p) => path.join(root, p);
const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const arg = process.argv[2] ?? process.env.TRIP;
const file = arg ? path.resolve(arg) : fs.existsSync(rel('trip.json')) ? rel('trip.json') : rel('examples/sample-trip.json');

const errors = [];
const warnings = [];
let trip;
try {
  trip = json(file);
} catch (e) {
  console.error(`Could not read ${file}: ${e.message}`);
  process.exit(1);
}
const AIRPORTS = json(rel('data/airports.json'));
const COUNTRIES = json(rel('data/countries.json'));
const PALETTE = ['#FF8A5B', '#5BC8FF', '#FFD25B', '#8DE08A', '#C79BFF', '#FF7FB0', '#5BE0CF', '#FFB15B'];

// ---- airports and countries ---------------------------------------------------------------------
const airports = {};
const countries = {};
const lookup = (code, where) => {
  if (airports[code]) return airports[code];
  const own = trip.airports?.[code];
  const db = AIRPORTS[code];
  if (!own && !db) {
    errors.push(`${where}: unknown airport "${code}". Check the code, or add it under "airports" as { city, country, lat, lon, tz }.`);
    return null;
  }
  const [city, country, lat, lon, tz] = db ?? [];
  const a = { city, country, lat, lon, tz, ...own };
  if (trip.cities?.[code]) a.city = trip.cities[code];
  if (!a.city || !a.country || !Number.isFinite(a.lat) || !Number.isFinite(a.lon)) {
    errors.push(`airports.${code} needs city, country (2 letters), lat and lon.`);
    return null;
  }
  a.country = a.country.toUpperCase();
  if (!COUNTRIES[a.country]) errors.push(`airports.${code}: unknown country "${a.country}" (use the 2-letter ISO code).`);
  else countries[a.country] = { name: trip.countryNames?.[a.country] ?? COUNTRIES[a.country][0], isoNumeric: COUNTRIES[a.country][1] };
  return (airports[code] = a);
};

// ---- flight time ---------------------------------------------------------------------------------
const DEG = Math.PI / 180;
const kmBetween = (a, b) => {
  const h =
    Math.sin(((b.lat - a.lat) * DEG) / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
};
const offsetMin = (utcMs, tz) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(utcMs)
      .map((x) => [x.type, +x.value]),
  );
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - utcMs) / 60000;
};
const toUtc = (date, hhmm, tz) => {
  const local = Date.parse(`${date}T${hhmm}:00Z`);
  let t = local - offsetMin(local, tz) * 60000;
  t = local - offsetMin(t, tz) * 60000; // second pass settles clock-change days
  return t;
};
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;

// ---- legs ------------------------------------------------------------------------------------------
if (!Array.isArray(trip.legs) || !trip.legs.length) {
  console.error('trip.json needs a "legs" list with at least one flight.');
  process.exit(1);
}
const chapterIn = trip.chapters?.length ? trip.chapters : [{ id: 'all', title: 'Every flight' }];
const chapters = chapterIn.map((c, i) => ({ id: String(c.id), title: c.title ?? String(c.id), kicker: c.kicker ?? '', color: c.color ?? PALETTE[i % PALETTE.length] }));
const today = new Date().toISOString().slice(0, 10);
const seen = new Set();
const estimated = [];
const legs = trip.legs.map((l, i) => {
  const where = `leg ${i + 1} (${l.from}-${l.to}, ${l.date})`;
  if (!isDate(l.date)) errors.push(`${where}: date must be YYYY-MM-DD.`);
  const fromCode = String(l.from ?? '').toUpperCase();
  const toCode = String(l.to ?? '').toUpperCase();
  const from = lookup(fromCode, where);
  const to = lookup(toCode, where);
  if (fromCode === toCode) errors.push(`${where}: departure and arrival are the same airport.`);
  const chapter = l.chapter != null ? String(l.chapter) : chapters.length === 1 ? chapters[0].id : null;
  if (!chapters.some((c) => c.id === chapter)) errors.push(`${where}: chapter "${l.chapter}" is not in "chapters".`);
  const prev = trip.legs[i - 1];
  if (prev && l.date < prev.date) errors.push(`${where}: legs must be in date order.`);
  const key = [l.date, fromCode, toCode, l.dep ?? ''].join();
  if (seen.has(key)) warnings.push(`${where}: looks like a duplicate.`);
  seen.add(key);
  if (!from || !to || !isDate(l.date)) return null;

  const km = l.km ?? kmBetween(from, to);
  const guess = 35 + km / 13;
  let minutes = l.minutes;
  if (minutes == null && l.dep && l.arr) {
    if (!TIME.test(l.dep) || !TIME.test(l.arr)) errors.push(`${where}: times must be 24-hour HH:MM (use "arrDate" for a next-day arrival).`);
    else if (!from.tz || !to.tz) warnings.push(`${where}: no time zone for a custom airport, so its flight time is an estimate.`);
    else {
      const dep = toUtc(l.date, l.dep, from.tz);
      const days = l.arrDate ? [l.arrDate] : [-1, 0, 1, 2].map((n) => addDays(l.date, n));
      const opts = days.map((d) => (toUtc(d, l.arr, to.tz) - dep) / 60000);
      minutes = opts.reduce((a, b) => (Math.abs(b - guess) < Math.abs(a - guess) ? b : a));
      if (minutes < guess * 0.6 || minutes > guess * 1.8 + 45)
        warnings.push(`${where}: works out at ${Math.floor(minutes / 60)}h ${Math.round(minutes % 60)}m, but about ${Math.floor(guess / 60)}h ${Math.round(guess % 60)}m is normal for ${Math.round(km)} km. Re-read the times, airports and dates on the ticket.`);
      if (minutes <= 0) errors.push(`${where}: arrives before it departs.`);
    }
  }
  if (minutes == null) {
    minutes = guess;
    estimated.push(i + 1);
  }
  return {
    chapter,
    date: l.date,
    ...(l.dateLabel ? { dateLabel: l.dateLabel } : {}),
    from: fromCode,
    to: toCode,
    airline: l.airline ?? '',
    flight: l.flight ?? '',
    km: Math.round(km),
    minutes: Math.round(minutes),
    status: l.status ?? (l.date > today ? 'booked' : 'flown'),
  };
});
for (const c of chapters) if (!trip.legs.some((l) => String(l.chapter ?? chapters[0].id) === c.id)) warnings.push(`chapter "${c.id}" has no flights, so it is left out.`);
const order = legs.filter(Boolean).map((l) => l.chapter).filter((c, i, a) => c !== a[i - 1]);
if (new Set(order).size !== order.length) warnings.push('a chapter is split up by another one. Keep the legs of a chapter together.');

if (errors.length) {
  console.error(`\n${path.basename(file)} has problems:\n` + errors.map((e) => `  x ${e}`).join('\n') + (warnings.length ? '\n' + warnings.map((w) => `  ! ${w}`).join('\n') : ''));
  process.exit(1);
}

const years = [...new Set(legs.map((l) => l.date.slice(0, 4)))];
const year = String(trip.year ?? (years.length > 1 ? `${years[0]}–${years.at(-1)}` : years[0]));

// ---- map tiles: 30 degree squares at full resolution around the airports ----------------------------
const TILE = 30;
const PAD = 0.5;
const PPD = 60;
const COLS = 360 / TILE;
const ROWS = 180 / TILE;
const need = new Set();
const cover = (lat, lon) => {
  const reach = Math.min(20, 9 / Math.max(0.3, Math.cos(lat * DEG)));
  for (const dLat of [-5, 0, 6, 12])
    for (const dLon of [-reach, 0, reach]) {
      const r = Math.min(ROWS - 1, Math.max(0, Math.floor((90 - (lat + dLat)) / TILE)));
      const c = (Math.floor((lon + dLon + 180) / TILE) + COLS) % COLS;
      need.add(r * COLS + c);
    }
};
for (const a of Object.values(airports)) cover(a.lat, a.lon);
const tiles = [...need].sort((a, b) => a - b);
const tilePx = (TILE + 2 * PAD) * (tiles.length <= 16 ? 60 : tiles.length <= 32 ? 40 : 30);

const mapDir = rel('public/map');
const flagDir = rel('public/flags');
fs.mkdirSync(mapDir, { recursive: true });
fs.rmSync(flagDir, { recursive: true, force: true });
fs.mkdirSync(flagDir, { recursive: true });
const SRC = rel('assets/map/world_21600.jpg');
const missing = tiles.filter((t) => !fs.existsSync(path.join(mapDir, `t${t}_${tilePx}.jpg`)));
const jobs = missing.map((t) => async () => {
  const full = (TILE + 2 * PAD) * PPD;
  const pad = PAD * PPD;
  const W = 360 * PPD;
  const H = 180 * PPD;
  const x = (t % COLS) * TILE * PPD - pad;
  const y = Math.floor(t / COLS) * TILE * PPD - pad;
  const top = Math.max(0, y);
  const height = Math.min(H, y + full) - top;
  // a tile that crosses the date line is stitched from both edges of the map
  const spans = x < 0 ? [[W + x, -x, 0], [0, full + x, -x]] : x + full > W ? [[x, W - x, 0], [0, x + full - W, W - x]] : [[x, full, 0]];
  const parts = await Promise.all(
    spans.map(async ([left, width, at]) => ({ input: await sharp(SRC).extract({ left, top, width, height }).png({ compressionLevel: 0 }).toBuffer(), left: at, top: top - y })),
  );
  const tile = await sharp({ create: { width: full, height: full, channels: 3, background: '#e8eef2' } }).composite(parts).png({ compressionLevel: 0 }).toBuffer();
  await sharp(tile).resize(tilePx, tilePx).jpeg({ quality: 90 }).toFile(path.join(mapDir, `t${t}_${tilePx}.jpg`));
});
const base = path.join(mapDir, 'base_4096.jpg');
if (!fs.existsSync(base)) jobs.push(() => sharp(SRC).resize(4096, 2048).jpeg({ quality: 90 }).toFile(base));
if (jobs.length) console.log(`Cutting ${jobs.length} map pieces (first run for these places)...`);
const worker = async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) await j();
};
await Promise.all([worker(), worker(), worker()]);
for (const c of Object.keys(countries)) fs.copyFileSync(rel(`node_modules/flag-icons/flags/4x3/${c.toLowerCase()}.svg`), path.join(flagDir, `${c.toLowerCase()}.svg`));

const used = Object.fromEntries(Object.entries(airports).map(([k, a]) => [k, { city: a.city, country: a.country, lat: a.lat, lon: a.lon }]));
fs.mkdirSync(rel('src/generated'), { recursive: true });
fs.writeFileSync(
  rel('src/generated/routes.json'),
  JSON.stringify(
    { year, title: trip.title ?? `${year} in the air`, hook: trip.hook ?? `How far did I fly\nin ${year}?`, airports: used, countries, chapters: chapters.filter((c) => legs.some((l) => l.chapter === c.id)), legs, map: { tiles, tilePx, tileDeg: TILE, padDeg: PAD } },
    null,
    2,
  ),
);

// ---- report -----------------------------------------------------------------------------------------
console.log(`\n${path.relative(process.cwd(), file) || file}  "${year}"\n`);
let last = null;
legs.forEach((l, i) => {
  if (l.chapter !== last) console.log(`  [${chapters.find((c) => c.id === l.chapter).title}]`);
  last = l.chapter;
  const hop = i > 0 && legs[i - 1].to !== l.from ? `   (starts away from ${legs[i - 1].to}: shown as a ground hop)` : '';
  console.log(
    `  ${String(i + 1).padStart(3)}. ${l.date}  ${l.from} ${airports[l.from].city} -> ${l.to} ${airports[l.to].city}  ${[l.airline, l.flight].filter(Boolean).join(' ')}  ${l.km} km, ${Math.floor(l.minutes / 60)}h ${String(l.minutes % 60).padStart(2, '0')}m${estimated.includes(i + 1) ? ' (est.)' : ''}${l.status === 'booked' ? '  BOOKED' : ''}${hop}`,
  );
});
const min = legs.reduce((a, l) => a + l.minutes, 0);
console.log(`\n  ${legs.length} flights, ${legs.reduce((a, l) => a + l.km, 0).toLocaleString('en-US')} km, ${Math.floor(min / 60)}h ${min % 60}m, ${Object.keys(airports).length} airports, ${Object.keys(countries).length} countries`);
if (estimated.length) console.log(`  Flight time is estimated for leg ${estimated.join(', ')} (no dep/arr times given).`);
if (warnings.length) console.log('\n' + warnings.map((w) => `  ! ${w}`).join('\n'));
