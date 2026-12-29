import React from 'react';
import { Img, staticFile } from 'remotion';

/** SVG flag, so it looks the same on every operating system (Windows has no flag emoji). */
export const Flag: React.FC<{ code: string; h: number }> = ({ code, h }) => (
  <Img
    src={staticFile(`flags/${code.toLowerCase()}.svg`)}
    style={{ height: h, width: (h * 4) / 3, borderRadius: h * 0.14, objectFit: 'cover', display: 'block', boxShadow: '0 0 0 1.5px rgba(255,255,255,0.22), 0 10px 30px rgba(0,0,0,0.45)' }}
  />
);
