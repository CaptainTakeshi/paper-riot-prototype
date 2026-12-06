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
[`paper-riot.html` (v0.3.5)](https://github.com/CaptainTakeshi/paper-riot-prototype/releases/download/v0.3.5/paper-riot.html)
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
- **Shops you can walk into** — three storefronts on the strip just up from
  where you spawn. *Palmetto Gun & Pawn* sells the wheels' hardware,
  *Sweatport Threads* sells shirts and pants your character keeps wearing, and
  *El Papi's Cuban* sells health. Walk up to the sign, `E` to go in, aim at a
  card on the counter and `E` (or click) to buy, `ESC` to leave. The insides are
  real rooms on the paper floor: walls, a counter, a clerk and a price card per
  item — and the street freezes while you are in one.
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
| `E` | talk / get in / enter a shop / buy / get out |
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

- **The live run is not saved.** Close the tab mid-wave and that run is gone.
  What does survive is the career — best wave, best score, bodies dropped and the
  guns you have found — kept in `localStorage` next to the options and written on
  the title card and the death screen. A finished wave is banked the moment the
  ring empties, so the wave you actually cleared is never lost.
- No multiplayer, no accounts, nothing online. It is one HTML file with no server
  behind it; that is the design, not an oversight.
- **Balance is set against a table, not a mood.** Every gun's damage, magazine and
  rate come from the same two anchors — hits to drop a walker (60 hp) and hits to
  drop a bruiser (150 hp) — so a gun's tier is readable before you fire it:

  | gun | dmg | rate/s | dps | walker | cop (80) | bruiser |
  | --- | --- | --- | --- | --- | --- | --- |
  | TAPE PISTOL | 30 | 6.5 | 195 | 2 | 3 | 5 |
  | SWAMP SMG | 20 | 12 | 240 | 3 | 4 | 8 |
  | POCKET BUZZ | 12 | 18 | 216 | 5 | 7 | 13 |
  | GATOR BREACHER | 95 | 1.7 | 162 | 1 | 1 | 2 |
  | SALTWATER SIX | 72 | 2.0 | 144 | 1 | 2 | 3 |
  | PALMETTO AR | 42 | 8 | 336 | 2 | 2 | 4 |
  | BAYOU LEVER | 100 | 1.5 | 150 | 1 | 1 | 2 |
  | DOUBLE TROUBLE | 150 | 1.3 | 195 | 1 | 1 | 1 |

  The numbers live in `src/inventory.ts`. Rate is rounds a second and dps ignores
  the reload, so the magazine is the other half of the trade: the double barrel
  wins its bruiser in one and then stands there empty.
- **Cops escalate on your tab, not a schedule.** The wanted level is the only
  thing that decides what the law carries — no heat, a revolver; two stars, a
  double barrel; four, a rifle — and heat only comes from what you did: a dead
  cop, a dead civilian. Wave cops draw from the same ladder, so a run's first one
  always has a revolver and rifles only turn up after you have dropped four.
- **A wave walks in on open paper.** Ring spawns test dry ground and clear walls
  and widen the ring instead of dropping a body inside a shopfront, so wave mode
  cannot hand you a ring you have no way to reach.
- Sound starts on your first real gesture — a click, a key or a tap, wherever it
  lands — because browsers will not start an audio context before one.
- Pointer lock is refused inside an iframe or a preview pane. The game says so on
  the first run; drag-to-look carries it from there.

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
