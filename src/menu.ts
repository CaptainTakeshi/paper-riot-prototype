// Pause menu and options screen. Layout, hit-testing and drawing live together
// so a chip you can click is always a chip you can see.
import { PAL, VIEW_H, VIEW_W } from './config';
import { paperRect, paperText } from './paper';
import { previewBus } from './ring';
import { DAY_LABELS, RES_LABELS, SENS_LABELS, SETTINGS, mutate } from './settings';
import type { Settings } from './settings';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const inside = (r: Rect, x: number, y: number): boolean =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

const clampIdx = (v: number, n: number): number => Math.max(0, Math.min(n - 1, v));
const clampVal = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Change one volume and play it back, so the new level is heard as it is set. */
function volumeStep(key: 'master' | 'effects' | 'ambience' | 'music', d: number): void {
  mutate({ [key]: clampVal(SETTINGS[key] + d * 5, 0, 100) } as Partial<Settings>);
  if (SETTINGS.sound) previewBus(key === 'effects' ? 'fx' : key);
}

function hovered(r: Rect, x: number, y: number): boolean {
  return inside(r, x, y);
}

function chip(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  label: string,
  fill: string,
  ink: string,
  seed: number,
  size = 18,
): void {
  paperRect(ctx, r.x, r.y, r.w, r.h, fill, seed, 1.1, { shadow: 0.22 });
  paperText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, size, ink, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

// ---------------------------------------------------------------------------
// Pause menu
// ---------------------------------------------------------------------------

const PAUSE_BOX: Rect = { x: 420, y: 158, w: 440, h: 480 };
const PAUSE_ITEMS: { label: string; rect: Rect }[] = [
  { label: 'RESUME', rect: { x: 470, y: 300, w: 340, h: 58 } },
  { label: 'OPTIONS', rect: { x: 470, y: 372, w: 340, h: 58 } },
  { label: 'RESTART RUN', rect: { x: 470, y: 444, w: 340, h: 58 } },
  { label: 'REPLAY INTRO', rect: { x: 470, y: 516, w: 340, h: 58 } },
];
/** How many rows the pause list has, for keyboard wrapping. */
export const PAUSE_COUNT = PAUSE_ITEMS.length;

export function pausePick(x: number, y: number): number | null {
  for (let i = 0; i < PAUSE_ITEMS.length; i++) {
    if (inside(PAUSE_ITEMS[i].rect, x, y)) return i;
  }
  return null;
}

export function drawPauseMenu(
  ctx: CanvasRenderingContext2D,
  sel: number,
  mx: number,
  my: number,
  score: number,
  kills: number,
): void {
  ctx.fillStyle = 'rgba(22,18,14,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  paperRect(ctx, PAUSE_BOX.x, PAUSE_BOX.y, PAUSE_BOX.w, PAUSE_BOX.h, PAL.cream, 950, 2.2, { shadow: 0.36 });
  paperRect(ctx, PAUSE_BOX.x + 18, PAUSE_BOX.y + 18, PAUSE_BOX.w - 36, 62, PAL.kraft, 951, 1.2, { shadow: 0.16 });
  paperText(ctx, 'PAUSED', VIEW_W / 2, PAUSE_BOX.y + 66, 40, PAL.paper, {
    align: 'center',
    shadow: 0.42,
    stroke: PAL.black,
  });
  paperText(ctx, 'SWEATPORT CAN WAIT', VIEW_W / 2, PAUSE_BOX.y + 108, 13, PAL.kraftDark, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  for (let i = 0; i < PAUSE_ITEMS.length; i++) {
    const it = PAUSE_ITEMS[i];
    const on = sel === i || hovered(it.rect, mx, my);
    chip(ctx, it.rect, it.label, on ? PAL.mustard : PAL.kraft, PAL.black, 960 + i * 7, 19);
    if (on) {
      paperText(ctx, '▶', it.rect.x - 22, it.rect.y + 38, 18, PAL.ink, { shadow: 0, stroke: null });
    }
  }

  paperText(ctx, `SCORE ${score}     ·     BODIES ${kills}`, VIEW_W / 2, PAUSE_BOX.y + PAUSE_BOX.h - 44, 13, PAL.ink, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, '↑↓ SELECT      ENTER CHOOSE      ESC RESUME', VIEW_W / 2, PAUSE_BOX.y + PAUSE_BOX.h - 16, 11, PAL.kraftDark, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface OptRow {
  label: string;
  value: string;
  step: (dir: number) => void;
}

export function optionRows(page: number): OptRow[] {
  if (page === 0) {
    return [
      {
        label: 'RENDER RESOLUTION',
        value: RES_LABELS[SETTINGS.res],
        step: (d) => mutate({ res: clampIdx(SETTINGS.res + d, RES_LABELS.length) }),
      },
      {
        label: 'DRAW DISTANCE',
        value: `${SETTINGS.drawDist}%`,
        step: (d) => mutate({ drawDist: clampVal(SETTINGS.drawDist + d * 5, 0, 100) }),
      },
      {
        label: 'SHADOWS',
        value: SETTINGS.shadows ? 'ON' : 'OFF',
        step: () => mutate({ shadows: !SETTINGS.shadows }),
      },
      {
        label: 'BUILDING SHADOWS',
        value: SETTINGS.rt ? 'ON' : 'OFF',
        step: () => mutate({ rt: !SETTINGS.rt }),
      },
      {
        label: 'LENS FLARE',
        value: SETTINGS.flare ? 'ON' : 'OFF',
        step: () => mutate({ flare: !SETTINGS.flare }),
      },
      {
        label: 'HDR',
        value: SETTINGS.hdr ? 'ON' : 'OFF',
        step: () => mutate({ hdr: !SETTINGS.hdr }),
      },
      {
        label: 'WEATHER',
        value: SETTINGS.weather ? 'ON' : 'OFF',
        step: () => mutate({ weather: !SETTINGS.weather }),
      },
      {
        label: 'PAPER GRAIN',
        value: SETTINGS.grain ? 'ON' : 'OFF',
        step: () => mutate({ grain: !SETTINGS.grain }),
      },
      {
        label: 'SCREEN SHAKE',
        value: SETTINGS.shake ? 'ON' : 'OFF',
        step: () => mutate({ shake: !SETTINGS.shake }),
      },
      {
        label: 'MINIMAP',
        value: SETTINGS.minimap ? 'ON' : 'OFF',
        step: () => mutate({ minimap: !SETTINGS.minimap }),
      },
      {
        label: 'FPS COUNTER',
        value: SETTINGS.fps ? 'ON' : 'OFF',
        step: () => mutate({ fps: !SETTINGS.fps }),
      },
    ];
  }
  if (page === 1) {
    return [
      {
        label: 'SOUND',
        value: SETTINGS.sound ? 'ON' : 'OFF',
        step: () => {
          mutate({ sound: !SETTINGS.sound });
          // Switching it back on is the moment to prove there is sound to hear.
          // Through the master fader, so a muted effects bus cannot answer with
          // silence just as sound has been turned on.
          if (SETTINGS.sound) previewBus('master');
        },
      },
      {
        label: 'MASTER VOLUME',
        value: `${SETTINGS.master}%`,
        step: (d) => volumeStep('master', d),
      },
      {
        label: 'EFFECTS VOLUME',
        value: `${SETTINGS.effects}%`,
        step: (d) => volumeStep('effects', d),
      },
      {
        label: 'AMBIENCE VOLUME',
        value: `${SETTINGS.ambience}%`,
        step: (d) => volumeStep('ambience', d),
      },
      {
        label: 'MUSIC VOLUME',
        value: `${SETTINGS.music}%`,
        step: (d) => volumeStep('music', d),
      },
    ];
  }
  if (page === 2) {
    return [
      {
        label: 'MOUSE SENSITIVITY',
        value: SENS_LABELS[SETTINGS.sens],
        step: (d) => mutate({ sens: clampIdx(SETTINGS.sens + d, SENS_LABELS.length) }),
      },
      {
        label: 'DAY / NIGHT CYCLE',
        value: DAY_LABELS[SETTINGS.day],
        step: (d) => mutate({ day: clampIdx(SETTINGS.day + d, DAY_LABELS.length) }),
      },
    ];
  }
  return [];
}

export const PAGE_NAMES = ['GRAPHICS', 'AUDIO', 'GAMEPLAY', 'CONTROLS'];

const PANEL: Rect = { x: 176, y: 54, w: 928, h: 616 };
const TAB_W = 198;
const TAB_H = 40;
const ROW_X = 206;
const ROW_Y = 194;
const ROW_W = 868;
const ROW_H = 34;
const VALUE_RIGHT = 924;

const tabRect = (i: number): Rect => ({ x: ROW_X + i * (TAB_W + 12), y: 148, w: TAB_W, h: TAB_H });
const rowRect = (i: number): Rect => ({ x: ROW_X, y: ROW_Y + i * ROW_H, w: ROW_W, h: ROW_H - 6 });
const prevRect = (i: number): Rect => ({ x: 938, y: ROW_Y + i * ROW_H + 2, w: 34, h: 24 });
const nextRect = (i: number): Rect => ({ x: 1026, y: ROW_Y + i * ROW_H + 2, w: 34, h: 24 });
const RESET_RECT: Rect = { x: 206, y: 572, w: 258, h: 52 };
const BACK_RECT: Rect = { x: 816, y: 572, w: 258, h: 52 };

export type OptHit =
  | { kind: 'tab'; page: number }
  | { kind: 'row'; i: number; dir: number }
  | { kind: 'reset' }
  | { kind: 'back' };

export function optionPick(x: number, y: number, page: number): OptHit | null {
  for (let i = 0; i < PAGE_NAMES.length; i++) {
    if (inside(tabRect(i), x, y)) return { kind: 'tab', page: i };
  }
  if (inside(RESET_RECT, x, y)) return { kind: 'reset' };
  if (inside(BACK_RECT, x, y)) return { kind: 'back' };
  // Only the arrow chips change a row: clicking its label leaves it alone.
  const rows = optionRows(page);
  for (let i = 0; i < rows.length; i++) {
    if (inside(prevRect(i), x, y)) return { kind: 'row', i, dir: -1 };
    if (inside(nextRect(i), x, y)) return { kind: 'row', i, dir: 1 };
  }
  return null;
}

const CONTROLS: [string, string][] = [
  ['W A S D', 'WALK / DRIVE'],
  ['MOUSE', 'LOOK  (DRAG IF UNLOCKED)'],
  ['LEFT CLICK', 'FIRE  -  HOLD TO KEEP FIRING'],
  ['R', 'RELOAD'],
  ['E', 'TALK  /  DRIVE  /  GET OUT'],
  ['TAB', 'WEAPON WHEEL'],
  ['V', 'FIRST / THIRD PERSON'],
  ['P', 'PHONE'],
  ['M', 'MAP'],
  ['SPACE', 'JUMP  /  HANDBRAKE  /  DIVE'],
  ['CTRL  /  C', 'CROUCH'],
  ['ESC', 'PAUSE  /  OPTIONS'],
];

export function drawOptions(
  ctx: CanvasRenderingContext2D,
  page: number,
  row: number,
  mx: number,
  my: number,
): void {
  ctx.fillStyle = 'rgba(22,18,14,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  paperRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, PAL.cream, 1101, 2.2, { shadow: 0.38 });
  paperRect(ctx, PANEL.x + 16, PANEL.y + 16, PANEL.w - 32, 60, PAL.kraft, 1102, 1.2, { shadow: 0.16 });
  paperText(ctx, 'OPTIONS', PANEL.x + 40, PANEL.y + 60, 28, PAL.paper, {
    shadow: 0.4,
    stroke: PAL.black,
  });
  paperText(ctx, 'PAPER RIOT', PANEL.x + PANEL.w - 40, PANEL.y + 58, 15, PAL.kraftDark, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });

  for (let i = 0; i < PAGE_NAMES.length; i++) {
    const r = tabRect(i);
    const on = page === i;
    paperRect(ctx, r.x, r.y, r.w, r.h, on ? PAL.mustard : PAL.kraft, 1110 + i, 0.9, {
      shadow: on ? 0.26 : 0.14,
    });
    paperText(ctx, PAGE_NAMES[i], r.x + r.w / 2, r.y + 26, 14, PAL.black, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }

  const rows = optionRows(page);
  for (let i = 0; i < rows.length; i++) {
    const r = rowRect(i);
    const on = row === i || hovered(r, mx, my);
    if (on) paperRect(ctx, r.x, r.y, r.w, r.h, PAL.kraft, 1130 + i, 0.9, { shadow: 0.12 });
    paperText(ctx, rows[i].label, r.x + 20, r.y + 26, 15, PAL.black, { shadow: 0, stroke: null });
    paperText(ctx, rows[i].value, VALUE_RIGHT, r.y + 26, 15, PAL.ink, {
      align: 'right',
      shadow: 0,
      stroke: null,
    });
    chip(ctx, prevRect(i), '◀', on ? PAL.cream : PAL.kraftDark, PAL.black, 1140 + i, 13);
    chip(ctx, nextRect(i), '▶', on ? PAL.cream : PAL.kraftDark, PAL.black, 1150 + i, 13);
  }

  if (page === 3) {
    for (let i = 0; i < CONTROLS.length; i++) {
      const col = i < 6 ? 0 : 1;
      const line = i % 6;
      const x = ROW_X + 10 + col * 440;
      const y = ROW_Y + 28 + line * 46;
      paperText(ctx, CONTROLS[i][0], x, y, 14, PAL.black, { shadow: 0, stroke: null });
      paperText(ctx, CONTROLS[i][1], x + 128, y, 13, PAL.kraftDark, { shadow: 0, stroke: null });
    }
    paperText(ctx, 'THE WHOLE GAME IS PLAYED WITH ONE HAND AND A MOUSE.', VIEW_W / 2, 508, 12, PAL.kraftDark, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }

  chip(ctx, RESET_RECT, 'RESET DEFAULTS', hovered(RESET_RECT, mx, my) ? PAL.kraft : PAL.cream, PAL.black, 1160, 14);
  chip(ctx, BACK_RECT, 'BACK', hovered(BACK_RECT, mx, my) ? PAL.mustard : PAL.kraft, PAL.black, 1161, 18);

  paperText(
    ctx,
    page === 3 ? 'TAB NEXT PAGE      ESC BACK' : '↑↓ SELECT      ←→ CHANGE      TAB PAGE      ESC BACK',
    VIEW_W / 2,
    PANEL.y + PANEL.h - 24,
    12,
    PAL.kraftDark,
    { align: 'center', shadow: 0, stroke: null },
  );
}
