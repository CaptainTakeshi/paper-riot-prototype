// The options a PC game keeps: display, quality, feel. Values live here so the
// menu, the render loop and the simulation all read the same numbers.
import { setShadows } from './paper';
import { setVolumes } from './ring';

export const RES_LABELS = ['50%', '75%', '100%'];
const RES_SCALES = [0.5, 0.75, 1];

/** Draw-distance slider: 0..100, scaled onto the cull-radius multiplier. */
export const DRAW_MIN = 0.35;
export const DRAW_MAX = 1.5;

export const DAY_LABELS = ['SLOW', 'NORMAL', 'FAST', 'BLUR'];
const DAY_MULS = [0.35, 1, 2.6, 7];

/** 15 stops from 60% to 200% mouse sensitivity. */
export const SENS_LABELS = Array.from({ length: 15 }, (_, i) => `${60 + i * 10}%`);

export interface Settings {
  /** 0 = half resolution, 2 = native 1280x720. */
  res: number;
  /** 0..100: how far out scenery is drawn before it is culled. */
  drawDist: number;
  shadows: boolean;
  /** Buildings and props throw their boxes' shade on the ground. */
  rt: boolean;
  /** Lens flare when the sun is in frame. */
  flare: boolean;
  /** Bloom the highlights back over the frame and shoulder the top end. */
  hdr: boolean;
  /** Florida squalls, lightning and sun showers. */
  weather: boolean;
  /** Rain and thunder; muting keeps the weather itself on. */
  sound: boolean;
  /** Volumes, 0..100: the whole mix, then effects, ambience and music under it. */
  master: number;
  effects: number;
  ambience: number;
  music: number;
  grain: boolean;
  shake: boolean;
  minimap: boolean;
  fps: boolean;
  /** Index into SENS_LABELS. */
  sens: number;
  /** Index into DAY_LABELS. */
  day: number;
}

const KEY = 'paper-riot:settings';

export function defaultSettings(): Settings {
  return {
    res: 2,
    drawDist: 60,
    shadows: true,
    rt: true,
    flare: true,
    hdr: true,
    weather: true,
    sound: true,
    master: 100,
    effects: 100,
    ambience: 100,
    music: 100,
    grain: true,
    shake: true,
    minimap: true,
    fps: true,
    sens: 4,
    day: 1,
  };
}

export const SETTINGS: Settings = defaultSettings();

const pick = (v: unknown, n: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(n - 1, Math.round(v))) : fallback;

/** A volume, 0..100, from whatever the save file holds. */
const vol = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : fallback;

function load(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const o = JSON.parse(raw) as Partial<Settings>;
    const d = defaultSettings();
    SETTINGS.res = pick(o.res, 3, d.res);
    SETTINGS.drawDist =
      typeof o.drawDist === 'number' && Number.isFinite(o.drawDist)
        ? Math.max(0, Math.min(100, Math.round(o.drawDist)))
        : d.drawDist;
    SETTINGS.sens = pick(o.sens, SENS_LABELS.length, d.sens);
    SETTINGS.day = pick(o.day, DAY_LABELS.length, d.day);
    SETTINGS.shadows = typeof o.shadows === 'boolean' ? o.shadows : d.shadows;
    SETTINGS.rt = typeof o.rt === 'boolean' ? o.rt : d.rt;
    SETTINGS.flare = typeof o.flare === 'boolean' ? o.flare : d.flare;
    SETTINGS.hdr = typeof o.hdr === 'boolean' ? o.hdr : d.hdr;
    SETTINGS.weather = typeof o.weather === 'boolean' ? o.weather : d.weather;
    SETTINGS.sound = typeof o.sound === 'boolean' ? o.sound : d.sound;
    SETTINGS.master = vol(o.master, d.master);
    SETTINGS.effects = vol(o.effects, d.effects);
    SETTINGS.ambience = vol(o.ambience, d.ambience);
    SETTINGS.music = vol(o.music, d.music);
    SETTINGS.grain = typeof o.grain === 'boolean' ? o.grain : d.grain;
    SETTINGS.shake = typeof o.shake === 'boolean' ? o.shake : d.shake;
    SETTINGS.minimap = typeof o.minimap === 'boolean' ? o.minimap : d.minimap;
    SETTINGS.fps = typeof o.fps === 'boolean' ? o.fps : d.fps;
  } catch {
    // A corrupt setting should never stop the game from opening.
  }
}

export function saveSettings(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KEY, JSON.stringify(SETTINGS));
  } catch {
    // Private mode and quota limits are not worth breaking the run over.
  }
}

/** Push the values that live outside this module: shadows, and the audio mix. */
export function applySettings(): void {
  setShadows(SETTINGS.shadows);
  setVolumes(SETTINGS.master / 100, SETTINGS.effects / 100, SETTINGS.ambience / 100, SETTINGS.music / 100);
}

export function mutate(patch: Partial<Settings>): void {
  Object.assign(SETTINGS, patch);
  applySettings();
  saveSettings();
}

export function resetSettings(): void {
  mutate(defaultSettings());
}

/** Internal render scale for the fixed 1280x720 sheet. */
export function resScale(): number {
  return RES_SCALES[SETTINGS.res] ?? 1;
}

/** How far scenery is drawn, as a multiplier on each cull distance. */
export function viewMul(): number {
  return DRAW_MIN + (DRAW_MAX - DRAW_MIN) * (SETTINGS.drawDist / 100);
}

export function dayMul(): number {
  return DAY_MULS[SETTINGS.day] ?? 1;
}

export function sensMul(): number {
  return 0.6 + 0.1 * SETTINGS.sens;
}

load();
applySettings();
