import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';
import * as THREE from 'three';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { H, W } from '../design/tokens';
import { lightDirFor } from '../lib/camera';
import { MAP, VISITED_COUNTRIES } from '../lib/timeline';

// The world comes as one soft base texture plus sharp 30-degree tiles around the visited airports,
// cut by tools/prep.mjs from NASA's Blue Marble (public domain).
const TILE = MAP.tileDeg;
const COLS = 360 / TILE;
const ROWS = 180 / TILE;
const CELLS = COLS * ROWS;
const TILE_INDEX = Array.from({ length: CELLS }, (_, i) => MAP.tiles.indexOf(i));

type Mask = { code: string; tex: THREE.CanvasTexture; bounds: THREE.Vector4 };

/** White-on-black shape of one country, in its own lon/lat box (which may cross the date line). */
const buildMasks = (): Mask[] => {
  const topo = world as unknown as { objects: { countries: unknown } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fc = feature(topo as any, topo.objects.countries as any) as unknown as {
    features: { id?: string; properties: { name: string }; geometry: { type: string; coordinates: number[][][] | number[][][][] } }[];
  };
  const out: Mask[] = [];
  for (const c of VISITED_COUNTRIES) {
    const f = fc.features.find((x) => (c.iso ? x.id === c.iso : x.properties.name === c.name));
    if (!f) continue; // tiny territories have no shape of their own on this map
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
    const pts = polys.flatMap((p) => p[0]);
    const rawSpan = Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
    const fix = (lon: number) => (rawSpan > 180 && lon < 0 ? lon + 360 : lon);
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [lon, lat] of pts) {
      x0 = Math.min(x0, fix(lon));
      x1 = Math.max(x1, fix(lon));
      y0 = Math.min(y0, lat);
      y1 = Math.max(y1, lat);
    }
    [x0, x1, y0, y1] = [x0 - 0.3, x1 + 0.3, y0 - 0.3, y1 + 0.3];
    const ppd = Math.min(48, 3072 / (x1 - x0), 3072 / (y1 - y0));
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((x1 - x0) * ppd);
    cv.height = Math.ceil((y1 - y0) * ppd);
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (const ring of polys.flat()) {
      ring.forEach(([lon, lat], k) => {
        const x = ((fix(lon) - x0) / (x1 - x0)) * cv.width;
        const y = ((y1 - lat) / (y1 - y0)) * cv.height;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
    }
    ctx.fill('evenodd');
    const tex = new THREE.CanvasTexture(cv);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    out.push({ code: c.code, tex, bounds: new THREE.Vector4(x0, x1, y0, y1) });
  }
  return out;
};

const VERT = /* glsl */ `
varying vec3 vPos;
varying vec3 vWorld;
void main() {
  vPos = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uBase;
uniform sampler2DArray uTiles;
uniform float uIndex[${CELLS}];
uniform vec3 uLight;
uniform vec3 uCam;
varying vec3 vPos;
varying vec3 vWorld;
const float PI = 3.141592653589793;

vec2 pickGrad(vec2 a, vec2 b) { return vec2(abs(a.x) < abs(b.x) ? a.x : b.x, a.y); }

float tileAt(float c, float r) {
  if (r < 0.0 || r > ${ROWS - 1}.0) return 0.0; // nothing beyond the poles, so no fade there
  return uIndex[int(r) * ${COLS} + int(mod(c, ${COLS}.0))];
}

void main() {
  vec3 n = normalize(vPos);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lon = atan(n.x, n.z);
  vec2 uv = vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5);
  vec2 uv2 = vec2(fract(uv.x + 0.5), uv.y);
  vec2 dx = pickGrad(dFdx(uv), dFdx(uv2));
  vec2 dy = pickGrad(dFdy(uv), dFdy(uv2));
  vec3 col = textureGrad(uBase, uv, dx, dy).rgb;

  float lonD = degrees(lon);
  float latD = degrees(lat);
  float px = (lonD + 180.0) / ${TILE}.0;
  float py = (90.0 - latD) / ${TILE}.0;
  float tc = clamp(floor(px), 0.0, ${COLS - 1}.0);
  float tr = clamp(floor(py), 0.0, ${ROWS - 1}.0);
  float layer = tileAt(tc, tr);
  if (layer >= 0.0) {
    vec2 cell = vec2(px - tc, py - tr);
    // blend into the soft map where the next square has no sharp tile
    float fe = 0.12;
    float w = 1.0;
    if (tileAt(tc - 1.0, tr) < 0.0) w *= smoothstep(0.0, fe, cell.x);
    if (tileAt(tc + 1.0, tr) < 0.0) w *= smoothstep(0.0, fe, 1.0 - cell.x);
    if (tileAt(tc, tr - 1.0) < 0.0) w *= smoothstep(0.0, fe, cell.y);
    if (tileAt(tc, tr + 1.0) < 0.0) w *= smoothstep(0.0, fe, 1.0 - cell.y);
    vec2 tuv = (cell * ${TILE}.0 + ${MAP.padDeg.toFixed(2)}) / ${(TILE + 2 * MAP.padDeg).toFixed(2)};
    vec2 k = vec2(360.0, -180.0) / ${(TILE + 2 * MAP.padDeg).toFixed(2)};
    col = mix(col, textureGrad(uTiles, vec3(tuv, layer), dx * k, dy * k).rgb, w);
  }

  // grade: lift, saturate, contrast
  col = pow(col, vec3(0.9));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.22);
  col = (col - 0.5) * 1.08 + 0.52;

  vec3 V = normalize(uCam - vWorld);
  float ndl = max(dot(n, uLight), 0.0);
  float ndv = max(dot(n, V), 0.0);

  // light
  col *= 0.6 + 0.62 * ndl;
  // aerial haze toward the limb
  float rim = pow(1.0 - ndv, 3.0);
  col = mix(col, vec3(0.50, 0.72, 1.0), rim * 0.62);
  gl_FragColor = vec4(col, 1.0);
}`;

// Drawn once per highlighted country on the same sphere: a soft tint plus a white border.
const HI_FRAG = /* glsl */ `
uniform sampler2D uMask;
uniform vec4 uBounds; // lon0 lon1 lat0 lat1
uniform float uAmount;
uniform vec3 uTint;
uniform vec3 uLight;
uniform vec3 uCam;
varying vec3 vPos;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vPos);
  float lonD = degrees(atan(n.x, n.z));
  float latD = degrees(asin(clamp(n.y, -1.0, 1.0)));
  vec2 uv = vec2(mod(lonD - uBounds.x, 360.0) / (uBounds.y - uBounds.x), (latD - uBounds.z) / (uBounds.w - uBounds.z));
  float m = texture(uMask, clamp(uv, 0.0, 1.0)).r;
  float fw = fwidth(m) + 1e-4;
  if (uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  float line = (1.0 - smoothstep(0.0, fw * 1.6, abs(m - 0.5))) * uAmount * 0.8;
  float ndv = max(dot(n, normalize(uCam - vWorld)), 0.0);
  float shade = (0.6 + 0.62 * max(dot(n, uLight), 0.0)) * (1.0 - 0.62 * pow(1.0 - ndv, 3.0));
  vec3 fill = (uTint * 0.15 + 0.03) * m * uAmount;
  gl_FragColor = vec4((fill * (1.0 - line) + vec3(line)) * shade, line);
}`;

const ATMO_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const ATMO_FRAG = /* glsl */ `
uniform float uEdge;
uniform float uGain;
varying vec3 vN;
varying vec3 vV;
void main() {
  float d = dot(normalize(vN), normalize(vV));
  float i = smoothstep(0.0, uEdge, -d);
  i = pow(i, 2.4) * uGain;
  gl_FragColor = vec4(vec3(0.36, 0.62, 1.0) * i, i);
}`;

const ATMO_R = 1.05;

const loadTex = (url: string, renderer: THREE.WebGLRenderer) =>
  new Promise<THREE.Texture>((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      reject,
    );
  });

// Deterministic star field on a far sphere.
const makeStars = () => {
  const n = 1400;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let s = 12345;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos[i * 3] = r * Math.cos(th) * 60;
    pos[i * 3 + 1] = u * 60;
    pos[i * 3 + 2] = r * Math.sin(th) * 60;
    const b = 0.25 + Math.pow(rnd(), 3) * 0.75;
    col[i * 3] = b * 0.9;
    col[i * 3 + 1] = b * 0.95;
    col[i * 3 + 2] = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false });
  return new THREE.Points(g, m);
};

/** All sharp tiles in one array texture. */
const loadTiles = async (renderer: THREE.WebGLRenderer) => {
  const S = MAP.tilePx;
  const data = new Uint8Array(S * S * 4 * MAP.tiles.length);
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  for (let k = 0; k < MAP.tiles.length; k++) {
    const img = new Image();
    img.src = staticFile(`map/t${MAP.tiles[k]}_${S}.jpg`);
    await img.decode();
    ctx.drawImage(img, 0, 0);
    data.set(ctx.getImageData(0, 0, S, S).data, S * S * 4 * k);
  }
  const t = new THREE.DataArrayTexture(data, S, S, MAP.tiles.length);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};

type GlobeState = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  mat: THREE.ShaderMaterial;
  atmo: THREE.ShaderMaterial;
  hi: { code: string; mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[];
};

/** Country code -> how strongly to light it up (0..1), and in which colour. */
export type Highlight = Record<string, { amount: number; color: string }>;

export const Globe: React.FC<{ camera: THREE.PerspectiveCamera; hi: Highlight; atmo?: number }> = ({
  camera,
  hi,
  atmo = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef<GlobeState | null>(null);
  const [handle] = useState(() => delayRender('Loading globe textures', { timeoutInMilliseconds: 120000 }));
  const [ready, setReady] = useState(false);
  const released = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.setClearColor(0x000000, 0);
    let cancelled = false;
    Promise.all([
      loadTex(staticFile('map/base_4096.jpg'), renderer),
      loadTiles(renderer),
    ])
      .then(([base, tiles]) => {
        if (cancelled) return;
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: FRAG,
          uniforms: {
            uBase: { value: base },
            uTiles: { value: tiles },
            uIndex: { value: TILE_INDEX },
            uLight: { value: new THREE.Vector3(0, 0, 1) },
            uCam: { value: new THREE.Vector3(0, 0, 3) },
          },
        });
        const scene = new THREE.Scene();
        scene.add(makeStars());
        const sphere = new THREE.SphereGeometry(1, 384, 192);
        scene.add(new THREE.Mesh(sphere, mat));
        const hiMeshes = buildMasks().map((m) => {
          const hm = new THREE.ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: HI_FRAG,
            uniforms: {
              uMask: { value: m.tex },
              uBounds: { value: m.bounds },
              uAmount: { value: 0 },
              uTint: { value: new THREE.Color('#ffffff') },
              uLight: mat.uniforms.uLight,
              uCam: mat.uniforms.uCam,
            },
            transparent: true,
            depthWrite: false,
            depthFunc: THREE.LessEqualDepth,
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
          });
          const mesh = new THREE.Mesh(sphere, hm);
          mesh.renderOrder = 1;
          scene.add(mesh);
          return { code: m.code, mesh, mat: hm };
        });
        const edge = Math.cos(Math.asin(1 / ATMO_R));
        const atmoMat = new THREE.ShaderMaterial({
          vertexShader: ATMO_VERT,
          fragmentShader: ATMO_FRAG,
          uniforms: { uEdge: { value: edge }, uGain: { value: 1.1 } },
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const halo = new THREE.Mesh(new THREE.SphereGeometry(ATMO_R, 192, 96), atmoMat);
        halo.renderOrder = 2;
        scene.add(halo);
        st.current = { renderer, scene, mat, atmo: atmoMat, hi: hiMeshes };
        setReady(true);
      })
      .catch((err) => {
        cancelRender(err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    const s = st.current;
    if (!ready || !s) return;
    const u = s.mat.uniforms;
    for (const h of s.hi) {
      const v = hi[h.code];
      h.mesh.visible = !!v && v.amount > 0.002;
      if (!v) continue;
      h.mat.uniforms.uAmount.value = v.amount;
      h.mat.uniforms.uTint.value.set(v.color);
    }
    const L = lightDirFor(camera);
    u.uLight.value.set(L[0], L[1], L[2]);
    u.uCam.value.copy(camera.position);
    s.atmo.uniforms.uGain.value = 1.1 * atmo;
    s.renderer.render(s.scene, camera);
    if (!released.current) {
      released.current = true;
      continueRender(handle);
    }
  });

  return <canvas ref={canvasRef} width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }} />;
};
