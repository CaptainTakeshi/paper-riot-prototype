// Cast shadows for everything standing on the sheet. One light, one tone: a
// flat paper footprint and a tail swept away from the sun (or the moon at
// night), all built into a single path so overlapping shadows never stack up
// into mud. Hard edges only — the shadow is another cut-out, not a gradient.

import { Cam, groundPolyScreen, moonAngle, sunAngle } from './renderer';
import type { Sky } from './daylight';

export interface Caster {
  x: number;
  z: number;
  /** Footprint half extents on the ground. */
  rx: number;
  rz: number;
  /** How tall the cut-out stands, which sets how far its shadow reaches. */
  h: number;
}

/** A building and the square plot it stands on, turned to the shopfront. */
export interface ShadowBox {
  x: number;
  z: number;
  /** Half a side of the plot. */
  half: number;
  /** Which way the shopfront looks, in radians. */
  face: number;
  /** Height above the sheet. */
  h: number;
}

const SIDES = 10;
/** Longest any shadow may run, in multiples of its height. The sheet is only so
 *  big; past this a sunset throw would run clean out of the county. */
const MAX_RUN = 12;

/**
 * Convex hull of a few ground points, by monotone chain. A box throws the hull
 * of its footprint and its roof projected along the light, so the shade has an
 * exact cut edge instead of a staircase of cells.
 */
function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) {
      lower.pop();
    }
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) {
      upper.pop();
    }
    upper.push(q);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Add one ground polygon to the shadow path, so every shade fills as one shape. */
function add(path: Path2D, cam: Cam, points: [number, number][]): void {
  if (points.length < 3) return;
  // Clipped at the near plane rather than dropped: a shadow that runs under the
  // camera should slide past your feet, not vanish.
  const screen = groundPolyScreen(cam, points);
  if (!screen || screen.length < 3) return;

  // Every piece is wound the same way. The pieces are filled as one path, and a
  // reversed piece overlapping a normal one cancels to a hole instead of a
  // shade; clipping can hand back either direction.
  let area = 0;
  for (let i = 0; i < screen.length; i++) {
    const [x0, y0] = screen[i];
    const [x1, y1] = screen[(i + 1) % screen.length];
    area += x0 * y1 - x1 * y0;
  }
  const pts = area < 0 ? [...screen].reverse() : screen;

  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
  path.closePath();
}

export function castShadows(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  sky: Sky,
  casters: Caster[],
  boxes: ShadowBox[] = [],
): void {
  const sunUp = sky.sunAlt > 0.08 && sky.night < 0.55;
  const moonUp = sky.night > 0.4 && sky.moonAlt > 0.1 && sky.moonAlpha > 0.2;
  let az: number;
  let el: number;
  let tone: string;
  let alpha: number;
  if (sunUp) {
    az = sky.sunAz;
    el = sunAngle(sky);
    tone = '38,32,25';
    // Low sun, longer and a touch deeper; noon sits lighter and shorter, and
    // the whole thing eases off as the light goes.
    // Zero exactly at the altitude gate, so the shadow grows out of nothing
    // instead of arriving at a visible strength.
    const rise = Math.min(1, Math.max(0, (sky.sunAlt - 0.08) / 0.14));
    const set = Math.min(1, Math.max(0, 1 - (sky.night - 0.25) * 2));
    alpha = (0.34 - 0.1 * sky.sunAlt) * rise * set;
  } else if (moonUp) {
    az = sky.moonAz;
    el = moonAngle(sky);
    tone = '24,32,56';
    alpha =
      0.3 *
      sky.night *
      sky.moonAlpha *
      (0.35 + 0.65 * sky.moonAlt) *
      Math.min(1, Math.max(0, (sky.night - 0.4) / 0.25));
  } else return;
  if (alpha <= 0.005) return;

  // Height over the tangent of the climb: the lower the light, the longer the
  // throw. One run for dolls and houses alike, so a lamp post's shadow and the
  // shop behind it agree about where the sun is.
  const climb = Math.max(0.05, el);
  const run = Math.min(MAX_RUN, 1 / Math.tan(climb));
  const sx = -Math.sin(az);
  const sz = -Math.cos(az);
  const px = -sz;
  const pz = sx;

  const path = new Path2D();

  for (const c of casters) {
    const dx = c.x - cam.x;
    const dz = c.z - cam.z;
    if (dx * dx + dz * dz > 1300 * 1300) continue;

    const pts: [number, number][] = [];
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2;
      pts.push([c.x + Math.cos(a) * c.rx, c.z + Math.sin(a) * c.rz]);
    }
    // How wide the cut-out looks from the light's side, so a long car throws a
    // narrow streak and a fat one a broad one.
    const wide = Math.min(70, Math.abs(px) * c.rx + Math.abs(pz) * c.rz);
    const end = Math.max(6, wide * 0.42);
    const ex = c.x + sx * c.h * run;
    const ez = c.z + sz * c.h * run;
    pts.push([c.x + px * wide, c.z + pz * wide]);
    pts.push([ex + px * end, ez + pz * end]);
    pts.push([ex - px * end, ez - pz * end]);
    pts.push([c.x - px * wide, c.z - pz * wide]);

    add(path, cam, pts);
  }

  // No distance cull on the boxes: a low sun throws a shadow a long way, and
  // the hull is cheap enough that clipping by the view is all that is needed.
  for (const b of boxes) {
    // The plot, turned to the shopfront and pinned to the building rather than
    // to the eye: a foot that follows the camera swims over the ground you walk
    // across. Sweep it along the light and take the hull of plot and roof — one
    // flat shade with a straight, hand-cut edge at any sun height.
    // Half a side across the facade is (fc, -fs); half a side back into the
    // block is (fs, fc). Corners are all four sums of the two.
    const fs = Math.sin(b.face) * b.half;
    const fc = Math.cos(b.face) * b.half;
    const plot: [number, number][] = [
      [b.x - fc - fs, b.z + fs - fc],
      [b.x + fc - fs, b.z - fs - fc],
      [b.x + fc + fs, b.z - fs + fc],
      [b.x - fc + fs, b.z + fs + fc],
    ];
    const ox = sx * b.h * run;
    const oz = sz * b.h * run;
    const roof = plot.map(([x, z]) => [x + ox, z + oz] as [number, number]);
    add(path, cam, hull([...plot, ...roof]));
  }

  ctx.fillStyle = `rgba(${tone},${alpha.toFixed(3)})`;
  ctx.fill(path);
}
