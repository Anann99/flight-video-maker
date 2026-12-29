import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { EndCard } from './components/EndCard';
import { Globe, Highlight } from './components/Globe';
import { Hud } from './components/Hud';
import { Overlay } from './components/Overlay';
import { cameraAt } from './lib/camPath';
import { makeCamera } from './lib/camera';
import { clamp, smooth } from './lib/geo';
import { END_START, LEGS, RECAP_START, T } from './lib/timeline';

// Visited-country highlight: pops on first arrival, settles to a soft tint.
const highlightAt = (f: number): Highlight => {
  const recap = smooth((f - RECAP_START - 10) / 30) * 0.55;
  const endFade = 1 - 0.5 * smooth((f - END_START) / 30);
  const pop = (t0: number) => {
    const up = smooth((f - t0) / 14);
    const down = smooth((f - t0 - 40) / 40);
    return up * (1 - 0.6 * down);
  };
  const hi: Highlight = {};
  const put = (code: string, amount: number, color: string) => {
    hi[code] = { amount: clamp(Math.max(amount, recap) * endFade, 0, 1), color };
  };
  if (LEGS[0]) put(LEGS[0].from.country, pop(T.diveEnd - 24) * 0.75, '#FFFFFF');
  for (const l of LEGS) {
    if (l.newCountry) put(l.newCountry.code, pop(l.end - 10), l.chapter.color);
    // a country first seen as the start of a leg reached over ground
    else if (l.transfer && !hi[l.from.country]) put(l.from.country, pop(l.start - 10), l.chapter.color);
  }
  return hi;
};

export const Main: React.FC = () => {
  const frame = useCurrentFrame();
  const camera = useMemo(() => makeCamera(cameraAt(frame)), [frame]);
  const hi = highlightAt(frame);
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(130% 80% at 50% 45%, #0B1636 0%, #050A18 45%, #02040A 100%)', overflow: 'hidden' }}>
      <Globe camera={camera} hi={hi} />
      <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.38) 100%)' }} />
      <Overlay camera={camera} frame={frame} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(2,4,10,0.62) 0%, rgba(2,4,10,0.28) 16%, rgba(2,4,10,0) 30%)' }} />
      <Hud frame={frame} />
      <EndCard frame={frame} />
    </AbsoluteFill>
  );
};
