// A small software ray test for the paper set: every tall thing is a box, and a
// fan of rays from the eye decides how much of the sun's disc a roof is hiding.
// The flare reads that, so it dies away as the sun slides behind an edge. The
// ground shadow itself is cut as geometry in cast.ts, from the same boxes.

export interface RtBox {
  /** Centre of the footprint. */
  x: number;
  z: number;
  /** Half extents of the footprint. */
  hx: number;
  hz: number;
  /** Height above the paper floor. */
  h: number;
}

/** Slab test from a free origin: does the ray reach the box? */
function rayBox(
  b: RtBox,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number,
): boolean {
  let near = 0.01;
  let far = maxT;
  let a: number;
  let c: number;
  let t: number;

  if (Math.abs(dx) < 1e-6) {
    if (ox < b.x - b.hx || ox > b.x + b.hx) return false;
  } else {
    a = (b.x - b.hx - ox) / dx;
    c = (b.x + b.hx - ox) / dx;
    if (a > c) {
      t = a;
      a = c;
      c = t;
    }
    if (a > near) near = a;
    if (c < far) far = c;
    if (near > far) return false;
  }

  if (Math.abs(dy) < 1e-6) {
    if (oy < 0 || oy > b.h) return false;
  } else {
    a = (0 - oy) / dy;
    c = (b.h - oy) / dy;
    if (a > c) {
      t = a;
      a = c;
      c = t;
    }
    if (a > near) near = a;
    if (c < far) far = c;
    if (near > far) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < b.z - b.hz || oz > b.z + b.hz) return false;
  } else {
    a = (b.z - b.hz - oz) / dz;
    c = (b.z + b.hz - oz) / dz;
    if (a > c) {
      t = a;
      a = c;
      c = t;
    }
    if (a > near) near = a;
    if (c < far) far = c;
    if (near > far) return false;
  }

  return true;
}

/**
 * 0..1: how much of the sun's disc the eye can actually see. A small fan of
 * rays leaves the lens at the sun and the roofs answer whether they get
 * through, so the flare dies away softly as the sun slides behind an edge.
 */
export function sunVisible(
  boxes: RtBox[],
  ox: number,
  oy: number,
  oz: number,
  sunAz: number,
  sunEl: number,
): number {
  const el = Math.max(0.04, Math.min(1.35, sunEl));
  const SPREAD = 0.05;
  const fan: [number, number][] = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, 1],
  ];
  let lit = 0;
  for (const [ou, ov] of fan) {
    const az = sunAz + ou * SPREAD;
    const e = Math.max(0.02, el + ov * SPREAD);
    const ce = Math.cos(e);
    const dx = Math.sin(az) * ce;
    const dy = Math.sin(e);
    const dz = Math.cos(az) * ce;
    let blocked = false;
    for (let k = 0; k < boxes.length; k++) {
      if (rayBox(boxes[k], ox, oy, oz, dx, dy, dz, 1800)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) lit += 1;
  }
  return lit / fan.length;
}

