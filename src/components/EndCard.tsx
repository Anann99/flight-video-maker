import React from 'react';
import { spring } from 'remotion';
import { FONT } from '../design/fonts';
import { C, FPS } from '../design/tokens';
import { Flag } from './Flag';
import { clamp } from '../lib/geo';
import { EARTH_KM, END_START, TITLE, TOTALS, VISITED_COUNTRIES, YEAR } from '../lib/timeline';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const GOLD = '#FFD25B';

const Rise: React.FC<{ f: number; d: number; children: React.ReactNode; style?: React.CSSProperties }> = ({
  f,
  d,
  children,
  style,
}) => {
  const s = spring({ frame: f - d, fps: FPS, config: { damping: 15, stiffness: 140 } });
  return (
    <div style={{ ...style, opacity: clamp(s * 1.4, 0, 1), transform: `translateY(${(1 - s) * 46}px)` }}>{children}</div>
  );
};

export const EndCard: React.FC<{ frame: number }> = ({ frame }) => {
  const f = frame - END_START;
  if (f < -4) return null;
  const yearStr = String(YEAR);
  const rest = TITLE.startsWith(yearStr) ? TITLE.slice(yearStr.length).trim() : TITLE;
  const laps = TOTALS.km / EARTH_KM;
  const lapLine =
    laps >= 0.995
      ? `That's ${laps.toFixed(2)}× around the Earth`
      : `That's ${Math.round(laps * 100)}% of the way around the Earth`;
  const stats: [string, string][] = [
    [fmt(TOTALS.flights), TOTALS.flights === 1 ? 'flight' : 'flights'],
    [fmt(TOTALS.km), 'km flown'],
    [`${Math.floor(TOTALS.minutes / 60)}h ${String(Math.round(TOTALS.minutes % 60)).padStart(2, '0')}m`, 'in the air'],
    [fmt(TOTALS.airports), 'airports'],
  ];
  const n = VISITED_COUNTRIES.length;
  const many = n > 5;
  const flagH = !many ? 58 : n <= 12 ? 48 : n <= 28 ? 38 : 30;
  const fadeBg = clamp((f + 4) / 16, 0, 1);
  return (
    <>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(2,4,10,0) 40%, rgba(2,4,10,0.7) 56%, rgba(2,4,10,0.9) 100%)',
          opacity: fadeBg,
        }}
      />
      <div style={{ position: 'absolute', left: 60, right: 60, top: many ? 860 : 905, textAlign: 'center' }}>
        <Rise f={f} d={3}>
          <div style={{ fontFamily: FONT.sans, fontWeight: 900, fontSize: yearStr.length > 5 ? 132 : 176, lineHeight: 0.9, letterSpacing: -6, color: C.ink }}>{yearStr}</div>
        </Rise>
        <Rise f={f} d={7}>
          <div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: rest.length > 34 ? 50 : rest.length > 22 ? 60 : 76, lineHeight: 1.05, letterSpacing: -1.5, color: GOLD, marginTop: 2 }}>
            {rest || 'in the air'}
          </div>
        </Rise>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 26, columnGap: 30, marginTop: 44 }}>
          {stats.map(([v, k], i) => (
            <Rise key={k} f={f} d={12 + i * 4}>
              <div style={{ fontFamily: FONT.sans, fontWeight: 900, fontSize: 88, lineHeight: 1, letterSpacing: -2, color: C.ink }}>{v}</div>
              <div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: 30, letterSpacing: 3, color: C.dim, marginTop: 10, textTransform: 'uppercase' }}>{k}</div>
            </Rise>
          ))}
        </div>
        <Rise f={f} d={30} style={{ marginTop: 40 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: many ? 'column' : 'row', gap: many ? 18 : 26 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: flagH * 0.26 }}>
              {VISITED_COUNTRIES.map((c) => (
                <Flag key={c.code} code={c.code} h={flagH} />
              ))}
            </div>
            <div style={{ fontFamily: FONT.sans, fontWeight: 900, fontSize: many ? 48 : 58, lineHeight: 1, color: C.ink, whiteSpace: 'nowrap' }}>{TOTALS.countries} {TOTALS.countries === 1 ? 'country' : 'countries'}</div>
          </div>
        </Rise>
        <Rise f={f} d={38} style={{ marginTop: 26 }}>
          <div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: 30, letterSpacing: 1, color: GOLD }}>{lapLine}</div>
        </Rise>
      </div>
    </>
  );
};
