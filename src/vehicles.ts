import { LANE, ROADS, ROAD_SPAN } from './config';
import { waterAt } from './geo';

export type VehicleKind = 'sedan' | 'pickup' | 'van' | 'boat';

export interface Vehicle {
  x: number;
  z: number;
  /** Heading: forward is (sin yaw, cos yaw). */
  yaw: number;
  /** Forward speed, used by the HUD and the traffic. */
  speed: number;
  /** World velocity, so a car can slide sideways and be thrown by a blast. */
  vx: number;
  vz: number;
  /** Seconds left sliding out of control after being hit by something. */
  knock: number;
  /** 0 is gripping, 1 is fully sideways. Drives the skid marks and the HUD. */
  slip: number;
  cruise: number;
  color: string;
  kind: VehicleKind;
  /** Has a driver who will bail out if you take it. */
  driver: boolean;
  /** Parked cars sit still until someone takes them. */
  parked: boolean;
  /** 100 is showroom fresh, 0 is a burnt-out shell. */
  hp: number;
  wrecked: boolean;
  /** Seconds of fire left before the tank goes up. 0 means not burning. */
  explodeT: number;
  /** How long it has been burning, for the flames. */
  burnT: number;
  seed: number;
}

const COLORS = ['#c8493d', '#3f80b2', '#d9d3c5', '#4e8a4a', '#6b4b8a', '#e0ad3c', '#a8845f'];
const KINDS: VehicleKind[] = ['sedan', 'pickup', 'van'];

export function makeCar(
  x: number,
  z: number,
  yaw: number,
  seed: number,
  driver: boolean,
  parked: boolean,
): Vehicle {
  return {
    x,
    z,
    yaw,
    speed: 0,
    vx: 0,
    vz: 0,
    knock: 0,
    slip: 0,
    // A tight band around the signals' green wave (250 a second), so a car that
    // leaves one crossing on green reaches the next one on green too.
    cruise: 228 + (seed % 5) * 11,
    color: COLORS[seed % COLORS.length],
    kind: KINDS[seed % KINDS.length],
    driver,
    parked,
    hp: 100,
    wrecked: false,
    explodeT: 0,
    burnT: 0,
    seed,
  };
}

/**
 * A boat at anchor: no driver, no wheels, and it belongs on the water. It is
 * built from the same pieces as a car so the drive loop and the art sorter can
 * treat it the same way, with `kind` doing the rest.
 */
export function makeBoat(x: number, z: number, yaw: number, seed: number): Vehicle {
  return {
    x,
    z,
    yaw,
    speed: 0,
    vx: 0,
    vz: 0,
    knock: 0,
    slip: 0,
    cruise: 0,
    color: COLORS[seed % COLORS.length],
    kind: 'boat',
    driver: false,
    parked: true,
    hp: 100,
    wrecked: false,
    explodeT: 0,
    burnT: 0,
    seed,
  };
}

/** Rush hour in Sweatport: four cars per lane, both directions, on every road. */
export function makeTraffic(): Vehicle[] {
  const out: Vehicle[] = [];
  let seed = 1;
  for (const r of ROADS) {
    for (const dir of [1, -1]) {
      for (let i = 0; i < 7; i++) {
        const t = -ROAD_SPAN + ((i + 0.5) / 7) * ROAD_SPAN * 2;
        // north/south traffic, and east/west traffic. Anything that lands on
        // the bay or the lake is left out, so nobody is driving on water.
        const ns = makeCar(r + dir * LANE, t, dir > 0 ? 0 : Math.PI, seed++, true, false);
        if (!waterAt(ns.x, ns.z)) out.push(ns);
        const ew = makeCar(t, r + dir * LANE, dir > 0 ? Math.PI / 2 : -Math.PI / 2, seed++, true, false);
        if (!waterAt(ew.x, ew.z)) out.push(ew);
      }
    }
  }
  for (const v of out) {
    v.speed = v.cruise;
    v.vx = Math.sin(v.yaw) * v.speed;
    v.vz = Math.cos(v.yaw) * v.speed;
  }
  return out;
}
