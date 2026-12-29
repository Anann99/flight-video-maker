// The camera for every frame: intro spin, dive, per-leg rigs blended at boundaries, recap, end.
import { CamParams, makeCamera, makeProjector } from './camera';
import { V3, add, angle, clamp, len, lerp, norm, slerp, smooth, smoother, toLatLon, vec } from './geo';
import { AIRPORTS, END_START, LEGS, Leg, RECAP_START, T, arcPoint, legProgress } from './timeline';

const CLOSE_TILT = 0.66;
const CLOSE_SHIFT = 70;
const HIGH_TILT = 0.46;

type Box = { x0: number; x1: number; y0: number; y1: number };
const CLOSE_BOX: Box = { x0: 150, x1: 930, y0: 600, y1: 1250 };
const HIGH_BOX: Box = { x0: 60, x1: 1020, y0: 400, y1: 1290 };

/** Smallest distance at which every point sits inside the box. */
const fitDist = (base: Omit<CamParams, 'dist'>, pts: V3[], box: Box, lo = 0.2, hi = 14) => {
  const ok = (d: number) => {
    const pr = makeProjector(makeCamera({ ...base, dist: d }));
    return pts.every((p) => {
      const q = pr.project(p);
      return q.front && q.x >= box.x0 && q.x <= box.x1 && q.y >= box.y0 && q.y <= box.y1;
    });
  };
  if (!ok(hi)) return hi;
  for (let k = 0; k < 22; k++) {
    const m = Math.sqrt(lo * hi);
    if (ok(m)) hi = m;
    else lo = m;
  }
  return hi;
};

const arcSamples = (leg: Leg, n = 14) => Array.from({ length: n + 1 }, (_, j) => arcPoint(leg, j / n));

/**
 * Where the camera looks at progress t of a leg. Routes that pass near a pole would spin the view around,
 * so while the camera is pulled back (high = 1) it slides along latitude and longitude for those instead.
 */
const POLAR = 62;
const lookAlong = (leg: Leg, t: number, high: number): V3 => {
  const polar = [0.2, 0.35, 0.5, 0.65, 0.8].some((s) => Math.abs(toLatLon(slerp(leg.from.v, leg.to.v, s))[0]) > POLAR);
  if (!polar) return slerp(leg.from.v, leg.to.v, t);
  const [la0, lo0] = toLatLon(leg.from.v);
  const [la1, lo1] = toLatLon(leg.to.v);
  const dLon = ((lo1 - lo0 + 540) % 360) - 180;
  const mid = Math.sign(la0 + la1) * 58;
  const lift = Math.sin(Math.PI * t);
  return slerp(slerp(leg.from.v, leg.to.v, t), vec(lerp(lerp(la0, la1, t), mid, lift * 0.8), lo0 + dLon * t), high);
};
const MAX_HIGH = 4.2;

type Rig = { close: number; high: number; heading: number };
const RIGS: Rig[] = LEGS.map((leg) => {
  const mid = lookAlong(leg, 0.5, 1);
  if (leg.kind !== 'long') {
    const d = fitDist({ target: mid, tilt: CLOSE_TILT, heading: 0, shiftY: CLOSE_SHIFT }, arcSamples(leg), CLOSE_BOX);
    return { close: clamp(d, 0.34, 0.9), high: 0, heading: 0 };
  }
  const heading = clamp(leg.bearingMid * 0.35, -0.4, 0.4);
  const high = Math.min(MAX_HIGH, fitDist({ target: mid, tilt: HIGH_TILT, heading, shiftY: 0 }, arcSamples(leg, 24), HIGH_BOX));
  return { close: 0.62, high, heading };
});

const baseRig = (i: number, u: number): CamParams => {
  const leg = LEGS[i];
  const rig = RIGS[i];
  const A = leg.from.v;
  const B = leg.to.v;
  if (leg.kind !== 'long') {
    return { target: slerp(A, B, 0.4 + 0.2 * u), dist: rig.close, tilt: CLOSE_TILT, heading: 0, shiftY: CLOSE_SHIFT };
  }
  const bump = smooth(u / 0.34) * (1 - smooth((u - 0.66) / 0.34));
  const follow = 0.08 + 0.84 * smoother(u);
  return {
    target: lookAlong(leg, lerp(follow, 0.5, bump * 0.75), bump),
    dist: Math.exp(lerp(Math.log(rig.close), Math.log(rig.high), bump)),
    tilt: lerp(CLOSE_TILT, HIGH_TILT, bump),
    heading: rig.heading * bump,
    shiftY: lerp(CLOSE_SHIFT, 0, bump),
  };
};

/**
 * Keeps the plane in the picture on long legs. For every frame: how far the view must turn toward the plane
 * (0..1) for it to sit inside SAFE. Widened, then smoothed, so the correction eases in and out.
 */
const SAFE: Box = { x0: 130, x1: 950, y0: 330, y1: 1280 };
const turnToward = (cam: CamParams, p: V3, t: number): CamParams => ({ ...cam, target: slerp(norm(cam.target), norm(p), t) });
const NUDGE: number[][] = LEGS.map((leg, i) => {
  if (leg.kind !== 'long') return [];
  const n = leg.end - leg.start;
  const raw = Array.from({ length: n + 1 }, (_, k) => {
    const cam = baseRig(i, k / n);
    const p = arcPoint(leg, legProgress(leg, leg.start + k));
    const ok = (t: number) => {
      const q = makeProjector(makeCamera(turnToward(cam, p, t))).project(p);
      return q.vis && q.x > SAFE.x0 && q.x < SAFE.x1 && q.y > SAFE.y0 && q.y < SAFE.y1;
    };
    for (let t = 0; t < 1; t += 0.04) if (ok(t)) return t;
    return 1;
  });
  const at = (a: number[], k: number) => a[clamp(k, 0, n)];
  const R = 7;
  const span = Array.from({ length: 2 * R + 1 }, (_, j) => j - R);
  const wide = raw.map((_, k) => Math.max(...span.map((d) => at(raw, k + d))));
  return wide.map((_, k) => {
    let sum = 0;
    let w = 0;
    for (const d of span) {
      sum += at(wide, k + d) * (R + 1 - Math.abs(d));
      w += R + 1 - Math.abs(d);
    }
    return sum / w;
  });
});
const legRig = (i: number, u: number): CamParams => {
  const cam = baseRig(i, u);
  const nudge = NUDGE[i];
  if (!nudge.length) return cam;
  const leg = LEGS[i];
  const x = u * (nudge.length - 1);
  const k = Math.min(nudge.length - 2, Math.floor(x));
  const t = lerp(nudge[k], nudge[k + 1], x - k);
  return t > 0 ? turnToward(cam, arcPoint(leg, legProgress(leg, leg.start + x)), t) : cam;
};

export const blendCam = (a: CamParams, b: CamParams, t: number): CamParams => ({
  target: slerp(norm(a.target), norm(b.target), t),
  dist: Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), t)),
  tilt: lerp(a.tilt, b.tilt, t),
  heading: lerp(a.heading, b.heading, t),
  shiftY: lerp(a.shiftY, b.shiftY, t),
});

// ---- intro ----------------------------------------------------------------------------
const [FIRST_LAT, FIRST_LON] = LEGS.length ? toLatLon(LEGS[0].from.v) : [20, 0];
const INTRO_LAT = clamp(FIRST_LAT * 0.63, -30, 30);
const introCam = (f: number): CamParams => ({
  target: vec(INTRO_LAT, FIRST_LON + lerp(-117, -30, smoother(f / T.diveEnd))),
  dist: lerp(6.2, 5.4, smooth(f / T.diveStart)),
  tilt: 0,
  heading: 0,
  shiftY: 150,
});

// ---- recap + end ----------------------------------------------------------------------
const allArcPts: V3[] = LEGS.flatMap((l) => arcSamples(l, 10));
const centroid = (() => {
  const sum = Object.values(AIRPORTS).reduce<V3>((acc, a) => add(acc, a.v), [0, 0, 0]);
  const c = len(sum) < 0.15 ? LEGS[0].from.v : norm(sum);
  const [lat, lon] = toLatLon(c);
  return vec(clamp(lat, -50, 50), lon);
})();
/** Trips that wrap around the world cannot fit on one side of the globe, so the recap turns it instead. */
const SPREAD = Math.max(...Object.values(AIRPORTS).map((a) => angle(a.v, centroid)));
const SPIN = SPREAD > 1.15;
/** The spin ends on the side of the globe that shows the most airports. */
const SPIN_END = (() => {
  let best: [number, number] = [-1, 0];
  for (let lon = -180; lon < 180; lon += 10) {
    const v = vec(15, lon);
    const s = Object.values(AIRPORTS).reduce((a, p) => a + clamp((Math.cos(angle(p.v, v)) - 0.2) * 2, 0, 1), 0);
    if (s > best[0]) best = [s, lon];
  }
  return best[1];
})();
/** It starts where the last flight landed and turns at least 100 degrees, so the other side gets seen too. */
const [SPIN_FROM, SPIN_BY] = (() => {
  if (!LEGS.length) return [0, 0];
  const from = toLatLon(LEGS[LEGS.length - 1].to.v)[1];
  const d = ((((SPIN_END - from) % 360) + 540) % 360) - 180;
  return [from, Math.abs(d) >= 100 ? d : d > 0 ? d - 360 : d + 360];
})();
const recapTarget = (f: number): V3 => {
  if (!SPIN) return centroid;
  const t = clamp((f - RECAP_START) / (T.recapIn + T.recapHold + T.endLen), 0, 1);
  return vec(15, SPIN_FROM + SPIN_BY * t);
};
const RECAP_BOX: Box = { x0: 70, x1: 1010, y0: 380, y1: 1330 };
/** Turn the view so the trips fill the tall frame, preferring to keep north close to up. */
const [recapHeading, recapDist] = (() => {
  if (SPIN) return [0, 3.6];
  let best: [number, number] = [0, 14];
  let score = Infinity;
  for (let h = -0.6; h <= 0.61; h += 0.1) {
    const d = fitDist({ target: centroid, tilt: 0.1, heading: h, shiftY: 0 }, allArcPts, RECAP_BOX);
    const s = d * (1 + 0.12 * Math.abs(h));
    if (s < score) {
      score = s;
      best = [h, clamp(d, 0.3, 4.2)];
    }
  }
  return best;
})();
const recapCam = (f: number): CamParams => {
  const t = clamp((f - RECAP_START) / (T.recapIn + T.recapHold), 0, 1);
  return { target: recapTarget(f), tilt: 0.1, shiftY: 0, heading: recapHeading - 0.06 * t, dist: recapDist * (1 + 0.04 * t) };
};
const endCam = (f: number): CamParams => {
  const t = clamp((f - END_START) / T.endLen, 0, 1);
  return { target: recapTarget(f), tilt: 0, heading: recapHeading - 0.06 - 0.08 * t, dist: 5.3 + 0.3 * t, shiftY: -420 };
};

// ---- master ---------------------------------------------------------------------------
const W_BLEND = 7;

export const cameraAt = (f: number): CamParams => {
  if (!LEGS.length) return introCam(f);
  if (f < T.diveStart) return introCam(f);
  if (f < T.firstLeg + 2) {
    const t = clamp((f - T.diveStart) / (T.firstLeg + 2 - T.diveStart), 0, 1);
    const a = introCam(f);
    const b = legRig(0, 0);
    const tt = smoother(t);
    return {
      target: slerp(norm(a.target), norm(b.target), smoother(Math.min(1, t * 1.25))),
      dist: Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), tt)),
      tilt: lerp(a.tilt, b.tilt, smooth((t - 0.35) / 0.65)),
      heading: lerp(a.heading, b.heading, tt),
      shiftY: lerp(a.shiftY, b.shiftY, tt),
    };
  }
  const last = LEGS[LEGS.length - 1];
  if (f >= last.end - W_BLEND) {
    const legCam = legRig(last.i, clamp((f - last.start) / (last.end - last.start), 0, 1));
    if (f < END_START - 16) {
      const t = smoother((f - (last.end - W_BLEND)) / (T.recapIn + W_BLEND));
      return blendCam(legCam, recapCam(f), t);
    }
    const t = smoother((f - (END_START - 16)) / 46);
    return blendCam(recapCam(f), endCam(f), t);
  }
  // within the legs: find the rig(s) around f
  for (let i = 0; i < LEGS.length; i++) {
    const l = LEGS[i];
    const n = LEGS[i + 1];
    const uOf = (leg: Leg) => clamp((f - leg.start) / (leg.end - leg.start), 0, 1);
    if (n) {
      const b0 = l.end - W_BLEND;
      const b1 = n.start + W_BLEND;
      if (f >= b0 && f < b1) {
        const t = smoother((f - b0) / (b1 - b0));
        return blendCam(legRig(i, uOf(l)), legRig(i + 1, uOf(n)), t);
      }
    }
    if (f < l.end) return legRig(i, uOf(l));
  }
  return legRig(last.i, 1);
};
