import { Easing } from 'remotion';

export const W = 1080;
export const H = 1920;
export const FPS = 30;

export const C = {
  space0: '#02040A',
  space1: '#0A1430',
  ink: '#F5F8FF',
  dim: '#A9B6D3',
  faint: '#6E7C9C',
  glass: 'rgba(6, 10, 22, 0.74)',
  glassLine: 'rgba(255, 255, 255, 0.14)',
  hot: '#FFFFFF',
} as const;

export const EASE = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  in: Easing.bezier(0.7, 0, 0.84, 0),
  soft: Easing.bezier(0.33, 1, 0.68, 1),
  fly: Easing.bezier(0.42, 0, 0.5, 1),
};
