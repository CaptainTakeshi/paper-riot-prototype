import { PAL, VIEW_H, VIEW_W } from './config';
import { Game } from './game';
import { Intro } from './intro';
import { IntroAudio } from './intro-audio';
import { paperText } from './paper';
import { unlockAudio } from './ring';
import { SETTINGS, resScale, sensMul } from './settings';
import { Touch } from './touch';

const canvas = document.getElementById('game') as HTMLCanvasElement;

canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;

const game = new Game();

// A framed page (a preview pane, an embedded build) will not hand over the
// pointer, and no gesture changes its mind. The first run says so once rather
// than letting the mouse look broken; a lock refused later is caught by the
// pointerlockerror listener below.
game.pointerLockBlocked = window.self !== window.top;

/**
 * The reel plays the first time the tab is opened, then stays out of the way
 * of reloads; a new session (a new tab) gets it again.
 */
const INTRO_SEEN = 'paper-riot:intro-seen';
function isFirstLaunch(): boolean {
  try {
    if (sessionStorage.getItem(INTRO_SEEN)) return false;
    sessionStorage.setItem(INTRO_SEEN, '1');
    return true;
  } catch {
    return true;
  }
}

const intro = new Intro();
const introAudio = new IntroAudio();

// A reload in the same session opens with the reel already over.
if (!isFirstLaunch()) intro.skip();

// The pause menu can ask for the reel again at any point in a run.
game.onReplayIntro = () => intro.reset();

/** Any click or key during the reel just ends it and hands over to the game. */
function skipsIntro(): boolean {
  if (intro.done) return false;
  intro.skip();
  return true;
}

const SENS_LOCKED = 0.0024;
const SENS_DRAG = 0.0030;
let dragging = false;
let mapDragging = false;

const touch = new Touch();
// The overlay drives the same key set the keyboard does, so one movement path
// serves both and no game code had to learn about fingers.
touch.onKey = (key, down) => {
  if (down) game.keys.add(key);
  else game.keys.delete(key);
};
// With no overlay up a tap is a click: the reel, the menus, a respawn, the map.
touch.onTap = (x, y) => {
  if (skipsIntro()) return;
  press(x, y, 0);
};

/**
 * Where a pointer event lands in 1280x720 game units, kept on the game so the
 * menu draws its hover from the same spot. Every click reads its own position: a
 * click with no fresh hover first (a fast second click, or one on a panel that
 * has just appeared under the cursor) used to be tested against the old spot and
 * swallowed.
 */
function aim(ev: MouseEvent): void {
  const r = canvas.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  game.mouseX = ((ev.clientX - r.left) / r.width) * VIEW_W;
  game.mouseY = ((ev.clientY - r.top) / r.height) * VIEW_H;
}

function requestLock(ev: MouseEvent): void {
  // Only a real gesture may take the pointer: a framed preview refuses it and
  // a synthetic click has no user activation, and both log a browser error.
  if (!ev.isTrusted || window.self !== window.top) return;
  try {
    const r = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (r && typeof r.catch === 'function') r.catch(() => undefined);
  } catch {
    // Pointer lock is optional; dragging still turns the camera.
  }
}

// Sound is handed over on the first real gesture, whatever it is: a click, a key
// or a tap. Waiting for one particular click made the opening feel broken for
// anyone who pressed a key first.
for (const type of ['pointerdown', 'keydown', 'touchstart']) {
  window.addEventListener(
    type,
    () => {
      if (SETTINGS.sound) unlockAudio();
    },
    { passive: true },
  );
}

/**
 * A press at a point in game units: what a click and a tap do. The mouse path
 * calls it after taking the pointer, the touch path calls it whenever no
 * on-screen control is under the finger.
 */
function press(x: number, y: number, button: number): void {
  game.mouseX = x;
  game.mouseY = y;
  if (game.mapOpen) {
    if (button === 0) {
      mapDragging = true;
      game.mapDragStart(x, y);
    }
    return;
  }
  if (game.phoneOpen) {
    if (button === 0) game.phoneClick(x, y);
    return;
  }
  if (game.mode === 'paused') {
    game.uiClick(x, y);
    return;
  }
  if (game.talkNpc) {
    if (button === 0) game.interact();
    return;
  }
  if (game.wheelOpen) return;
  // The title card: the continue plate resumes, anywhere else is a new run.
  if (game.mode === 'title') {
    game.titleClick(x, y);
    return;
  }
  if (game.mode === 'customize') {
    game.start();
    return;
  }
  if (game.mode === 'over') {
    game.respawn();
    return;
  }
  // In a shop the trigger buys: the crosshair picks the card, the click takes it.
  if (game.interior) {
    if (button === 0) game.interiorBuy();
    return;
  }
  dragging = true;
  if (button === 0) game.shootHeld = true;
}

canvas.addEventListener('mousedown', (ev) => {
  aim(ev);
  // The browser only grants sound after a real gesture; this is that gesture.
  // With sound switched off there is nothing to buy, so the click just skips.
  const arming = ev.isTrusted && !intro.armed && SETTINGS.sound;
  if (ev.isTrusted) {
    unlockAudio();
    intro.armed = true;
  }
  // On the reel the first click buys the sound, and only the next one skips.
  if (!intro.done && arming) return;
  if (skipsIntro()) return;
  press(game.mouseX, game.mouseY, ev.button);
  if (!game.pointerLocked && game.mode === 'playing' && !game.interior && !game.mapOpen && !game.phoneOpen) {
    requestLock(ev);
  }
});

window.addEventListener('mouseup', () => {
  dragging = false;
  mapDragging = false;
  game.shootHeld = false;
});

canvas.addEventListener(
  'wheel',
  (ev) => {
    if (!game.mapOpen) return;
    ev.preventDefault();
    aim(ev);
    game.mapZoomAt(game.mouseX, game.mouseY, ev.deltaY < 0 ? 1.2 : 1 / 1.2);
  },
  { passive: false },
);

window.addEventListener('mousemove', (ev) => {
  aim(ev);
  if (game.mapOpen) {
    if (mapDragging) game.mapDragMove(game.mouseX, game.mouseY);
    return;
  }
  if (game.wheelOpen) {
    if (game.pointerLocked) game.wheelMove(ev.movementX, ev.movementY);
    return;
  }
  if (game.talkNpc) return;
  if (game.mode !== 'playing') return;
  const sens = sensMul();
  if (game.pointerLocked) game.lookBy(ev.movementX * SENS_LOCKED * sens, ev.movementY * SENS_LOCKED * sens);
  else if (dragging) game.lookBy(ev.movementX * SENS_DRAG * sens, ev.movementY * SENS_DRAG * sens);
});

document.addEventListener('pointerlockchange', () => {
  game.pointerLocked = document.pointerLockElement === canvas;
  // The page's download link can't be clicked with the mouse captured, so it
  // fades out for the run and returns the moment the pointer is let go.
  document.body.classList.toggle('locked', game.pointerLocked);
});

document.addEventListener('pointerlockerror', () => {
  game.pointerLockBlocked = true;
  // Only a run in progress needs telling; a menu would eat the line.
  if (game.mode === 'playing') {
    game.bannerT = 2.8;
    game.bannerText = 'DRAG TO LOOK — POINTER LOCK REFUSED';
  }
});

canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

window.addEventListener('keydown', (ev) => {
  const key = ev.key.toLowerCase();

  if (skipsIntro()) return;

  // Space is the handbrake and Tab swaps pages; neither should move the focus.
  if (key === ' ' || key === 'tab') ev.preventDefault();

  // A shop is a room: the keyboard walks it and E is the counter, but the
  // wheel, the phone, the map and the trigger all belong to the street.
  if (game.interior) {
    if (key === 'escape' || key === 'q') {
      game.leaveInterior();
      return;
    }
    if (key === 'e' || key === 'enter') {
      game.interact();
      return;
    }
    if (key === 'tab' || key === 'p' || key === 'm' || key === 'r' || key === 'v') return;
  }

  if (game.phoneOpen) {
    if (key === 'p' || key === 'escape') game.closePhone();
    else if (key === 'enter') game.answerCall();
    return;
  }

  if (game.mapOpen) {
    if (key === 'm' || key === 'escape') {
      game.closeMap();
      return;
    }
    if (key.startsWith('arrow')) ev.preventDefault();
    if (key === 'w' || key === 'a' || key === 's' || key === 'd' || key.startsWith('arrow')) {
      game.keys.add(key);
    }
    return;
  }

  // The pause menu owns the keyboard while it is up.
  if (game.mode === 'paused') {
    game.uiKey(key);
    return;
  }

  // The title card opens the changing room, on any of the usual keys. C is the
  // one that picks up the run a closed tab left behind.
  if (game.mode === 'title') {
    if (key === 'c') game.resumeRun();
    else if (key === 'enter' || key === ' ' || key === 'escape') game.toCustomize();
    return;
  }

  // A ringing handset can be picked up without opening the phone.
  if (game.incoming && !game.talkNpc && key === 'enter') {
    game.answerCall();
    return;
  }

  if (key === 'tab') {
    // Held, not tapped: the wheel is up while the key is down and the spoke is
    // taken when it comes back up.
    if (!ev.repeat) game.openWheel();
    return;
  }
  if (game.talkNpc) {
    if (key === 'e' || key === 'enter') game.interact();
    if (key === 'escape') game.endTalk();
    return;
  }
  if (game.wheelOpen) {
    if (key === 'escape') game.closeWheel(false);
    return;
  }
  if (key === 'p') {
    game.togglePhone();
    return;
  }
  if (key === 'm') {
    game.toggleMap();
    return;
  }
  if (key === 'e') {
    game.interact();
    return;
  }

  if (game.mode === 'customize') {
    if (key === 'arrowup') {
      ev.preventDefault();
      game.stepRow(-1);
    } else if (key === 'arrowdown') {
      ev.preventDefault();
      game.stepRow(1);
    } else if (key === 'arrowleft') {
      ev.preventDefault();
      game.changeOption(-1);
    } else if (key === 'arrowright') {
      ev.preventDefault();
      game.changeOption(1);
    } else if (key === 'enter') {
      game.start();
    }
    return;
  }

  if (key === 'escape') {
    if (document.pointerLockElement) document.exitPointerLock();
    if (game.mode === 'playing') game.openPause();
    return;
  }
  if (key === 'enter') {
    if (game.mode === 'over') game.respawn();
    return;
  }
  if (key === 'r') {
    game.reload();
    return;
  }
  if (key === 'v') {
    game.toggleView();
    return;
  }
  if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright') {
    ev.preventDefault();
  }
  game.keys.add(key);
});

window.addEventListener('keyup', (ev) => {
  const key = ev.key.toLowerCase();
  if (key === 'tab') {
    game.closeWheel();
    return;
  }
  game.keys.delete(key);
});

// A tab going away is the one moment the run has to be written down: hiding it,
// closing it, or losing it to a phone switching apps.
for (const type of ['pagehide', 'beforeunload']) {
  window.addEventListener(type, () => game.persistRun());
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') game.persistRun();
});

window.addEventListener('blur', () => {
  game.keys.clear();
  game.shootHeld = false;
  touch.release();
  // A wheel held open across an alt-tab would keep the run in slow motion with
  // the key stuck down: put it away instead of equipping whatever was under it.
  game.closeWheel(false);
  dragging = false;
  mapDragging = false;
});

const vignette = ctx.createRadialGradient(
  VIEW_W / 2,
  VIEW_H / 2,
  VIEW_H * 0.4,
  VIEW_W / 2,
  VIEW_H / 2,
  VIEW_H * 1.0,
);
vignette.addColorStop(0, 'rgba(24,18,14,0)');
vignette.addColorStop(1, 'rgba(24,18,14,0.32)');

/**
 * Keep the backing store at the chosen render resolution, packing the sheet.
 * It also follows the displayed size: on a window wider than 1280 the browser
 * used to stretch the finished frame, which softened every drawn line.
 */
let curScale = 0;
function fitCanvas(): number {
  const s = resScale();
  if (s !== curScale) {
    curScale = s;
    canvas.width = Math.round(VIEW_W * s);
    canvas.height = Math.round(VIEW_H * s);
  }
  return s;
}

let last = performance.now();
let fps = 0;
let fpsT = 0;
let fpsN = 0;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // Give the effects bed to the audio thread as soon as there is a running
  // context, so the first burst of a run is not the sound that pays for it.
  game.sfx.warmUp();

  // Everything is laid out in 1280x720 paper units; the resolution setting only
  // changes how many pixels carry it.
  const scale = fitCanvas();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  // The reel's clock is advanced first, so this frame's sound and picture are
  // both read from the same reading of it instead of from the frame before.
  if (!intro.done) intro.update(now);
  const onReel = !intro.done;
  introAudio.sync(onReel ? intro.t : null);

  // A menu over the overlay must not leave a thumb's movement held down.
  if (!touch.up(game) && touch.holding()) touch.dropKeys();

  if (onReel) {
    // The reel freezes the run, so nothing else would drive the weather down:
    // a replay begun in the rain played under the whole film, and a strike in
    // flight rang on over the studio card.
    game.sound.setRain(0);
    game.sound.silence();
    intro.draw(ctx);
    // The reel is a picture like any other, so the setting holds on it too.
    if (SETTINGS.hdr) game.hdr.apply(ctx, dt, game.hour);
  } else {
    game.update(dt);
    game.render(ctx, dt);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    touch.draw(ctx, game);
  }

  fpsT += dt;
  fpsN += 1;
  if (fpsT >= 0.35) {
    fps = Math.round(fpsN / fpsT);
    fpsT = 0;
    fpsN = 0;
  }
  // The counter shares the corner with the map's control hints, so it steps
  // aside while the map is up.
  if (SETTINGS.fps && fps > 0 && !game.mapOpen && intro.done) {
    paperText(ctx, `${fps} FPS`, VIEW_W - 24, VIEW_H - 16, 12, PAL.paper, {
      align: 'right',
      shadow: 0.4,
      stroke: PAL.ink,
    });
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Phones want the whole screen and the long edge: both are best-effort (iPhone
// Safari has no element fullscreen) and neither is needed to play.
let askedFullscreen = false;
canvas.addEventListener('pointerdown', (ev) => {
  if (askedFullscreen || ev.pointerType === 'mouse') return;
  askedFullscreen = true;
  try {
    const el = document.documentElement;
    // Orientation lock is not in the DOM typings, and not every browser has it.
    const orientation = screen.orientation as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
      | undefined;
    void el.requestFullscreen?.().then(() => orientation?.lock?.('landscape')).catch(() => undefined);
  } catch {
    // A phone that will not go fullscreen still plays.
  }
});

touch.attach(canvas, game);
