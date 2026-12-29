import React from 'react';
import * as THREE from 'three';
import { FONT } from '../design/fonts';
import { C, EASE } from '../design/tokens';
import { cameraAt } from '../lib/camPath';
import { Proj, makeCamera, makeProjector } from '../lib/camera';
import { V3, clamp, slerp, smooth } from '../lib/geo';
import { AIRPORTS, DURATION, END_START, LEGS, Leg, RECAP_START, T, arcPoint, legProgress, legSwitchFrame, transferFade } from '../lib/timeline';
import { PlaneShadow, PlaneShape } from './Plane';

type Pt = { x: number; y: number };
const runsOf = (ps: Proj[]): Pt[][] => {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  for (const p of ps) {
    if (p.vis) cur.push(p);
    else {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
};
const pathD = (run: Pt[]) => 'M' + run.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');

const fadeWin = (f: number, a: number, b: number, ramp = 5) =>
  clamp(Math.min((f - a) / ramp, (b - f) / ramp), 0, 1);

export type PlaneState = { leg: Leg; s: number; parked: boolean };
export const planeStateAt = (f: number): PlaneState | null => {
  if (!LEGS.length || f < LEGS[0].start - 16) return null;
  let cur: Leg = LEGS[0];
  for (const l of LEGS) if (f >= legSwitchFrame(l)) cur = l;
  if (f < cur.start) return { leg: cur, s: 0, parked: true };
  if (f >= cur.end) return { leg: cur, s: 1, parked: true };
  return { leg: cur, s: legProgress(cur, f), parked: false };
};

type Projector = ReturnType<typeof makeProjector>;

const headingAt = (g: number, pr: Projector): [number, number] | null => {
  const st = planeStateAt(g);
  if (!st) return null;
  const s0 = clamp(st.s - 0.004, 0, 1);
  const s1 = clamp(st.s + 0.004, 0, 1);
  const a = pr.project(arcPoint(st.leg, s0));
  const b = pr.project(arcPoint(st.leg, s1));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const n = Math.hypot(dx, dy);
  if (n < 1e-6) return null;
  return [dx / n, dy / n];
};

const planeAngle = (f: number, pr: Projector) => {
  let vx = 0;
  let vy = 0;
  for (let k = -4; k <= 4; k++) {
    const h = headingAt(f + k, pr);
    if (!h) continue;
    const w = 5 - Math.abs(k);
    vx += h[0] * w;
    vy += h[1] * w;
  }
  if (Math.hypot(vx, vy) < 1e-6) return 0;
  return (Math.atan2(vx, -vy) * 180) / Math.PI;
};

/** Which airport labels show at frame f, and how strongly. */
const labelAlpha = (code: string, f: number) => {
  if (f >= RECAP_START + 18) return fadeWin(f, RECAP_START + 18, END_START - 4, 10);
  let a = 0;
  for (const l of LEGS) {
    const dur = l.end - l.start;
    if (l.from.code === code) a = Math.max(a, fadeWin(f, l.start - 12, l.start + 0.55 * dur));
    if (l.to.code === code) a = Math.max(a, fadeWin(f, l.start + 0.42 * dur, l.end + 14));
  }
  if (LEGS[0] && LEGS[0].from.code === code) a = Math.max(a, fadeWin(f, T.diveEnd - 14, LEGS[0].start + 16));
  return a;
};

const visitedAt = (f: number) => {
  const s = new Set<string>();
  if (LEGS[0] && f >= T.diveEnd - 18) s.add(LEGS[0].from.code);
  for (const l of LEGS) {
    if (l.transfer && f >= legSwitchFrame(l) + 2) s.add(l.from.code);
    if (f >= l.end) s.add(l.to.code);
  }
  return s;
};

type Rect = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const CANDS: [string, number][] = [
  ['R', 0],
  ['L', 0.04],
  ['UR', 0.1],
  ['DR', 0.1],
  ['UL', 0.14],
  ['DL', 0.14],
  ['U', 0.2],
  ['D', 0.2],
];

type LabelReq = { code: string; city: string; p: Proj; a: number };
type PlaneRect = { x: number; y: number; r: number };
type LabelCtx = { pr: Projector; cur: PlaneState | null; inRecap: boolean; plane: PlaneRect | null; pins: Proj[] };

const labelSize = (r: { code: string; city: string }, small: boolean) => {
  const fs = small ? 30 : 32;
  const w = r.code.length * fs * 0.62 + r.city.length * fs * 0.56 + (small ? 10 + 32 : 14 + 44) + 4;
  const h = fs * 1.25 + (small ? 16 : 22) + 3;
  return { fs, w, h };
};
const candOffset = (k: string, w: number, h: number) => {
  const g = 20;
  const x = k.includes('R') ? g : k.includes('L') ? -g - w : -w / 2;
  const y = k === 'R' || k === 'L' ? -h / 2 : k.includes('U') ? -g * 0.6 - h : g * 0.6;
  return { x, y };
};

const planeOpacityAt = (f: number) => {
  if (!LEGS.length) return 0;
  const lastEnd = LEGS[LEGS.length - 1].end;
  return clamp((f - (LEGS[0].start - 16)) / 8, 0, 1) * clamp((lastEnd + 14 - f) / 10, 0, 1) * transferFade(f);
};
const planeSizePx = (pr: Projector, P: V3) => clamp(124 * Math.pow(pr.pxPerUnit(P) / 4500, 0.3), 60, 175);
const planeRectAt = (f: number, pr: Projector, cur: PlaneState | null): PlaneRect | null => {
  if (!cur || planeOpacityAt(f) <= 0) return null;
  const P = arcPoint(cur.leg, cur.s);
  const q = pr.project(P);
  if (!q.vis) return null;
  return { x: q.x, y: q.y, r: planeSizePx(pr, P) * 0.5 };
};

/** Everything the label solver needs for frame f. */
type Scene = { reqs: LabelReq[]; ctx: LabelCtx; pinOf: Map<string, Proj> };
const labelScene = (f: number, pr: Projector): Scene => {
  const cur = planeStateAt(f);
  const reqs: LabelReq[] = [];
  const pins: Proj[] = [];
  const pinOf = new Map<string, Proj>();
  Object.values(AIRPORTS).forEach((ap) => {
    const p = pr.project(ap.v);
    if (!p.vis) return;
    pins.push(p);
    pinOf.set(ap.code, p);
    const a = labelAlpha(ap.code, f);
    if (a > 0.01) reqs.push({ code: ap.code, city: ap.city, p, a });
  });
  return { reqs, pinOf, ctx: { pr, cur, inRecap: f >= RECAP_START, plane: planeRectAt(f, pr, cur), pins } };
};
const SCENES: Scene[] = [];
const sceneAt = (g: number) => {
  const t = Math.max(0, Math.min(DURATION + 30, Math.floor(g)));
  while (SCENES.length <= t) {
    const k = SCENES.length;
    SCENES.push(labelScene(k, makeProjector(makeCamera(cameraAt(k)))));
  }
  return SCENES[t];
};

const SAFE_X0 = 24;
const SAFE_X1 = 1056;
const SAFE_Y0 = 250;
const safeY1 = (small: boolean) => (small ? 1410 : 1300);

/** Keep a label inside the safe area by sliding it along the edge; returns the rect and how far it moved. */
const clampRect = (r: Rect, small: boolean) => {
  const y1 = safeY1(small);
  const dx = r.x0 < SAFE_X0 ? SAFE_X0 - r.x0 : r.x1 > SAFE_X1 ? SAFE_X1 - r.x1 : 0;
  const dy = r.y0 < SAFE_Y0 ? SAFE_Y0 - r.y0 : r.y1 > y1 ? y1 - r.y1 : 0;
  return { rect: { x0: r.x0 + dx, x1: r.x1 + dx, y0: r.y0 + dy, y1: r.y1 + dy }, shift: Math.hypot(dx, dy) };
};

const rectAt = (p: Proj, k: string, w: number, h: number, small: boolean) => {
  const o = candOffset(k, w, h);
  return clampRect({ x0: p.x + o.x, y0: p.y + o.y, x1: p.x + o.x + w, y1: p.y + o.y + h }, small);
};

/** Labels fade as their airport nears the frame edge, so a slid label never floats far from its pin. */
const edgeFade = (p: Proj, small: boolean) =>
  p.limb *
  clamp(Math.min(p.x, 1080 - p.x) / 60, 0, 1) * clamp(Math.min(p.y - (SAFE_Y0 - 40), safeY1(small) + 40 - p.y) / 60, 0, 1);

const inflate = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });

/** Cost of putting label `code` on side k in scene sc, ignoring other labels. */
const envCost = (code: string, k: string, w: number, h: number, sc: Scene, small: boolean) => {
  const p = sc.pinOf.get(code);
  if (!p) return null;
  const { rect, shift } = rectAt(p, k, w, h, small);
  let c = 0.012 * shift;
  if (overlaps(rect, { x0: p.x - 12, y0: p.y - 12, x1: p.x + 12, y1: p.y + 12 })) c += 5;
  const cur = sc.ctx.cur;
  if (cur && !small) {
    const leg = cur.leg;
    const s = leg.from.code === code ? 0.12 : leg.to.code === code ? 0.88 : -1;
    if (s >= 0) {
      const q = sc.ctx.pr.project(arcPoint(leg, s));
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const n = Math.hypot(dx, dy);
      if (n > 1) {
        const cx = (rect.x0 + rect.x1) / 2 - p.x;
        const cy = (rect.y0 + rect.y1) / 2 - p.y;
        const m = Math.hypot(cx, cy) || 1;
        c += 1.4 * Math.max(0, (cx * dx + cy * dy) / (n * m));
      }
    }
  }
  for (const q of sc.ctx.pins) {
    if (Math.abs(q.x - p.x) < 1 && Math.abs(q.y - p.y) < 1) continue;
    if (overlaps(rect, { x0: q.x - 14, y0: q.y - 14, x1: q.x + 14, y1: q.y + 14 })) c += 3;
  }
  const pl = sc.ctx.plane;
  if (pl && overlaps(rect, { x0: pl.x - pl.r, y0: pl.y - pl.r, x1: pl.x + pl.r, y1: pl.y + pl.r })) c += 4;
  return c;
};

// A label keeps its side unless another side is clearly better over the next half second (hysteresis plus
// lookahead), holds a new side for a while, and slides from wherever it is drawn when it moves.
// A label with no free spot fades out, and stays out for a moment so it does not flicker.
type Slot = { cand: string; since: number; from: string | null; born: number; gone: number | null };
const FADE = 8;
const REST = 24;
const slotFade = (s: Slot, f: number) =>
  clamp((f - s.born + 1) / FADE, 0, 1) * (s.gone == null ? 1 : clamp(1 - (f - s.gone + 1) / FADE, 0, 1));
const STICK = 2.2;
const XFADE = 10;
const LOOK = 15;
const DWELL = 18;

const solveLabels = (g: number, prev: Map<string, Slot>) => {
  const sc = sceneAt(g);
  const small = sc.ctx.inRecap;
  const placed: Rect[] = [];
  const out = new Map<string, Slot>();
  // label of the current leg's endpoints first, so they get the best spots
  const order = [...sc.reqs].sort((a, b) => b.a - a.a);
  for (const r of order) {
    if (edgeFade(r.p, small) <= 0) continue;
    const { w, h } = labelSize(r, small);
    const last = prev.get(r.code);
    if (last?.gone != null && g - last.gone < REST) {
      out.set(r.code, last);
      continue;
    }
    const was = last?.gone == null ? last : undefined;
    type Opt = { k: string; rect: Rect; raw: number; score: number; free: boolean };
    const opts: Opt[] = [];
    for (const [k, pref] of CANDS) {
      const { rect } = rectAt(r.p, k, w, h, small);
      const hitsLabel = placed.some((q) => overlaps(inflate(q, 5), rect)) ? 8 : 0;
      const now = envCost(r.code, k, w, h, sc, small) ?? 0;
      let sum = now;
      let wsum = 1;
      for (let j = 1; j <= LOOK; j++) {
        const fut = sceneAt(g + j);
        if (labelAlpha(r.code, g + j) <= 0.01) continue;
        const c = envCost(r.code, k, w, h, fut, small);
        if (c == null) continue;
        const wj = 1 - j / (LOOK + 1);
        sum += c * wj;
        wsum += wj;
      }
      opts.push({
        k,
        rect,
        raw: pref + now + hitsLabel,
        score: pref + sum / wsum + hitsLabel - (was && was.cand === k ? STICK : 0),
        free: hitsLabel === 0,
      });
    }
    // only a side that sits on another label is ruled out; prefer sides that are fully on screen
    const pool = opts.filter((o) => o.free);
    if (!pool.length) {
      if (was) out.set(r.code, { ...was, from: null, gone: g });
      continue;
    }
    let best = pool.reduce((a, b) => (b.score < a.score ? b : a));
    // hold a fresh side for DWELL frames unless another label now sits on it
    const keep = was ? pool.find((o) => o.k === was.cand) : undefined;
    if (was && keep && best.k !== was.cand && g - was.since < DWELL) best = keep;
    placed.push(best.rect);
    if (!was) out.set(r.code, { cand: best.k, since: g, from: null, born: g, gone: null });
    else if (was.cand !== best.k) out.set(r.code, { ...was, cand: best.k, since: g, from: was.cand });
    else out.set(r.code, was);
  }
  return out;
};

// Solved frame by frame from frame 0, so every frame gets the same answer whatever order Remotion renders in.
const LAYOUT: Map<string, Slot>[] = [];
const layoutAt = (f: number) => {
  const target = Math.max(0, Math.floor(f));
  while (LAYOUT.length <= target) {
    const g = LAYOUT.length;
    LAYOUT.push(solveLabels(g, g > 0 ? LAYOUT[g - 1] : new Map()));
  }
  return LAYOUT[target];
};

const Pill: React.FC<{ r: LabelReq; x: number; y: number; w: number; h: number; fs: number; small: boolean; op: number; sc: number; cand?: string }> = ({
  r,
  x,
  y,
  w,
  h,
  fs,
  small,
  op,
  sc,
  cand,
}) => (
  <div
    data-cand={cand}
    data-px={r.p.x}
    data-py={r.p.y}
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: w,
      height: h,
      boxSizing: 'border-box',
      opacity: op,
      transform: `scale(${sc})`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: small ? 10 : 14,
      borderRadius: 999,
      background: C.glass,
      border: `1.5px solid ${C.glassLine}`,
      whiteSpace: 'nowrap',
      boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
    }}
  >
    <span style={{ fontFamily: FONT.mono, fontWeight: 800, fontSize: fs, color: '#fff', letterSpacing: 1 }}>{r.code}</span>
    <span style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: fs, color: C.dim }}>{r.city}</span>
  </div>
);

const renderLabels = (reqs: LabelReq[], inRecap: boolean, f: number) => {
  const lay = layoutAt(f);
  const small = inRecap;
  const els: React.ReactNode[] = [];
  for (const r of reqs) {
    const slot = lay.get(r.code);
    if (!slot) continue;
    const { fs, w, h } = labelSize(r, small);
    const base = 0.92 + 0.08 * r.a;
    const a = r.a * edgeFade(r.p, small) * slotFade(slot, f);
    const t = slot.from ? EASE.inOut(clamp((f - slot.since) / XFADE, 0, 1)) : 1;
    if (slot.from && t < 1) {
      const { rect: q } = rectAt(r.p, slot.from, w, h, small);
      els.push(<Pill key={`lo${r.code}`} r={r} x={q.x0} y={q.y0} w={w} h={h} fs={fs} small={small} op={a * (1 - t)} sc={base * (1 - 0.06 * t)} />);
    }
    const { rect: q } = rectAt(r.p, slot.cand, w, h, small);
    els.push(
      <Pill key={`l${r.code}`} cand={slot.cand} r={r} x={q.x0} y={q.y0} w={w} h={h} fs={fs} small={small} op={a * t} sc={base * (0.94 + 0.06 * t)} />,
    );
  }
  return els;
};

export const Overlay: React.FC<{ camera: THREE.PerspectiveCamera; frame: number }> = ({ camera, frame: f }) => {
  const pr = makeProjector(camera);
  const inRecap = f >= RECAP_START;
  const cur = planeStateAt(f);

  // ---- arcs -------------------------------------------------------------------------------
  const arcEls: React.ReactNode[] = [];
  const glowEls: React.ReactNode[] = [];
  let hot: React.ReactNode = null;
  for (const l of LEGS) {
    if (f < l.start) break;
    const done = f >= l.end;
    const sEnd = done ? 1 : legProgress(l, f);
    if (sEnd < 0.002) continue;
    const N = l.kind === 'long' ? 60 : 30;
    const pts = Array.from({ length: N + 1 }, (_, j) => pr.project(arcPoint(l, (sEnd * j) / N)));
    const runs = runsOf(pts);
    const sameChapter = cur ? cur.leg.chapter.id === l.chapter.id : true;
    const op = inRecap ? 0.95 : sameChapter ? 0.95 : 0.5;
    const width = inRecap ? 4.5 : 5.5;
    runs.forEach((run, k) => {
      const dd = pathD(run);
      glowEls.push(
        <path key={`g${l.i}-${k}`} d={dd} stroke={l.chapter.color} strokeWidth={width * 3.2} fill="none" strokeLinecap="round" opacity={op * 0.4} />,
      );
      arcEls.push(
        <path key={`a${l.i}-${k}`} d={dd} stroke={l.chapter.color} strokeWidth={width} fill="none" strokeLinecap="round" opacity={op} />,
      );
    });
    if (!done) {
      const tailLen = l.kind === 'long' ? 0.2 : 0.38;
      const s0 = Math.max(0, sEnd - tailLen);
      const hp = Array.from({ length: 13 }, (_, j) => pr.project(arcPoint(l, s0 + ((sEnd - s0) * j) / 12)));
      const hr = runsOf(hp);
      const a = hp[0];
      const b = hp[hp.length - 1];
      hot = (
        <g>
          <defs>
            <linearGradient id="hotgrad" gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
              <stop offset="0" stopColor="#fff" stopOpacity={0} />
              <stop offset="0.65" stopColor="#fff" stopOpacity={0.75} />
              <stop offset="1" stopColor="#fff" stopOpacity={1} />
            </linearGradient>
          </defs>
          {hr.map((run, k) => (
            <path key={k} d={pathD(run)} stroke="url(#hotgrad)" strokeWidth={7} fill="none" strokeLinecap="round" />
          ))}
        </g>
      );
    }
  }

  // ---- pins -------------------------------------------------------------------------------
  const visited = visitedAt(f);
  const pinEls: React.ReactNode[] = [];
  const labelReqs: { code: string; city: string; p: Proj; a: number }[] = [];
  Object.values(AIRPORTS).forEach((ap) => {
    const p = pr.project(ap.v);
    if (!p.vis) return;
    const isTarget = cur && !cur.parked && cur.leg.to.code === ap.code && !visited.has(ap.code);
    if (visited.has(ap.code) || isTarget) {
      const r = inRecap ? 7 : 9;
      pinEls.push(
        <g key={ap.code}>
          <circle cx={p.x} cy={p.y} r={r + 5} fill="rgba(4,8,20,0.55)" />
          <circle cx={p.x} cy={p.y} r={r} fill={isTarget ? 'none' : '#fff'} stroke="#fff" strokeWidth={isTarget ? 3 : 0} />
        </g>,
      );
    }
    // arrival pulse
    for (const l of LEGS) {
      if (l.to.code !== ap.code) continue;
      const t = (f - l.end + 3) / 22;
      if (t < 0 || t > 1) continue;
      pinEls.push(
        <circle key={`p${l.i}`} cx={p.x} cy={p.y} r={10 + 46 * smooth(t)} fill="none" stroke={l.chapter.color} strokeWidth={5 * (1 - t) + 1} opacity={1 - t} />,
      );
    }
    const a = labelAlpha(ap.code, f);
    if (a > 0.01) labelReqs.push({ code: ap.code, city: ap.city, p, a });
  });

  // ---- plane ------------------------------------------------------------------------------
  let planeEl: React.ReactNode = null;
  let shadowEl: React.ReactNode = null;
  const planeOpacity = cur ? planeOpacityAt(f) : 0;
  if (cur && planeOpacity > 0) {
    const P = arcPoint(cur.leg, cur.s);
    const q = pr.project(P);
    if (q.vis) {
      const ang = planeAngle(f, pr);
      const px = planeSizePx(pr, P);
      const sc = px / 200;
      planeEl = (
        <g transform={`translate(${q.x.toFixed(1)} ${q.y.toFixed(1)}) rotate(${ang.toFixed(2)}) scale(${sc.toFixed(3)}) translate(-100 -100)`} opacity={planeOpacity}>
          <PlaneShape id="p" tail={cur.leg.chapter.color} />
        </g>
      );
      const G: V3 = slerp(cur.leg.from.v, cur.leg.to.v, cur.s);
      const g = pr.project(G);
      const alt = Math.sin(Math.PI * cur.s);
      if (g.vis) {
        const gs = clamp(124 * Math.pow(pr.pxPerUnit(G) / 4500, 0.3), 60, 175) / 200;
        shadowEl = (
          <g
            transform={`translate(${g.x.toFixed(1)} ${g.y.toFixed(1)}) rotate(${ang.toFixed(2)}) scale(${(gs * 0.92).toFixed(3)}) translate(-100 -100)`}
            opacity={0.32 * planeOpacity * (0.55 + 0.45 * (1 - alt))}
            filter="url(#shadowblur)"
          >
            <PlaneShadow />
          </g>
        );
      }
    }
  }

  const labelEls = renderLabels(labelReqs, inRecap, f);

  return (
    <>
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs>
          <filter id="arcglow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={7} />
          </filter>
          <filter id="shadowblur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={5} />
          </filter>
        </defs>
        {shadowEl}
        <g filter="url(#arcglow)">{glowEls}</g>
        <g>{arcEls}</g>
        {hot}
        {pinEls}
        {planeEl}
      </svg>
      {labelEls}
    </>
  );
};
