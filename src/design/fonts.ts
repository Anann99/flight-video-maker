import { loadFont as loadInter } from '@remotion/google-fonts/InterTight';
import { loadFont as loadMono } from '@remotion/google-fonts/JetBrainsMono';

const inter = loadInter('normal', { weights: ['500', '600', '700', '800', '900'], subsets: ['latin', 'latin-ext'] });
const mono = loadMono('normal', { weights: ['400', '500', '700', '800'], subsets: ['latin', 'latin-ext'] });

export const FONT = {
  sans: `${inter.fontFamily}, system-ui, sans-serif`,
  mono: `${mono.fontFamily}, ui-monospace, monospace`,
};
