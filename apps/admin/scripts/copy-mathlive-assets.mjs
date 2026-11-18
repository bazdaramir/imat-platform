// Copies MathLive's fonts into public/ so they are served from our own origin (rule 5: no CDN).
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(here, '..');
// Older releases keep the fonts in dist/, newer ones next to the package root.
const candidates = [
  join(app, 'node_modules', 'mathlive', 'fonts'),
  join(app, 'node_modules', 'mathlive', 'dist', 'fonts'),
];
const src = candidates.find((c) => existsSync(c)) ?? candidates[0];
const dest = join(app, 'public', 'mathlive', 'fonts');

if (!existsSync(src)) {
  console.error(`MathLive fonts not found at ${src}. Run pnpm install.`);
  process.exit(1);
}
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('MathLive fonts copied to public/mathlive/fonts');
