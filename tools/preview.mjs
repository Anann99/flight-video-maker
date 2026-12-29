// Quick look before the full render: key moments of the film on one or more contact sheets.
// Usage: npm run preview            (automatic key frames)
//        npm run preview -- 40,200  (frames of your choice, 30 per second)
import fs from 'node:fs';
import path from 'node:path';
import { loadFilm, prep, renderStills, root, sheet } from './lib.mjs';

prep();
const film = await loadFilm();
const { LEGS, RECAP_START, END_START, DURATION } = film;
const auto = [{ frame: 36, label: 'opening' }, { frame: 92, label: 'dive' }];
const step = Math.max(1, Math.ceil(LEGS.length / 14)); // long lists: look at every nth flight
LEGS.forEach((l, i) => {
  if (i % step && i !== LEGS.length - 1) return;
  auto.push({ frame: Math.round((l.start + l.end) / 2), label: `${l.from.code}-${l.to.code}` });
  if (l.newCountry) auto.push({ frame: l.end + 6, label: l.newCountry.name });
});
auto.push({ frame: RECAP_START + 60, label: 'recap' }, { frame: END_START + 30, label: 'end card in' }, { frame: DURATION - 6, label: 'end card' });
const asked = process.argv[2]?.split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < DURATION);
const dir = path.join(root, 'out/preview');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const shots = (asked?.length ? asked.map((frame) => ({ frame, label: '' })) : auto).map((s) => ({ ...s, output: path.join(dir, `f${String(s.frame).padStart(4, '0')}.jpg`) }));
await renderStills(shots, { scale: 0.5 });
for (let i = 0; i < shots.length; i += 18) {
  const out = path.join(dir, `sheet-${i / 18 + 1}.jpg`);
  await sheet(shots.slice(i, i + 18), out);
  console.log('wrote', path.relative(root, out));
}
console.log(`Film length: ${(DURATION / 30).toFixed(1)} s (${DURATION} frames)`);
