// Unit-sphere geometry. Earth radius = 1. x = cos(lat) sin(lon), y = sin(lat), z = cos(lat) cos(lon).
export type V3 = [number, number, number];
export const DEG = Math.PI / 180;
export const R_KM = 6371.0088;

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
export const smoother = (t: number) => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export const vec = (lat: number, lon: number): V3 => {
  const la = lat * DEG;
  const lo = lon * DEG;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
};
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const angle = (a: V3, b: V3) => Math.acos(clamp(dot(norm(a), norm(b)), -1, 1));
export const toLatLon = (v: V3): [number, number] => {
  const n = norm(v);
  return [Math.asin(clamp(n[1], -1, 1)) / DEG, Math.atan2(n[0], n[2]) / DEG];
};

/** Spherical linear interpolation between unit vectors. */
export const slerp = (a: V3, b: V3, t: number): V3 => {
  const th = angle(a, b);
  if (th < 1e-6) return a;
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return norm(add(mul(a, wa), mul(b, wb)));
};

/** Local frame at a unit vector: up (radial), north, east. */
export const frameAt = (p: V3) => {
  const up = norm(p);
  let north = sub([0, 1, 0], mul(up, up[1]));
  if (len(north) < 1e-6) north = [0, 0, -1];
  north = norm(north);
  const east = cross(north, up);
  return { up, north, east };
};

/** Initial bearing (radians, 0 = north, clockwise) from a toward b. */
export const bearing = (a: V3, b: V3) => {
  const { north, east } = frameAt(a);
  const d = sub(b, mul(a, dot(a, b)));
  return Math.atan2(dot(d, east), dot(d, north));
};

export const kmBetween = (a: V3, b: V3) => angle(a, b) * R_KM;
