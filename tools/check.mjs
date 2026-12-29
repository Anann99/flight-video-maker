// Checks the whole film without rendering it: is the plane in view, and do the labels sit still?
import { loadFilm, prep } from './lib.mjs';

if (!process.argv.includes('--no-prep')) prep();
const { LEGS, DURATION, cameraAt, makeCamera, makeProjector, planeStateAt, arcPoint, Overlay } = await loadFilm();
const problems = [];
for (const l of LEGS) {
  let hidden = 0;
  let off = 0;
  for (let f = l.start; f <= l.end; f++) {
    const st = planeStateAt(f);
    const p = makeProjector(makeCamera(cameraAt(f))).project(arcPoint(st.leg, st.s));
    if (!p.vis) hidden++;
    else if (p.x < 40 || p.x > 1040 || p.y < 160 || p.y > 1440) off++;
  }
  if (hidden > 2) problems.push(`flight ${l.i + 1} ${l.from.code}-${l.to.code}: plane is behind the globe for ${hidden} frames`);
  if (off > 2) problems.push(`flight ${l.i + 1} ${l.from.code}-${l.to.code}: plane is outside the picture for ${off} frames`);
}

const walk = (n, out) => {
  if (Array.isArray(n)) n.forEach((c) => walk(c, out));
  else if (n && typeof n === 'object') {
    if (n.props?.cand && String(n.key).startsWith('l') && !String(n.key).startsWith('lo')) out[n.key.slice(1)] = { cand: n.props.cand, op: n.props.op };
    walk(n.props?.children, out);
  }
};
let prev = {};
let moves = 0;
for (let f = 0; f < DURATION; f++) {
  const now = {};
  walk(Overlay({ camera: makeCamera(cameraAt(f)), frame: f }), now);
  for (const [code, h] of Object.entries(now)) if (prev[code] && prev[code].cand !== h.cand) moves++;
  for (const [code, p] of Object.entries(prev)) if (!now[code] && p.op > 0.3) problems.push(`frame ${f}: the ${code} label disappears suddenly`);
  prev = now;
}
console.log(`\n${LEGS.length} flights, ${(DURATION / 30).toFixed(1)} s, ${moves} label moves`);
console.log(problems.length ? problems.map((p) => `  ! ${p}`).join('\n') : 'All clear: the plane stays in view and no label drops out.');
