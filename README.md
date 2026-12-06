# PAPER RIOT — prototype

> **this ain't much.**
> it's a prototype. a proof of concept, really. a look behind the curtain at the
> cutout-paper look I'm building into a proper engine. nothing here is final,
> nothing here is balanced, and half of it exists because it was fun to draw.

A 2D first-person shooter made of construction paper. Everything you see is
drawn in code at runtime — flat fills, torn edges, stop-motion timing at about
12 frames a second. Walk a fake Florida, shoot paper people, drive, swim, answer
the phone, watch the sun go down and the weather turn.

You can play it in a browser or download one file and double-click it. Free,
obviously. It was never going to be anything else.

---

## Play it

**In the browser, right now:**

### ▶ https://captaintakeshi.github.io/paper-riot-prototype/

**Offline, one file:** download
[`paper-riot.html` (v0.3.4)](https://github.com/CaptainTakeshi/paper-riot-prototype/releases/download/v0.3.4/paper-riot.html)
and open it. That's the release asset, pinned to the tag — the
[releases page](https://github.com/CaptainTakeshi/paper-riot-prototype/releases)
has it too. About 1.2 MB, no install, no server, no internet. Everything —
code, art, the character sheet — is inside that one file. Same build the site
serves at `/paper-riot.html`.

The game page has a **DOWNLOAD THE GAME** button in the top-right corner that
grabs that exact file. It fades away once the mouse is captured and comes back
when you let go, so it doesn't sit on the HUD.

**From source** (see [Run it yourself](#run-it-yourself)).

Desktop with a mouse, please. It runs without pointer lock (drag to look) but
it's a lot nicer with it. Chrome, Edge or Firefox.

---

## What's actually in it

- **Cutout look** — 1280×720, flat paper colours, every edge hand-torn, every
  piece put down a pixel or two off where it was last frame.
- **Character creator** — skin, hair, shirt, pants. Picks carry into the run.
- **Two ways to play**
  - `OPEN STREET` — a 6000-unit sheet of fake Florida, nine districts, traffic
    that stops at signals, pedestrians, cops, boats, weather, a day cycle.
  - `WAVE RIOT` — arena mode. Clear a wave, the next one moves in.
- **Guns** — eight of them, earned rather than given: you start with the tape
  pistol, and the swamp SMG, gator breacher, palmetto AR, saltwater six, pocket
  buzz, bayou lever and double trouble come off the paper people who drop them.
  Weapon wheel on `TAB`, reload on `R`, bullet holes and blood stay where you
  put them.
- **Getting around** — walk, sprint, crouch, swim, drive sedans/pickups/vans,
  take a boat out.
- **A phone** (`P`) — apps, jobs, a map, bail bonds when the cops get interested.
- **A map** (`M`) — drag to pan, wheel to zoom, drag a route.
- **Weather and light** — squalls roll in off the water, lightning, sun showers,
  morning through sunset into night, lens flare and bloom when the sun is in
  frame.
- **Sound** — synthesized on the fly, no audio files. Music, ambience, effects
  with separate volumes.
- **Options** — resolution, draw distance, shadows, weather, grain, shake,
  minimap, FPS, mouse sensitivity, day speed. Saved to `localStorage`.

## Controls

| Key | Does |
| --- | --- |
| `W A S D` | walk / drive |
| mouse | look (drag if pointer lock is refused) |
| left click | fire — hold to keep firing |
| `R` | reload |
| `E` | talk / get in / get out |
| `TAB` | weapon wheel (hold) |
| `V` | first / third person |
| `P` | phone |
| `M` | map |
| `SPACE` | jump / handbrake / dive |
| `CTRL` or `C` | crouch |
| `ESC` | pause / options |

The opening reel plays once per tab. Click for sound, any key skips it. You can
replay it from the pause menu.

---

## Known jank (the honest list)

This is a prototype, so:

- No saves and no progression. Close the tab and the run is gone.
- No multiplayer, no accounts, nothing online.
- Enemy and weapon balance is whatever felt right on the day it was written.
- Cops escalate because they were told to, not because the numbers are fair.
- The wave mode can corner you in geometry that open street doesn't.
- Audio starts only after a click, because browsers require a gesture.
- Pointer lock is refused inside an iframe or a preview pane — drag-to-look is
  the fallback and it works fine.

If something breaks, it's a prototype. That's the deal.

---

## Run it yourself

Needs [Bun](https://bun.sh) (or use npm with the same script names).

```bash
bun install
bun run dev        # http://127.0.0.1:5176
```

Build the site and the single-file download:

```bash
bun run release
```

That writes:

- `dist/` — the normal built site (`index.html` + hashed JS + the character sheet)
- `release/paper-riot.html` — the whole game in one file, tracked in git on purpose
- `dist/paper-riot.html` — the same file, served by Pages as a download

`bun run build` alone stops at `dist/` if you don't want the single-file pack.
The packer is `scripts/build-standalone.mjs`: it inlines the bundle and turns the
character sheet into a data URL.

### Shipping a drop

```bash
bun run ship                  # next patch: v0.1.0 -> v0.1.1
bun run ship --minor          # next minor
bun run ship --major          # next major
bun run ship --version 0.3.0  # exact version
bun run ship --dry-run        # build, print the plan, change nothing
bun run ship --draft          # file the release as a draft
```

One command builds the site and the single file, bumps `package.json`, points the
README download line at the new tag, commits, tags, pushes, creates the release
and uploads `release/paper-riot.html` to it.

It needs GitHub credentials: `GITHUB_TOKEN` if set, otherwise the credential git
already uses for `github.com` (the one `git push` needs) — read through
`git credential fill`, never printed. Run it from `main` with a clean tree. If
the API step fails after the push, run the same command again: it finds the
existing tag and only retries the release and the upload.

### How the published copy works

`.github/workflows/deploy-pages.yml` builds the site and the single file on every
push to `main` and publishes them to GitHub Pages. If Pages is ever switched off:
repo → Settings → Pages → Source: **GitHub Actions**, then re-run the `play`
workflow.

This repo is deliberately standalone. It shares the look and the timing with the
engine I'm building, but it is not part of that repo and never gets pushed there.

---

## Licence

MIT — see [LICENSE](LICENSE). Take it, fork it, pull it apart, ship pieces of
it, build something on it. Just keep the copyright notice.

The one exception is the character sheet in `public/characters/female.png`:
that isn't mine to license and isn't covered — swap it for your own.

---

## Where this sits

This is a standalone slice of a much bigger thing. It shares the paper-cutout
rendering, the stop-motion timing and the flat-colour palette with the engine I'm
actually building — but it is not that engine, it's a canvas sketch of it, kept
in its own repo so the real one stays clean.

It's here as a treat: a behind-the-scenes look at what the look is going to be,
before any of it is finished.

Fake state, fake districts, fake brands. A joke about a game I like. Not
affiliated with anybody. All art is drawn in code except the one character sheet
in `public/characters/female.png`.
