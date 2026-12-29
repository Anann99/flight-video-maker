import React from 'react';
import { interpolate, spring } from 'remotion';
import { FONT } from '../design/fonts';
import { C, EASE, FPS } from '../design/tokens';
import { clamp, smooth } from '../lib/geo';
import { Flag } from './Flag';
import {
  CHAPTERS,
  END_START,
  HOOK,
  LEGS,
  Leg,
  RECAP_START,
  T,
  TITLE,
  TOTALS,
  YEAR,
  legProgress,
  statsAt,
} from '../lib/timeline';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const win = (f: number, a: number, b: number, rin = 8, rout = 8) =>
  clamp(Math.min((f - a) / rin, (b - f) / rout), 0, 1);

// ---- intro hook ---------------------------------------------------------------------------
const HOOK_LINES = HOOK.split('\n').map((l) => l.trim().split(/\s+/));
const HOOK_SIZE = clamp(112 * (17 / Math.max(...HOOK.split('\n').map((l) => l.length))), 60, 124);
const Hook: React.FC<{ f: number }> = ({ f }) => {
  if (f > T.diveStart + 24) return null;
  const out = interpolate(f, [T.diveStart - 2, T.diveStart + 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE.in,
  });
  let k = 0;
  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        right: 60,
        top: 300,
        textAlign: 'center',
        opacity: 1 - out,
        transform: `translateY(${-90 * out}px)`,
      }}
    >
      {HOOK_LINES.map((line, li) => (
        <div key={li} style={{ display: 'flex', justifyContent: 'center', gap: HOOK_SIZE * 0.23, marginBottom: 6 }}>
          {line.map((w, wi) => {
            const d = 3 + 2.6 * k++;
            const s = spring({ frame: f - d, fps: FPS, config: { damping: 13, stiffness: 170, mass: 0.7 } });
            const year = w.includes(YEAR);
            return (
              <span
                key={wi}
                style={{
                  fontFamily: FONT.sans,
                  fontWeight: 900,
                  fontSize: HOOK_SIZE,
                  lineHeight: 1.04,
                  letterSpacing: -2,
                  color: year ? '#FFD25B' : C.ink,
                  opacity: clamp(s * 1.4, 0, 1),
                  transform: `translateY(${(1 - s) * 50}px) scale(${0.7 + 0.3 * s})`,
                  display: 'inline-block',
                  textShadow: '0 6px 40px rgba(0,0,0,0.55)',
                }}
              >
                {w}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

// ---- chapter title ------------------------------------------------------------------------
const ChapterTitle: React.FC<{ f: number }> = ({ f }) => {
  const ch = CHAPTERS.find((c) => c.firstLeg >= 0 && f >= c.titleIn - 2 && f <= c.titleOut + 14);
  if (!ch) return null;
  const sIn = spring({ frame: f - ch.titleIn, fps: FPS, config: { damping: 15, stiffness: 150 } });
  const out = interpolate(f, [ch.titleOut, ch.titleOut + 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE.in,
  });
  return (
    <div
      style={{
        position: 'absolute',
        left: 50,
        right: 50,
        top: 270,
        textAlign: 'center',
        opacity: clamp(sIn * 1.3, 0, 1) * (1 - out),
        transform: `translateY(${(1 - sIn) * 46 - out * 30}px)`,
      }}
    >
      <div
        style={{
          fontFamily: FONT.mono,
          fontWeight: 800,
          fontSize: 38,
          letterSpacing: 4,
          color: ch.color,
          textTransform: 'uppercase',
          textShadow: '0 4px 24px rgba(0,0,0,0.6)',
        }}
      >
        {ch.kicker}
      </div>
      <div
        style={{
          fontFamily: FONT.sans,
          fontWeight: 900,
          fontSize: ch.title.length > 20 ? 68 : ch.title.length > 14 ? 86 : 112,
          lineHeight: 1.02,
          letterSpacing: -2,
          color: C.ink,
          marginTop: 10,
          textShadow: '0 8px 48px rgba(0,0,0,0.6)',
        }}
      >
        {ch.title}
      </div>
    </div>
  );
};

// ---- new-country pop ----------------------------------------------------------------------
const CountryPop: React.FC<{ f: number }> = ({ f }) => {
  // newest first, and each one makes way for whatever comes next at the top of the frame
  for (let i = LEGS.length - 1; i >= 0; i--) {
    const l = LEGS[i];
    if (!l.newCountry) continue;
    const a = l.end - 8;
    const next = LEGS[i + 1];
    const until = Math.min(
      next?.newCountry ? next.end - 18 : Infinity,
      next && next.chapter !== l.chapter ? next.chapter.titleIn - 8 : Infinity,
    );
    const b = Math.max(a + 10, Math.min(l.end + 26, until));
    if (f < a - 2 || f > b + 10) continue;
    const s = spring({ frame: f - a, fps: FPS, config: { damping: 11, stiffness: 160, mass: 0.8 } });
    const out = interpolate(f, [b, b + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return (
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 250,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: clamp(s * 1.5, 0, 1) * (1 - out),
          transform: `scale(${0.6 + 0.4 * s}) translateY(${-out * 24}px)`,
        }}
      >
        <Flag code={l.newCountry.code} h={118} />
        <div
          style={{
            fontFamily: FONT.sans,
            fontWeight: 900,
            fontSize: l.newCountry.name.length > 24 ? 52 : l.newCountry.name.length > 19 ? 68 : 84,
            textAlign: 'center',
            padding: '0 50px',
            letterSpacing: -1.5,
            color: C.ink,
            marginTop: 14,
            textShadow: '0 8px 40px rgba(0,0,0,0.6)',
          }}
        >
          {l.newCountry.name}
        </div>
        <div style={{ fontFamily: FONT.mono, fontWeight: 800, fontSize: 32, letterSpacing: 3, color: l.chapter.color, marginTop: 8 }}>
          COUNTRY {l.countryNo}
        </div>
      </div>
    );
  }
  return null;
};

// ---- boarding-pass strip ------------------------------------------------------------------
const TicketBody: React.FC<{ leg: Leg; f: number }> = ({ leg, f }) => {
  const s = f >= leg.end ? 1 : f < leg.start ? 0 : legProgress(leg, f);
  const col = leg.chapter.color;
  const meta = [leg.airline, leg.flight].filter(Boolean).join(' · ');
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
      <div style={{ width: 214, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        {leg.day ? (
          <>
            <div style={{ fontFamily: FONT.sans, fontWeight: 900, fontSize: 96, lineHeight: 0.95, color: C.ink, letterSpacing: -2 }}>{leg.day}</div>
            <div style={{ fontFamily: FONT.mono, fontWeight: 800, fontSize: 34, letterSpacing: 4, color: col, marginTop: 6 }}>{leg.month}</div>
          </>
        ) : (
          <div
            style={{
              fontFamily: FONT.mono,
              fontWeight: 800,
              fontSize: 34,
              letterSpacing: 3,
              color: col,
              textAlign: 'center',
              lineHeight: 1.2,
              padding: '0 12px',
            }}
          >
            {leg.month.split(' ').map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
        )}
      </div>
      <div style={{ width: 0, margin: '26px 0', borderLeft: '3px dashed rgba(255,255,255,0.2)' }} />
      <div style={{ flex: 1, padding: '22px 40px 0 38px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 46 }}>
          <div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: 30, letterSpacing: 1, color: C.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginRight: 16 }}>
            {meta || ' '}
          </div>
          {leg.status === 'booked' ? (
            <div
              style={{
                fontFamily: FONT.mono,
                fontWeight: 800,
                fontSize: 30,
                letterSpacing: 3,
                lineHeight: 1,
                color: '#0A0F1E',
                background: col,
                padding: '8px 16px 7px',
                borderRadius: 999,
              }}
            >
              BOOKED
            </div>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', marginTop: 4 }}>
          <div style={{ fontFamily: FONT.sans, fontWeight: 900, fontSize: 96, letterSpacing: -1, color: C.ink, lineHeight: 1 }}>{leg.from.code}</div>
          <div style={{ flex: 1, position: 'relative', height: 40, margin: '0 22px' }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 18, borderTop: '4px dotted rgba(255,255,255,0.28)' }} />
            <div style={{ position: 'absolute', left: 0, width: `${s * 100}%`, top: 18, height: 4, background: col, borderRadius: 4 }} />
            <svg
              width={40}
              height={40}
              viewBox="0 0 200 200"
              style={{ position: 'absolute', top: 0, left: `calc(${s * 100}% - 20px)`, transform: 'rotate(90deg)' }}
            >
              <path
                d="M100 4C108 4 112 16 112 32L112 70L188 120L188 134L112 112L112 160L138 180L138 192L100 182L62 192L62 180L88 160L88 112L12 134L12 120L88 70L88 32C88 16 92 4 100 4Z"
                fill="#fff"
              />
            </svg>
          </div>
          <div style={{ fontFamily: FONT.sans, fontWeight: 900, fontSize: 96, letterSpacing: -1, color: C.ink, lineHeight: 1 }}>{leg.to.code}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
          <div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: 30, color: C.dim }}>{leg.from.city}</div>
          <div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: 30, color: C.dim }}>{leg.to.city}</div>
        </div>
      </div>
    </div>
  );
};

const SWITCH_LEAD = 6;
const legShownAt = (f: number) => {
  let idx = 0;
  for (const l of LEGS) if (f >= l.start - SWITCH_LEAD) idx = l.i;
  return idx;
};

const Ticket: React.FC<{ f: number }> = ({ f }) => {
  if (!LEGS.length) return null;
  const vis = win(f, T.diveEnd - 14, RECAP_START + 14, 12, 12);
  if (vis <= 0) return null;
  const idx = legShownAt(f);
  const leg = LEGS[idx];
  const tIn = clamp((f - (leg.start - SWITCH_LEAD)) / 9, 0, 1);
  const e = EASE.out(tIn);
  const prev = idx > 0 && tIn < 1 ? LEGS[idx - 1] : null;
  return (
    <div
      style={{
        position: 'absolute',
        left: 44,
        right: 44,
        top: 1452,
        height: 236,
        borderRadius: 38,
        background: C.glass,
        border: `2px solid ${C.glassLine}`,
        boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
        overflow: 'hidden',
        opacity: vis,
        transform: `translateY(${(1 - vis) * 60}px)`,
      }}
    >
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 8, background: leg.chapter.color }} />
      {prev ? (
        <div style={{ position: 'absolute', inset: 0, opacity: 1 - 0.6 * e, transform: `translateY(${-e * 236}px)` }}>
          <TicketBody leg={prev} f={f} />
        </div>
      ) : null}
      <div style={{ position: 'absolute', inset: 0, opacity: idx === 0 || !prev ? 1 : 0.4 + 0.6 * e, transform: `translateY(${idx === 0 || !prev ? 0 : (1 - e) * 236}px)` }}>
        <TicketBody leg={leg} f={f} />
      </div>
    </div>
  );
};

const Counters: React.FC<{ f: number }> = ({ f }) => {
  const vis = win(f, T.diveEnd - 10, RECAP_START + 10, 12, 12);
  if (vis <= 0) return null;
  const st = statsAt(f);
  const items: [string, string][] = [
    ['FLIGHTS', String(st.flights).padStart(2, '0')],
    ['KM', fmt(st.km)],
    [st.countries === 1 ? 'COUNTRY' : 'COUNTRIES', String(st.countries)],
  ];
  return (
    <div
      style={{
        position: 'absolute',
        left: 70,
        right: 70,
        top: 1318,
        display: 'flex',
        justifyContent: 'space-between',
        opacity: vis,
      }}
    >
      {items.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: k === 'FLIGHTS' ? 'flex-start' : k === 'KM' ? 'center' : 'flex-end' }}>
          <div style={{ fontFamily: FONT.mono, fontWeight: 800, fontSize: 56, color: C.ink, lineHeight: 1, textShadow: '0 4px 24px rgba(0,0,0,0.7)' }}>{v}</div>
          <div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: 30, letterSpacing: 4, color: C.dim, marginTop: 6, textShadow: '0 2px 12px rgba(0,0,0,0.8)' }}>{k}</div>
        </div>
      ))}
    </div>
  );
};

const TopMark: React.FC<{ f: number }> = ({ f }) => {
  const vis = win(f, T.diveEnd - 6, RECAP_START + 6, 14, 12);
  if (vis <= 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        top: 176,
        left: 0,
        right: 0,
        textAlign: 'center',
        fontFamily: FONT.mono,
        fontWeight: 700,
        fontSize: 30,
        letterSpacing: 7,
        color: 'rgba(245,248,255,0.72)',
        opacity: vis,
        textTransform: 'uppercase',
        textShadow: '0 2px 16px rgba(0,0,0,0.8)',
      }}
    >
      {TITLE}
    </div>
  );
};

// ---- recap stats row ----------------------------------------------------------------------
const RecapRow: React.FC<{ f: number }> = ({ f }) => {
  const a = RECAP_START + 18;
  const vis = win(f, a, END_START + 4, 12, 12);
  if (vis <= 0) return null;
  const t = smooth((f - a) / 30);
  const st = statsAt(f);
  const items: [string, string][] = [
    [fmt(st.flights + (TOTALS.flights - st.flights) * t), TOTALS.flights === 1 ? 'flight' : 'flights'],
    [fmt(st.km + (TOTALS.km - st.km) * t), 'km'],
    [fmt(st.airports + (TOTALS.airports - st.airports) * t), 'airports'],
    [fmt(st.countries + (TOTALS.countries - st.countries) * t), TOTALS.countries === 1 ? 'country' : 'countries'],
  ];
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top: 1440, display: 'flex', justifyContent: 'space-between', opacity: vis }}>
      {items.map(([v, k], i) => {
        const s = spring({ frame: f - a - i * 4, fps: FPS, config: { damping: 14, stiffness: 140 } });
        return (
          <div key={k} style={{ textAlign: 'center', transform: `translateY(${(1 - s) * 40}px)`, opacity: clamp(s * 1.3, 0, 1) }}>
            <div style={{ height: 92, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: FONT.sans, fontWeight: 900, fontSize: k === 'km' ? 84 : 92, color: C.ink, lineHeight: 1, letterSpacing: -1 }}>{v}</div>
            <div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: 30, letterSpacing: 3, color: C.dim, marginTop: 10, textTransform: 'uppercase' }}>{k}</div>
          </div>
        );
      })}
    </div>
  );
};

export const Hud: React.FC<{ frame: number }> = ({ frame: f }) => (
  <>
    <Hook f={f} />
    <TopMark f={f} />
    <ChapterTitle f={f} />
    <CountryPop f={f} />
    <Counters f={f} />
    <Ticket f={f} />
    <RecapRow f={f} />
  </>
);
