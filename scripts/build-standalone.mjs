// Packs the finished Vite build into ONE html file, so the whole prototype can
// be downloaded and double-clicked instead of served. The game is a single
// canvas plus one character sheet, so there is nothing else to carry.
//
// Run with `bun run release` (build first, then this).
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, 'dist');

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const assets = join(dist, 'assets');
const scriptName = readdirSync(assets).find((f) => f.endsWith('.js'));
if (!scriptName) throw new Error('no built script in dist/assets — run `bun run build` first');

const spritePath = join(dist, 'characters', 'female.png');
const sprite = readFileSync(spritePath).toString('base64');

// The character sheet is the only fetched file. It becomes a data URL, which
// `new URL(src, document.baseURI)` in the game leaves alone because it is
// already absolute.
let code = readFileSync(join(assets, scriptName), 'utf8');
const spriteRefs = code.split('characters/female.png').length - 1;
if (spriteRefs !== 1) throw new Error(`expected one character sheet reference, found ${spriteRefs}`);
code = code.replace('characters/female.png', `data:image/png;base64,${sprite}`);

// An inline module must not contain a literal closing script tag.
if (code.includes('</script')) throw new Error('build contains </script and cannot be inlined as-is');

const tag = new RegExp(`<script[^>]*src="[^"]*${scriptName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*></script>`);
if (!tag.test(html)) throw new Error(`could not find the built script tag for ${scriptName}`);

const inlined = html.replace(tag, `<script type="module">\n${code}\n</script>`);

// The page's download link points at a sibling file that a single downloaded
// file does not have, so it comes out of the offline build.
const out = inlined.replace(/<a id="download"[\s\S]*?<\/a>\s*/, '');
if (out === inlined) throw new Error('download link not found to strip');

// A downloaded file has no sibling manifest to fetch, and the browser would say
// so in the console on every open.
const quiet = out.replace(/\s*<link rel="manifest"[^>]*>/, '');

const releaseDir = join(root, 'release');
mkdirSync(releaseDir, { recursive: true });
const releaseFile = join(releaseDir, 'paper-riot.html');
writeFileSync(releaseFile, quiet);

// Also drop it in dist, so the pages build serves it as a download too.
copyFileSync(releaseFile, join(dist, 'paper-riot.html'));

const mb = (statSync(releaseFile).size / (1024 * 1024)).toFixed(2);
console.log(`release/paper-riot.html  ${mb} MB  (self-contained, opens offline)`);
