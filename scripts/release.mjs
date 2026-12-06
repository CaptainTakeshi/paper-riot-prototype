// Ship a Paper Riot drop in one command.
//
//   bun run ship                  next patch: v0.1.0 -> v0.1.1
//   bun run ship --minor          next minor
//   bun run ship --major          next major
//   bun run ship --version 0.3.0  exact version
//   bun run ship --dry-run        build, then print the plan and stop
//   bun run ship --draft          file the release as a draft
//
// It builds the site and the single file, bumps the version in package.json,
// points the README download line at the new tag, commits, tags, pushes, creates
// the GitHub release and uploads release/paper-riot.html to it.
//
// Auth: GITHUB_TOKEN if set, otherwise the credential git already uses for
// github.com — the same one `git push` needs. It is read with `git credential
// fill` and never printed.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const assetName = 'paper-riot.html';
const assetPath = join(root, 'release', assetName);

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const draft = argv.includes('--draft');
const wanted = (() => {
  const i = argv.indexOf('--version');
  return i >= 0 ? argv[i + 1] : null;
})();

function fatal(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function step(message) {
  console.log(`\n▸ ${message}`);
}

const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' };

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: gitEnv }).trim();
  } catch (err) {
    const stderr = err.stderr ? err.stderr.toString().trim() : '';
    fatal(`git ${args.join(' ')} failed${stderr ? `:\n${stderr}` : ''}`);
  }
}

/** Same as git(), for the reads where "not set" is a normal answer. */
function tryGit(...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: gitEnv }).trim();
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Where this is going
// ---------------------------------------------------------------------------

const remote = git('remote', 'get-url', 'origin');
const slug = remote.match(/github\.com[:/]+([^/]+)\/([^/]+?)(?:\.git)?$/);
if (!slug) fatal(`origin does not look like a GitHub remote: ${remote}`);
const [, owner, repo] = slug;

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch !== 'main' && !dryRun) {
  fatal(`on branch "${branch}" — releases are cut from main`);
}

// Tags from earlier drops live on the remote. A fresh clone can have none, and
// then the "since last tag" notes come out empty without saying so.
tryGit('fetch', '--tags', '--quiet', 'origin');

// ---------------------------------------------------------------------------
// Version
// ---------------------------------------------------------------------------

const pkgPath = join(root, 'package.json');
const pkgText = readFileSync(pkgPath, 'utf8');
const pkg = JSON.parse(pkgText);
const current = pkg.version;

function bump(from, kind) {
  const [a, b, c] = from.split('.').map(Number);
  if (kind === 'major') return `${a + 1}.0.0`;
  if (kind === 'minor') return `${a}.${b + 1}.0`;
  return `${a}.${b}.${c + 1}`;
}

const kind = argv.includes('--major') ? 'major' : argv.includes('--minor') ? 'minor' : 'patch';

// A run that dies between the release commit and the tag leaves a commit called
// "Release vX" with nothing pointing at it. Pick that up instead of bumping again.
const headSubject = tryGit('log', '-1', '--pretty=%s');
const pending = (headSubject.match(/^Release v(\d+\.\d+\.\d+)$/) || [])[1] || null;
const pendingUntagged =
  pending !== null &&
  tryGit('tag', '--list', `v${pending}`) !== `v${pending}` &&
  tryGit('ls-remote', '--tags', 'origin', `refs/tags/v${pending}`) === '';

let next = wanted ?? bump(current, kind);
const resumed = Boolean(pendingUntagged && (!wanted || wanted === pending));
if (resumed) next = pending;

if (!/^\d+\.\d+\.\d+$/.test(next)) fatal(`"${next}" is not a version like 0.2.0`);
if (!wanted && !resumed) {
  const [a, b, c] = current.split('.').map(Number);
  const [x, y, z] = next.split('.').map(Number);
  if (x * 1e6 + y * 1e3 + z <= a * 1e6 + b * 1e3 + c) fatal(`${next} is not newer than ${current}`);
}
const tag = `v${next}`;

// ---------------------------------------------------------------------------
// State: a fresh drop, a retry after a failed upload, or neither?
// ---------------------------------------------------------------------------

const dirty = git('status', '--porcelain');
const tagLocal = git('tag', '--list', tag) === tag;
const tagRemote = git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`) !== '';
const tagExists = tagLocal || tagRemote;

if (dirty && !dryRun) {
  fatal(
    tagExists
      ? `tag ${tag} already exists but the tree is dirty; a retry has nothing to build\n\n${dirty}\n`
      : `working tree is not clean — commit or stash first:\n\n${dirty}\n`,
  );
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

if (!tagExists && !resumed) {
  const runner = process.versions.bun ? 'bun' : 'npm';
  step(`Building with ${runner}`);
  try {
    execSync(`${runner} run build`, { cwd: root, stdio: 'inherit' });
    execSync(`${runner} run standalone`, { cwd: root, stdio: 'inherit' });
  } catch {
    fatal('the build failed; nothing was tagged or published');
  }
}

const assetBytes = readFileSync(assetPath);
if (assetBytes.byteLength < 500_000) {
  fatal(`${assetName} is only ${assetBytes.byteLength} bytes — the standalone build looks broken`);
}

// ---------------------------------------------------------------------------
// Changelog, read before the release commit so it lists the actual work
// ---------------------------------------------------------------------------

const lastTag = tryGit('tag', '--list', 'v*', '--sort=-v:refname')
  .split('\n')
  .map((t) => t.trim())
  .find((t) => t && t !== tag);
let changes = '';
if (lastTag) {
  const log = tryGit('log', `${lastTag}..HEAD`, '--pretty=- %s', '--no-merges');
  if (log) changes = `### Since ${lastTag}\n\n${log}\n\n`;
}

const notes = [
  "**this ain't much — it's a prototype. a proof of concept.**",
  '',
  `The cutout-paper FPS in one file. Grab \`${assetName}\` below and open it: no install, no server, no internet. Same build as https://captaintakeshi.github.io/${repo}/.`,
  '',
  `${changes}The [README](https://github.com/${owner}/${repo}#readme) has the controls and the honest list of what is still jank. MIT licensed, except the character sheet.`,
  '',
].join('\n');

// ---------------------------------------------------------------------------
// Dry run: say what would happen, change nothing
// ---------------------------------------------------------------------------

if (dryRun) {
  step('Plan — nothing is committed, tagged, pushed or uploaded');
  console.log(`  version   ${current} -> ${next}  (${tag})`);
  console.log(`  repo      ${owner}/${repo} on ${branch}`);
  console.log(`  asset     release/${assetName}  ${assetBytes.byteLength} bytes`);
  if (tagExists) {
    console.log('  state     tag already exists — a real run would only retry the release and upload');
  } else if (resumed) {
    console.log(`  state     release commit for ${tag} is already on HEAD — a real run would tag and push it`);
  } else {
    console.log('  writes    package.json, README.md');
    console.log(`  commit    Release ${tag}`);
    console.log(`  push      ${branch} + ${tag}`);
  }
  console.log(`  release   POST /repos/${owner}/${repo}/releases  (${draft ? 'draft' : `tag ${tag}, latest`})`);
  console.log(`  upload    ${assetName} -> release asset`);
  console.log(`  readme    .../releases/download/${tag}/${assetName}`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Bump the version and the README link, commit, tag, push
// ---------------------------------------------------------------------------

const readmePath = join(root, 'README.md');
let readme = readFileSync(readmePath, 'utf8');
const linkPattern = /\(v\d+\.\d+\.\d+\)\]\(https:\/\/github\.com\/[^)\s]*\/releases\/download\/v\d+\.\d+\.\d+\/paper-riot\.html\)/;
if (!linkPattern.test(readme)) {
  fatal(
    'could not find the release download line in README.md — expected\n' +
      '[`paper-riot.html` (vX.Y.Z)](https://github.com/OWNER/REPO/releases/download/vX.Y.Z/paper-riot.html)',
  );
}

if (tagExists) {
  step(`Tag ${tag} already exists — retrying the release for it`);
} else {
  // Git needs an author for the commit and for the annotated tag; with none
  // configured, sign as the repo's GitHub account rather than refusing to ship.
  const author = tryGit('config', 'user.name') || owner;
  const email = tryGit('config', 'user.email') || `${owner}@users.noreply.github.com`;
  const as = ['-c', `user.name=${author}`, '-c', `user.email=${email}`];

  step(resumed ? `Finishing ${tag} from the release commit already on HEAD` : `Committing and tagging ${tag}`);
  if (!resumed) {
    pkg.version = next;
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
    readme = readme.replace(linkPattern, `(v${next})](https://github.com/${owner}/${repo}/releases/download/${tag}/${assetName})`);
    writeFileSync(readmePath, readme);
    git('add', '--', 'package.json', 'README.md', `release/${assetName}`);
    git(...as, 'commit', '-m', `Release ${tag}`);
  }
  git(...as, 'tag', '-a', tag, '-m', `Paper Riot prototype ${next}`);
  git('push', 'origin', branch);
  git('push', 'origin', tag);
  console.log(`  pushed ${git('rev-parse', '--short', 'HEAD')} and ${tag}`);
}

// ---------------------------------------------------------------------------
// GitHub release + asset
// ---------------------------------------------------------------------------

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    const out = execFileSync('git', ['credential', 'fill'], {
      cwd: root,
      encoding: 'utf8',
      input: 'protocol=https\nhost=github.com\n\n',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const line = out.split('\n').find((l) => l.startsWith('password='));
    if (line) return line.slice('password='.length).trim();
  } catch {
    // reported below
  }
  fatal('no GitHub credentials: set GITHUB_TOKEN, or sign in once so git can push to github.com');
}

const auth = token();
const api = `https://api.github.com/repos/${owner}/${repo}`;

/** JSON call; a 404 is answered with null so callers can probe. */
async function call(path, init = {}) {
  const res = await fetch(`${api}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${auth}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
  });
  const body = res.status === 204 ? '' : await res.text();
  if (res.status === 404) return null;
  if (!res.ok) fatal(`${init.method || 'GET'} ${path} -> ${res.status} ${body.slice(0, 400)}`);
  return body ? JSON.parse(body) : null;
}

step('Creating the release');
let release = await call(`/releases/tags/${tag}`);
if (release) {
  console.log(`  ${tag} already has a release; reusing it`);
} else {
  release = await call('/releases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tag_name: tag,
      target_commitish: branch,
      name: `Paper Riot prototype ${next}`,
      body: notes,
      draft,
      prerelease: false,
      ...(draft ? {} : { make_latest: 'true' }),
    }),
  });
  console.log(`  ${release.html_url}`);
}

step(`Uploading ${assetName}`);
for (const old of release.assets ?? []) {
  if (old.name === assetName) {
    await call(`/releases/assets/${old.id}`, { method: 'DELETE' });
    console.log('  removed the previous copy of the asset');
  }
}

const upload = await fetch(`${release.upload_url.replace('{?name,label}', '')}?name=${assetName}`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${auth}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'text/html',
  },
  body: assetBytes,
});
if (!upload.ok) fatal(`asset upload -> ${upload.status} ${(await upload.text()).slice(0, 400)}`);
const uploaded = await upload.json();
if (uploaded.size !== assetBytes.byteLength) {
  fatal(`uploaded ${uploaded.size} bytes but the file is ${assetBytes.byteLength}`);
}

console.log(`\n✔ ${tag} is out.`);
console.log(`  release  ${release.html_url}`);
console.log(`  download ${uploaded.browser_download_url}`);
console.log(`  play     https://captaintakeshi.github.io/${repo}/`);
