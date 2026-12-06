// The shape of Sweatport, cut from paper: a Leonida-style peninsula running
// south, with a narrow spit off the west coast, a deep bay cut into the east
// coast, and a chain of keys out in the Gulf. The world builder, the radar and
// the map sheet all read the same shapes, so what you drive across is what the
// sheet shows.
import { WORLD } from './config';

export type Pt = [number, number];

const TAU = Math.PI * 2;

/** A wobbly ellipse, the shape every puddle in this state is cut to. */
function ellipse(cx: number, cz: number, rx: number, rz: number, rot = 0, n = 30): Pt[] {
  const out: Pt[] = [];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const ex = Math.cos(a) * rx;
    const ez = Math.sin(a) * rz;
    out.push([cx + ex * c - ez * s, cz + ex * s + ez * c]);
  }
  return out;
}

/**
 * The state outline, clockwise from the north-west. Land runs off the top of
 * the sheet like a real survey map; the west coast has a thin spit at
 * (-5950, -650); the east coast has Vice Bay cut into it between (5100, 1300)
 * and (4750, 3450); the south tapers to a point at (2450, 5600).
 */
export const COAST: Pt[] = [
  // the panhandle runs off the top of the sheet, so the cut is off-map
  [-6500, -6500],
  [3900, -6400],
  [4300, -5500],
  [4200, -4400],
  [4950, -3900],
  [4750, -3000],
  [5350, -2500],
  [5150, -1500],
  [5560, -700],
  [5400, 200],
  [5150, 1350],
  [5000, 1900],
  [4750, 2200],
  [3300, 2320],
  [2100, 2550],
  [2200, 3050],
  [3400, 3150],
  [4650, 2950],
  [4850, 3200],
  [4700, 3550],
  [4400, 4250],
  [3700, 4750],
  [2900, 5150],
  [2250, 5650],
  [1350, 5350],
  [500, 5000],
  [-400, 4800],
  [-1200, 4600],
  [-2000, 4350],
  [-2800, 3950],
  [-3600, 3900],
  [-3900, 3200],
  [-3300, 2600],
  [-3100, 1800],
  [-3500, 1000],
  [-3900, 300],
  [-4500, 100],
  [-5200, -400],
  [-5950, -650],
  [-5900, -1050],
  [-5300, -950],
  [-4800, -1400],
  [-4300, -2000],
  [-3900, -2900],
  [-4400, -3800],
  [-4100, -4700],
  [-4700, -5400],
  [-5600, -5900],
  [-6500, -6300],
];

/** Inland water: the lake up north, the bayou lagoon, the port creek. */
export const WATERS: { name: string; poly: Pt[] }[] = [
  // the county is already called Lake Leonida, so the water is left unlabelled
  { name: '', poly: ellipse(0, -4200, 760, 520, 0.18) },
  { name: 'BAYOU', poly: ellipse(-2600, 2600, 620, 430, 0.3) },
  { name: 'PORT CREEK', poly: ellipse(-3300, 700, 280, 200, 0.1) },
];

/** Islands out in the Gulf: the keys, plus the long beach strip off the bay. */
export const ISLANDS: { name: string; poly: Pt[]; cx: number; cz: number }[] = [
  { name: 'FLOUNDER KEY', poly: ellipse(-1200, 5700, 420, 220, 0.5), cx: -1200, cz: 5700 },
  { name: 'SAND SPIT', poly: ellipse(-2000, 5350, 300, 160, 0.3), cx: -2000, cz: 5350 },
  { name: 'GULL ROCK', poly: ellipse(-2600, 5750, 200, 130, -0.4), cx: -2600, cz: 5750 },
  { name: 'PALM STRIP', poly: ellipse(5750, 3200, 620, 210, 0.16), cx: 5750, cz: 3200 },
  // the long sand spit off the west coast, cut clean away from the mainland
  { name: 'THE SPIT', poly: ellipse(-5300, 300, 640, 120, 0.55), cx: -5300, cz: 300 },
];

/** Names printed straight onto the sea on the map sheet. */
export const SEA_LABELS: { name: string; x: number; z: number }[] = [
  { name: 'VICE BAY', x: 3200, z: 2700 },
  { name: 'GULF OF SWEATPORT', x: -3600, z: 1600 },
  { name: 'LEONIDA SOUND', x: 5200, z: -2400 },
];

/** Ray-cast point-in-polygon, used by every placement and every water test. */
export function inPoly(poly: Pt[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

export function onCoast(x: number, z: number): boolean {
  return inPoly(COAST, x, z);
}

export function onIsland(x: number, z: number): boolean {
  for (const is of ISLANDS) if (inPoly(is.poly, x, z)) return true;
  return false;
}

/** Anywhere you would be standing in water: the open sea or an inland body. */
export function waterAt(x: number, z: number): boolean {
  if (!onCoast(x, z) && !onIsland(x, z)) return true;
  for (const w of WATERS) if (inPoly(w.poly, x, z)) return true;
  return false;
}

export function landAt(x: number, z: number): boolean {
  return !waterAt(x, z);
}

/**
 * The x spans of the mainland cut by a horizontal line at `z`. The floor is
 * drawn from these, so the coast you see is this polygon, strip by strip.
 */
export function coastSpans(z: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < COAST.length; i++) {
    const a = COAST[i];
    const b = COAST[(i + 1) % COAST.length];
    if (a[1] <= z !== b[1] <= z) {
      xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  }
  xs.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > 2) out.push([xs[i], xs[i + 1]]);
  }
  return out;
}

/** Every land polygon, for drawing the whole state on the map sheet. */
export const LAND: Pt[][] = [COAST, ...ISLANDS.map((i) => i.poly)];

/** How much of the sheet is land, for the little "coverage" note in the key. */
export const LAND_FRACTION = (() => {
  let hit = 0;
  let all = 0;
  for (let z = -WORLD; z < WORLD; z += 200) {
    for (let x = -WORLD; x < WORLD; x += 200) {
      all += 1;
      if (!waterAt(x, z)) hit += 1;
    }
  }
  return hit / all;
})();
