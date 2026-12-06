// What survives the tab closing. Options already keep themselves; this is the
// other half of the save file — the numbers a player earns across sessions.
// The live run is not serialised: a paper street full of cars, weather and
// cutouts is not worth a fragile snapshot, but a career is four integers and a
// list of guns, and losing those on every reload felt like a bug.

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

/** How many guns the career has found, out of the eight on the wheel. */
export const GUN_TOTAL = 8;

load();
