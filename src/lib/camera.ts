import * as THREE from 'three';
import { H, W } from '../design/tokens';
import { V3, add, dot, frameAt, len, mul, norm, sub } from './geo';

export type CamParams = {
  target: V3; // unit vector the camera looks at
  dist: number; // distance from target, in Earth radii
  tilt: number; // radians from straight down
  heading: number; // radians, direction the camera faces (0 = north)
  shiftY: number; // px: where the target sits below frame centre
};

export const FOV = 50;

export const makeCamera = (p: CamParams): THREE.PerspectiveCamera => {
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.002, 80);
  const T = norm(p.target);
  const { up: U, north: N, east: E } = frameAt(T);
  const F = add(mul(N, Math.cos(p.heading)), mul(E, Math.sin(p.heading)));
  const ct = Math.cos(p.tilt);
  const st = Math.sin(p.tilt);
  const pos = add(T, mul(sub(mul(U, ct), mul(F, st)), p.dist));
  const upv = norm(add(mul(F, ct), mul(U, st)));
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.up.set(upv[0], upv[1], upv[2]);
  cam.lookAt(T[0], T[1], T[2]);
  if (p.shiftY) cam.setViewOffset(W, H, 0, -p.shiftY, W, H);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
};

/** limb: 0 at the edge of the visible globe, 1 well inside it. */
export type Proj = { x: number; y: number; depth: number; vis: boolean; front: boolean; limb: number };

/** Projects world points to frame pixels, with a ray test against the globe. */
export const makeProjector = (cam: THREE.PerspectiveCamera) => {
  const C: V3 = [cam.position.x, cam.position.y, cam.position.z];
  const cc = dot(C, C);
  const v = new THREE.Vector3();
  const project = (P: V3): Proj => {
    v.set(P[0], P[1], P[2]).project(cam);
    const x = ((v.x + 1) / 2) * W;
    const y = ((1 - v.y) / 2) * H;
    const d = sub(P, C);
    const dl = len(d);
    const front = v.z > -1 && v.z < 1;
    let vis = front;
    if (vis) {
      const u = mul(d, 1 / dl);
      const b = dot(C, u);
      const c = cc - 0.9993 * 0.9993;
      const disc = b * b - c;
      if (disc > 0) {
        const t0 = -b - Math.sqrt(disc);
        if (t0 > 0 && t0 < dl - 1e-5) vis = false;
      }
    }
    const cl = Math.sqrt(cc);
    const limb = (dot(norm(P), C) / cl - 1 / cl) / (0.5 * (1 - 1 / cl));
    return { x, y, depth: dl, vis, front, limb: Math.max(0, Math.min(1, limb)) };
  };
  /** pixels per world unit at P (lateral) */
  const pxPerUnit = (P: V3) => {
    const a = project(P);
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const b = project(add(P, mul([right.x, right.y, right.z], 0.01)));
    return Math.hypot(b.x - a.x, b.y - a.y) / 0.01;
  };
  return { C, project, pxPerUnit };
};

/** Light from upper-left-front of the camera, in world space. */
export const lightDirFor = (cam: THREE.PerspectiveCamera): V3 => {
  const e = cam.matrixWorld.elements;
  const right: V3 = [e[0], e[1], e[2]];
  const up: V3 = [e[4], e[5], e[6]];
  const back: V3 = [e[8], e[9], e[10]];
  return norm(add(add(mul(right, -0.55), mul(up, 0.62)), mul(back, 0.62)));
};
