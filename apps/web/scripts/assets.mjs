// Copies files the browser app needs to serve as-is: PowerSync's database workers and the font.
import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
// Walk up from the package entry to its folder (package.json is not exported).
const pkgDir = (entry, name) => { const p = require.resolve(entry); return p.slice(0, p.lastIndexOf(name) + name.length); };
const ps = pkgDir('@powersync/web', '@powersync/web');
const fonts = pkgDir('@fontsource/atkinson-hyperlegible/400.css', '@fontsource/atkinson-hyperlegible');

cpSync(path.join(ps, 'dist', 'worker'), 'public/@powersync', { recursive: true });
mkdirSync('public/fonts', { recursive: true });
for (const w of ['400', '700'])
  cpSync(path.join(fonts, 'files', `atkinson-hyperlegible-latin-${w}-normal.woff2`), `public/fonts/atkinson-${w}.woff2`);
// The small AI in the browser (MediaPipe GenAI, runs Gemma on the computer's graphics chip via WebGPU).
const genai = pkgDir('@mediapipe/tasks-genai', '@mediapipe/tasks-genai');
cpSync(path.join(genai, 'wasm'), 'public/mediapipe-genai', { recursive: true });
// The parents' intro video. One copy lives with the phone app; the browser app serves the same file.
cpSync('../mobile/assets/intro.mp4', 'public/intro.mp4');
console.log('Copied PowerSync workers, fonts, the AI runtime and the intro video to public/');
