// Puts the game where the phone shells look for it.
//
// The standalone build is already one html file with the character sheet baked
// in, so a WebView needs exactly that and nothing else: no asset paths to
// rewrite, no local server, no network permission.
//
// Run with `bun run mobile` (which builds the single file first).
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const from = join(root, 'release', 'paper-riot.html');
const outDir = join(root, 'mobile', 'www');

mkdirSync(outDir, { recursive: true });
const to = join(outDir, 'index.html');
copyFileSync(from, to);

const mb = (statSync(to).size / (1024 * 1024)).toFixed(2);
console.log(`mobile/www/index.html  ${mb} MB  (the shell's whole payload)`);
