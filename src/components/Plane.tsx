import React from 'react';

// Original top-down twin-jet drawing. 200x200 box, nose pointing up, centred on (100, 100).
const WING_L = 'M92 72 L14 121 Q9 124 11 130 L21 131 L92 108 Z';
const WING_R = 'M108 72 L186 121 Q191 124 189 130 L179 131 L108 108 Z';
const TAIL_L = 'M95 160 L60 179 Q57 182 59 186 L95 178 Z';
const TAIL_R = 'M105 160 L140 179 Q143 182 141 186 L105 178 Z';
const BODY = 'M100 4 C108 4 112.5 16 112.5 32 L112.5 154 C112.5 172 107 187 100 196 C93 187 87.5 172 87.5 154 L87.5 32 C87.5 16 92 4 100 4 Z';
const ENG_L = 'M50 92 a7.5 7.5 0 0 1 15 0 v18 a7.5 7.5 0 0 1 -15 0 z';
const ENG_R = 'M135 92 a7.5 7.5 0 0 1 15 0 v18 a7.5 7.5 0 0 1 -15 0 z';

export const PLANE_SILHOUETTE = [WING_L, WING_R, TAIL_L, TAIL_R, BODY, ENG_L, ENG_R];

export const PlaneShape: React.FC<{ id: string; tail: string }> = ({ id, tail }) => (
  <g>
    <defs>
      <linearGradient id={`fus-${id}`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#FFFFFF" />
        <stop offset="0.5" stopColor="#F4F6FA" />
        <stop offset="1" stopColor="#C6CEDB" />
      </linearGradient>
      <linearGradient id={`wing-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFFFFF" />
        <stop offset="0.7" stopColor="#E9EDF3" />
        <stop offset="1" stopColor="#C2CAD7" />
      </linearGradient>
      <linearGradient id={`eng-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#5D6676" />
        <stop offset="1" stopColor="#A5AEBD" />
      </linearGradient>
    </defs>
    <g stroke="rgba(18,28,48,0.35)" strokeWidth={1.4} strokeLinejoin="round">
      <path d={WING_L} fill={`url(#wing-${id})`} />
      <path d={WING_R} fill={`url(#wing-${id})`} />
      <path d={TAIL_L} fill={`url(#wing-${id})`} />
      <path d={TAIL_R} fill={`url(#wing-${id})`} />
      <path d={ENG_L} fill={`url(#eng-${id})`} />
      <path d={ENG_R} fill={`url(#eng-${id})`} />
      <path d={BODY} fill={`url(#fus-${id})`} />
    </g>
    {/* cockpit glass */}
    <path d="M92 24 Q100 15.5 108 24 L107 30 Q100 24.5 93 30 Z" fill="#1E2A40" />
    {/* fin seen from above, in the chapter colour */}
    <path d="M98.2 146 L101.8 146 L101.3 195 L98.7 195 Z" fill={tail} />
    <path d="M96 150 L104 150 L103 158 L97 158 Z" fill={tail} opacity={0.9} />
  </g>
);

export const PlaneShadow: React.FC = () => (
  <g fill="#000">
    {PLANE_SILHOUETTE.map((d, i) => (
      <path key={i} d={d} />
    ))}
  </g>
);
