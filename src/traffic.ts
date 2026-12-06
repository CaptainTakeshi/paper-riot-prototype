// The signals on the grid, and the rules the paper traffic follows at them.
// A crossing runs one clock: north/south green, amber, everyone red, then the
// east/west road, so the two streams never share the box.
//
// The two crossings on a road are set half a cycle apart, which is also the
// time a car needs to run between them (4000 units at the paper pace of 250 a
// second, the band the traffic cruises at). A car that leaves the first on
// green therefore reaches the second on green, and because half a cycle looks
// the same from either end, the traffic coming the other way gets the same run.

import { ROADS, ROAD_W } from './config';

export type Light = 'green' | 'amber' | 'red';

const GREEN = 13;
const AMBER = 2;
const ALL_RED = 1;
const HALF = GREEN + AMBER + ALL_RED;
const CYCLE = HALF * 2;

/** Distance between the two crossings on one road. */
const GAP = Math.abs(ROADS[ROADS.length - 1] - ROADS[0]) || 4000;

/** Where a car has to stop, measured from the middle of the crossing. */
export const STOP_LINE = ROAD_W / 2 + 12;

/** The road line nearest a coordinate, so lanes agree on the same crossing. */
export function nearestRoad(p: number): number {
  let best = ROADS[0];
  for (const r of ROADS) if (Math.abs(r - p) < Math.abs(best - p)) best = r;
  return best;
}

/**
 * Which way the crossing at (x, z) is showing at time t. The offset comes from
 * how far along the road the crossing sits, so the far one turns green half a
 * cycle after the near one and the traffic gets a clean run through both.
 */
export function lightState(x: number, z: number, t: number, axis: 0 | 1): Light {
  const step = Math.round((-HALF * (x + z)) / GAP);
  const p = (((t + step) % CYCLE) + CYCLE) % CYCLE;
  if (axis === 0) {
    return p < GREEN ? 'green' : p < GREEN + AMBER ? 'amber' : 'red';
  }
  return p < HALF ? 'red' : p < HALF + GREEN ? 'green' : p < HALF + GREEN + AMBER ? 'amber' : 'red';
}
