import { Config } from '@remotion/cli/config';

Config.setEntryPoint('./src/index.ts');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
Config.setCrf(20);
// WebGL backend: the GPU on Mac and Windows, software on Linux servers. Override with REMOTION_GL.
Config.setChromiumOpenGlRenderer((process.env.REMOTION_GL as 'angle') ?? (process.platform === 'linux' ? 'swangle' : 'angle'));
