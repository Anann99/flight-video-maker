// The finished end card as a PNG, for a cover image or a story post.
import path from 'node:path';
import { loadFilm, prep, renderStills, root } from './lib.mjs';
prep();
const { DURATION } = await loadFilm();
await renderStills([{ frame: DURATION - 6, output: path.join(root, 'out/poster.png') }]);
console.log('wrote out/poster.png');
