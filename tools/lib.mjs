// Shared by the scripts: run the prep step, bundle once, render stills and contact sheets.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import { build } from 'esbuild';
import sharp from 'sharp';

export const root = path.resolve(import.meta.dirname, '..');
export const gl = process.env.REMOTION_GL ?? (process.platform === 'linux' ? 'swangle' : 'angle');

export const prep = () => execFileSync(process.execPath, [path.join(root, 'tools/prep.mjs')], { stdio: 'inherit' });

/** Loads the film's own timing and camera code in Node, so scripts and film can never disagree. */
export const loadFilm = async () => {
  const outfile = path.join(root, 'out/.film.mjs');
  await build({
    stdin: {
      contents: "export * from './src/lib/timeline'; export { cameraAt } from './src/lib/camPath'; export { makeCamera, makeProjector } from './src/lib/camera'; export { planeStateAt, Overlay } from './src/components/Overlay';",
      resolveDir: root,
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    jsx: 'transform',
    logLevel: 'error',
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    plugins: [{ name: 'fonts', setup: (b) => {
      b.onResolve({ filter: /design\/fonts$/ }, () => ({ path: 'fonts', namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: "export const FONT = { sans: 'sans', mono: 'mono' };" }));
    } }],
  });
  return import(`${pathToFileURL(outfile)}?t=${Date.now()}`);
};

export const renderStills = async (shots, { scale = 1 } = {}) => {
  fs.mkdirSync(path.join(root, 'out'), { recursive: true });
  const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public'), outDir: path.join(root, 'out/.bundle') });
  const chromiumOptions = { gl };
  const browser = await openBrowser('chrome', { chromiumOptions });
  try {
    const composition = await selectComposition({ serveUrl, id: 'Main', puppeteerInstance: browser, chromiumOptions });
    const queue = [...shots];
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift())
        await renderStill({ composition, serveUrl, output: s.output, frame: s.frame, scale, imageFormat: s.output.endsWith('.png') ? 'png' : 'jpeg', puppeteerInstance: browser, chromiumOptions, timeoutInMilliseconds: 120000 });
    };
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    await browser.close({ silent: true });
  }
};

/** One labelled image with every still on it. */
export const sheet = async (shots, output, cols = 6) => {
  const w = 300;
  const h = 533;
  const cells = await Promise.all(
    shots.map(async (s, i) => ({
      input: await sharp(s.output)
        .resize(w, h)
        .composite([{ input: Buffer.from(`<svg width="${w}" height="34"><rect width="${w}" height="34" fill="#000" opacity="0.8"/><text x="8" y="24" font-family="sans-serif" font-size="19" fill="#ffdc00">${s.frame}  ${s.label.replace(/[<&>]/g, '')}</text></svg>`), left: 0, top: 0 }])
        .toBuffer(),
      left: (i % cols) * w,
      top: Math.floor(i / cols) * h,
    })),
  );
  await sharp({ create: { width: w * Math.min(cols, shots.length), height: h * Math.ceil(shots.length / cols), channels: 3, background: '#000' } })
    .composite(cells)
    .jpeg({ quality: 88 })
    .toFile(output);
};
