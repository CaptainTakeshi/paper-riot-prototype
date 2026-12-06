// What you see from the driver's seat: paper dashboard, dials, and a steering
// wheel that actually turns with the input. Drawn flat over the world, the way
// the gun view is, so it sits in front of the same set everything else is on.
import { PAL, VIEW_H, VIEW_W } from './config';
import { paper, paperEllipse, paperRect, paperText, Pt, starPts } from './paper';

export interface CockpitState {
  /** Wheel angle in radians, negative left. */
  steer: number;
  mph: number;
  /** 0..1 body condition. */
  hp: number;
  /** Seconds, for the idle shake. */
  time: number;
  bob: number;
  /** Head turn off the nose in radians; positive is looking right. */
  look: number;
}

const INK = '#332c26';
const VINYL = '#4a4038';
const VINYL_LIGHT = '#5d5147';

/** A squashed ellipse, so the wheel reads as a circle seen from the seat. */
const SQUASH = 0.52;
const WHEEL_R = 300;
const WHEEL_X = VIEW_W * 0.5;
const WHEEL_Y = 712;

/**
 * Pixels the whole cabin slides across the lens per radian of head turn. The
 * inside of the car is taped to the glass, so turning your head drags it with
 * you: the pillars, mirror and dash move, and the side of the car opens up
 * while the road outside swings the other way.
 */
const LOOK_PAN = 128;

/**
 * How far the frame is carried past the edge of the screen when the cabin
 * slides, a little beyond the 20px its own pieces already bleed over.
 */
const OVERHANG = 24;

function ellipseRing(rx: number, ry: number, thick: number, seg = 40): Pt[] {
  const outer: Pt[] = [];
  const inner: Pt[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    outer.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  for (let i = seg - 1; i >= 0; i--) {
    const a = (i / seg) * Math.PI * 2;
    inner.push([Math.cos(a) * (rx - thick), Math.sin(a) * (ry - thick * 0.62)]);
  }
  return outer.concat(inner);
}

function bar(ax: number, ay: number, bx: number, by: number, w: number): Pt[] {
  const dx = bx - ax;
  const dy = by - ay;
  const l = Math.hypot(dx, dy) || 1;
  const nx = (-dy / l) * w;
  const ny = (dx / l) * w;
  return [
    [ax + nx, ay + ny],
    [bx + nx, by + ny],
    [bx - nx, by - ny],
    [ax - nx, ay - ny],
  ];
}

/** One round dial: paper face, ticks, needle, label. */
function dial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  frac: number,
  label: string,
  seed: number,
): void {
  paperEllipse(ctx, cx, cy, r + 5, r + 5, INK, seed, 1, 26, { shadow: 0.26, edge: 2 });
  paperEllipse(ctx, cx, cy, r, r, PAL.cream, seed + 1, 0.8, 26, { shadow: 0.12, edge: 1.4 });
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * (0.78 + (i / 9) * 1.44);
    const c = Math.cos(a);
    const s = Math.sin(a);
    paper(
      ctx,
      bar(cx + c * (r - 14), cy + s * (r - 14), cx + c * (r - 5), cy + s * (r - 5), 1.8),
      i > 6 ? PAL.red : PAL.black,
      { shadow: 0, stroke: null },
    );
  }
  const a = Math.PI * (0.78 + Math.max(0, Math.min(1, frac)) * 1.44);
  const c = Math.cos(a);
  const s = Math.sin(a);
  paper(
    ctx,
    [
      [cx + c * (r - 20), cy + s * (r - 20)],
      [cx + c * 6 - s * 5, cy + s * 6 + c * 5],
      [cx - c * 10, cy - s * 10],
      [cx + c * 6 + s * 5, cy + s * 6 - c * 5],
    ],
    PAL.red,
    { shadow: 0.1, stroke: null },
  );
  paperEllipse(ctx, cx, cy, 9, 9, PAL.black, seed + 2, 0.6, 12, { shadow: 0, stroke: null });
  paperText(ctx, label, cx, cy + r * 0.62, 11, PAL.kraftDark, { align: 'center', shadow: 0, stroke: null });
}

/**
 * Carry the frame out past the edge of the sheet where the sliding cut-out has
 * left a strip bare: each band repeats one from the cut-out on the line it sits
 * at where the piece ends, so the join lands on matching colour and only the
 * band shows, not a seam. The glass between them stays open, which is what makes
 * that bare strip read as the side window.
 */
function cabinEdge(ctx: CanvasRenderingContext2D, x: number, w: number): void {
  paperRect(ctx, x, -20, w, 76, INK, 3201, 1.2, { shadow: 0, stroke: null });
  paperRect(ctx, x, 42, w, 16, VINYL, 3202, 1, { shadow: 0, stroke: null });
  paperRect(ctx, x, 462, w, 14, VINYL_LIGHT, 3501, 1, { shadow: 0, stroke: null });
  paperRect(ctx, x, 476, w, VIEW_H + 20 - 476, VINYL, 3502, 1.2, { shadow: 0, stroke: null });
}

export function drawCockpit(ctx: CanvasRenderingContext2D, s: CockpitState): void {
  const lateral = Math.sin(s.time * 0.9) * 1.2 + Math.sin(s.steer * 2) * 2;
  // The cabin is one rigid cut-out, so it slides with your head and whatever
  // strip it uncovers at the edge it slid away from is carried out of frame.
  const panX = -s.look * LOOK_PAN;
  const edgeW = Math.abs(panX) + OVERHANG;
  cabinEdge(ctx, panX > 0 ? -OVERHANG : VIEW_W + OVERHANG - edgeW, edgeW);

  ctx.save();
  ctx.translate(lateral + panX, s.bob);

  // Roof lining and the top of the windscreen.
  paperRect(ctx, -20, -20, VIEW_W + 40, 76, INK, 3201, 1.2, { shadow: 0, stroke: null });
  paperRect(ctx, -20, 42, VIEW_W + 40, 16, VINYL, 3202, 1, { shadow: 0, stroke: null });

  // Sun visors, both folded up against the headliner.
  paper(ctx, [[-10, 20], [210, 34], [204, 70], [-10, 62]], VINYL_LIGHT, { shadow: 0.18, edge: 1.6 });
  paper(ctx, [[VIEW_W + 10, 20], [VIEW_W - 210, 34], [VIEW_W - 204, 70], [VIEW_W + 10, 62]], VINYL_LIGHT, {
    shadow: 0.18,
    edge: 1.6,
  });

  // Rear-view mirror on its stalk.
  paperRect(ctx, WHEEL_X - 7, 44, 14, 34, VINYL_LIGHT, 3203, 0.6, { shadow: 0.16, stroke: null });
  paperRect(ctx, WHEEL_X - 62, 74, 124, 56, INK, 3204, 1.2, { shadow: 0.26, edge: 2 });
  paperRect(ctx, WHEEL_X - 52, 83, 104, 38, '#93b7c6', 3205, 0.6, { shadow: 0, edge: 1.2 });
  // a hint of the road sliding away behind you
  paperRect(ctx, WHEEL_X - 12, 96, 10, 26, '#8e8a80', 3206, 0.4, { shadow: 0, stroke: null });
  paper(ctx, [[WHEEL_X - 52, 121], [WHEEL_X + 52, 121], [WHEEL_X + 52, 116], [WHEEL_X - 52, 112]], '#b9ada0', {
    shadow: 0,
    stroke: null,
  });

  // A-pillars, leaning in toward the roof.
  paper(ctx, [[-12, -12], [92, -12], [166, VIEW_H + 12], [-12, VIEW_H + 12]], VINYL, { shadow: 0.2, stroke: null });
  paper(ctx, [[-12, -12], [74, -12], [96, VIEW_H + 12], [-12, VIEW_H + 12]], VINYL_LIGHT, {
    shadow: 0,
    stroke: null,
  });
  paper(
    ctx,
    [[VIEW_W + 12, -12], [VIEW_W - 92, -12], [VIEW_W - 166, VIEW_H + 12], [VIEW_W + 12, VIEW_H + 12]],
    VINYL,
    { shadow: 0.2, stroke: null },
  );
  paper(
    ctx,
    [[VIEW_W + 12, -12], [VIEW_W - 74, -12], [VIEW_W - 96, VIEW_H + 12], [VIEW_W + 12, VIEW_H + 12]],
    VINYL_LIGHT,
    { shadow: 0, stroke: null },
  );

  // Dashboard: a wide slab with a padded roll along the top.
  const dash: Pt[] = [
    [-20, 470],
    [180, 452],
    [420, 442],
    [WHEEL_X, 438],
    [860, 442],
    [1100, 452],
    [VIEW_W + 20, 470],
    [VIEW_W + 20, VIEW_H + 20],
    [-20, VIEW_H + 20],
  ];
  paper(ctx, dash, VINYL, { shadow: 0, stroke: null });
  paper(ctx, [[-20, 462], [180, 444], [420, 434], [WHEEL_X, 430], [860, 434], [1100, 444], [VIEW_W + 20, 462], [-20, 476]], VINYL_LIGHT, {
    shadow: 0.14,
    stroke: null,
  });

  // Instrument binnacle
  paper(ctx, [[330, 606], [352, 500], [470, 462], [810, 462], [928, 500], [950, 606], [330, 606]], INK, {
    shadow: 0.22,
    edge: 2,
  });
  dial(ctx, 470, 536, 60, s.mph / 120, 'MPH', 3310);
  dial(ctx, 810, 536, 60, s.hp, 'BODY', 3320);

  // Centre plate: speed in digits and the gear it thinks it is in.
  paperRect(ctx, WHEEL_X - 88, 486, 176, 52, PAL.kraft, 3330, 1, { shadow: 0.2, edge: 1.4 });
  paperText(ctx, String(Math.round(s.mph)), WHEEL_X - 16, 520, 30, PAL.black, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, 'MPH', WHEEL_X + 54, 518, 12, PAL.kraftDark, { align: 'right', shadow: 0, stroke: null });
  paperEllipse(ctx, WHEEL_X + 66, 512, 15, 15, PAL.mustard, 3331, 0.5, 14, { shadow: 0, edge: 1.2 });
  paperText(ctx, 'D', WHEEL_X + 66, 519, 16, PAL.black, { align: 'center', shadow: 0, stroke: null });

  // Vents either side of the binnacle.
  for (const vx of [250, 1014]) {
    paperRect(ctx, vx, 486, 62, 34, INK, 3340 + vx, 0.6, { shadow: 0, stroke: null });
    for (let i = 0; i < 3; i++) {
      paperRect(ctx, vx + 8, 494 + i * 9, 46, 4, '#6d6157', 3345 + vx + i, 0.3, { shadow: 0, stroke: null });
    }
  }

  // Radio strip, low and right of the wheel.
  paperRect(ctx, 880, 596, 150, 44, INK, 3360, 0.8, { shadow: 0.18, edge: 1.4 });
  paperRect(ctx, 890, 605, 88, 26, '#b8c9a2', 3361, 0.4, { shadow: 0, edge: 1.1 });
  paperText(ctx, '87.9', 896, 624, 13, '#2f3a2a', { shadow: 0, stroke: null });
  for (let i = 0; i < 3; i++) {
    paperRect(ctx, 986 + i * 14, 606, 10, 24, i === 1 ? PAL.mustard : PAL.kraftDark, 3365 + i, 0.3, {
      shadow: 0,
      edge: 1,
    });
  }

  // The wheel: rotate inside the squash so it turns like a cutout on a pin.
  ctx.save();
  ctx.translate(WHEEL_X, WHEEL_Y);
  ctx.scale(1, SQUASH);
  ctx.rotate(s.steer);
  paper(ctx, ellipseRing(WHEEL_R, WHEEL_R, 44), '#39312b', { shadow: 0.22, edge: 2.2 });
  paper(ctx, ellipseRing(WHEEL_R - 3, WHEEL_R - 3, 12), '#241f1b', { shadow: 0, stroke: null });
  paper(ctx, bar(0, 0, 0, -WHEEL_R + 30, 20), '#443a33', { shadow: 0.12, edge: 1.4 });
  paper(ctx, bar(0, 0, -WHEEL_R + 40, WHEEL_R * 0.62, 18), '#443a33', { shadow: 0.12, edge: 1.4 });
  paper(ctx, bar(0, 0, WHEEL_R - 40, WHEEL_R * 0.62, 18), '#443a33', { shadow: 0.12, edge: 1.4 });
  paperEllipse(ctx, 0, 0, 74, 74, '#2b2520', 3401, 0.8, 22, { shadow: 0.2, edge: 2 });
  paperEllipse(ctx, 0, 0, 52, 52, PAL.kraft, 3402, 0.6, 20, { shadow: 0, edge: 1.4 });
  paper(ctx, starPts(0, 0, 22, 5, 3403, 0.5), PAL.black, { shadow: 0, stroke: null });

  // Hands at ten and two, drawn upright inside the squashed wheel.
  for (const side of [-1, 1]) {
    const hx = side * WHEEL_R * 0.7;
    const hy = -WHEEL_R * 0.7;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(side * -0.24 + s.steer * 0.1);
    ctx.scale(1, 1 / SQUASH);
    paper(ctx, [[-26, -6], [26, -6], [30, 30], [-30, 30]], PAL.brownDark, { shadow: 0, stroke: null });
    paperRect(ctx, -30, -14, 60, 20, PAL.brown, 3410 + side, 0.7, { shadow: 0.18, edge: 1.4 });
    paperEllipse(ctx, 0, 20, 30, 30, PAL.skin, 3420 + side, 1, 18, { shadow: 0.2, edge: 1.5 });
    paperEllipse(ctx, side * -22, 8, 11, 18, PAL.skinDark, 3430 + side, 0.7, 12, { shadow: 0.1, stroke: null });
    ctx.restore();
  }
  ctx.restore();

  // Little hints stitched into the dash.
  paperText(ctx, 'V  CHASE CAM', 206, VIEW_H - 26, 11, PAL.kraft, { shadow: 0, stroke: null });
  paperText(ctx, 'SPACE  HANDBRAKE', VIEW_W - 206, VIEW_H - 26, 11, PAL.kraft, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });

  // A hairline of glare across the windscreen, so the glass reads as glass.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = PAL.paper;
  ctx.beginPath();
  ctx.moveTo(120, 90);
  ctx.lineTo(430, 60);
  ctx.lineTo(300, 430);
  ctx.lineTo(150, 430);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
