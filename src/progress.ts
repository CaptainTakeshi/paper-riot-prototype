// What survives the tab closing. Options already keep themselves; this module
// keeps the other two halves — the career a player earns across sessions, and
// the run that was in progress when the tab went away.
//
// The run save is deliberately small: the numbers and the place you were, not
// the street. Cars, weather, bodies and the wave's ring are rebuilt from a fresh
// start, so a save can never be half True and the game cannot open into a state
// it did not build itself. Resuming puts you back on the wave you were on.

export interface Career {
  /** Runs begun. */
  runs: number;
  /** Bodies dropped, all runs. */
  bodies: number;
  /** Most waves finished, and the best score banked at the end of a wave. */
  bestWave: number;
  bestScore: number;
  /** Weapon ids picked up at least once, in the order they were found. */
  guns: string[];
}

const KEY = 'paper-riot:career';

const empty = (): Career => ({ runs: 0, bodies: 0, bestWave: 0, bestScore: 0, guns: [] });

export const CAREER: Career = empty();

const count = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

function load(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const o = JSON.parse(raw) as Partial<Career>;
    CAREER.runs = count(o.runs, 0);
    CAREER.bodies = count(o.bodies, 0);
    CAREER.bestWave = count(o.bestWave, 0);
    CAREER.bestScore = count(o.bestScore, 0);
    CAREER.guns = Array.isArray(o.guns) ? o.guns.filter((g): g is string => typeof g === 'string') : [];
  } catch {
    // A corrupt career should never stop the game from opening.
  }
}

export function saveCareer(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KEY, JSON.stringify(CAREER));
  } catch {
    // Private mode and quota limits are not worth breaking the run over.
  }
}

/** A wave finished: bank it now, so a tab closed between waves keeps it. */
export function recordWave(wave: number, score: number): void {
  const beforeWave = CAREER.bestWave;
  const beforeScore = CAREER.bestScore;
  CAREER.bestWave = Math.max(CAREER.bestWave, wave);
  CAREER.bestScore = Math.max(CAREER.bestScore, score);
  if (CAREER.bestWave !== beforeWave || CAREER.bestScore !== beforeScore) saveCareer();
}

/** The run is over: fold its bodies and its score into the career. */
export function recordRun(score: number, bodies: number, wave: number): void {
  CAREER.bodies += bodies;
  CAREER.bestWave = Math.max(CAREER.bestWave, wave);
  CAREER.bestScore = Math.max(CAREER.bestScore, score);
  saveCareer();
}

/** A gun in hand for the first time. True when it was not on the sheet yet. */
export function recordGun(def: string): boolean {
  if (CAREER.guns.includes(def)) return false;
  CAREER.guns.push(def);
  saveCareer();
  return true;
}

/**
 * A run in progress. Written every few seconds while the run is live and once
 * when the tab is hidden, so closing the tab is a pause rather than a wipe.
 */
export interface RunSave {
  v: 1;
  loop: 'open' | 'wave';
  /** The wave the run was standing on. 0 in the open street. */
  wave: number;
  score: number;
  kills: number;
  cash: number;
  health: number;
  /** The wanted level, so a resume does not hand back a clean slate. */
  heat: number;
  /**
   * The highest wave whose clear bonus has been banked this run. A resumed wave
   * fills its ring again, so this is what stops the replay paying twice.
   */
  paid: number;
  /**
   * How many bodies of the wave being stood in have already been paid for. A
   * wave picked up half-cleared puts the same ring back, so this is what stops
   * the second visit paying for the same kills.
   */
  scored: number;
  x: number;
  z: number;
  yaw: number;
  hour: number;
  shirt: string;
  pants: string;
  /** The wheel, as ids, null for an empty spoke. */
  guns: (string | null)[];
  sel: number;
  /** When it was written, so an ancient save can be left alone. */
  at: number;
}

const RUN_KEY = 'paper-riot:run';

/** A save older than this is not offered: a month-old run is a different game. */
const RUN_TTL = 1000 * 60 * 60 * 24 * 14;

export function saveRun(s: RunSave): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(RUN_KEY, JSON.stringify(s));
  } catch {
    // Private mode or a full quota: the run plays on without its save.
  }
}

export function clearRun(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(RUN_KEY);
  } catch {
    // Nothing to clear if storage is not there.
  }
}

/** The run to offer on the title card, or null. Never throws on a bad save. */
export function loadRun(): RunSave | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<RunSave>;
    if (o.v !== 1) return null;
    if (typeof o.at !== 'number' || Date.now() - o.at > RUN_TTL) return null;
    if (o.loop !== 'open' && o.loop !== 'wave') return null;
    const num = (v: unknown, fallback: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    const guns = Array.isArray(o.guns)
      ? o.guns.filter((g): g is string => typeof g === 'string').slice(0, 8)
      : [];
    const wave = Math.max(0, Math.floor(num(o.wave, 0)));
    // Saves written before this field existed were mid-wave by construction, so
    // every wave below the one being stood on has already been paid for.
    const paid = Math.max(0, Math.floor(num(o.paid, Math.max(0, wave - 1))));
    const scored = Math.max(0, Math.min(999, Math.floor(num(o.scored, 0))));
    return {
      v: 1,
      loop: o.loop,
      wave,
      score: Math.max(0, Math.floor(num(o.score, 0))),
      kills: Math.max(0, Math.floor(num(o.kills, 0))),
      cash: Math.max(0, Math.floor(num(o.cash, 0))),
      health: Math.max(1, Math.min(100, num(o.health, 100))),
      heat: Math.max(0, Math.min(5, Math.floor(num(o.heat, 0)))),
      paid,
      scored,
      x: num(o.x, 0),
      z: num(o.z, 300),
      yaw: num(o.yaw, 0),
      hour: num(o.hour, 17.4),
      shirt: typeof o.shirt === 'string' ? o.shirt : '#c8493d',
      pants: typeof o.pants === 'string' ? o.pants : '#3d4e69',
      guns,
      sel: Math.max(0, Math.min(7, Math.floor(num(o.sel, 0)))),
      at: o.at,
    };
  } catch {
    return null;
  }
}

/** How many guns the career has found, out of the eight on the wheel. */
export const GUN_TOTAL = 8;

load();
