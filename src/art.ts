import {
  DISTRICTS,
  FIXED_LOOK_STYLE,
  HAIR_OPTIONS,
  HORIZON,
  PAL,
  PANT_COLORS,
  ROADS,
  ROAD_SPAN,
  SHIRT_COLORS,
  SKIN_TONES,
  VIEW_H,
  VIEW_W,
  WORLD,
} from './config';
import { drawCurlsDoll, drawDollHead, drawMaskDoll } from './dolls';
import { LAND, WATERS } from './geo';
import { ITEMS, ItemDef } from './inventory';
import { Npc } from './npcs';
import { VehicleKind } from './vehicles';
import { mixHex } from './daylight';
import type { Debris, Look } from './entities';
import { hash, paper, paperEllipse, paperRect, paperText, shade, starPts, wobble, rectPts } from './paper';

// ---------------------------------------------------------------------------
// Enemies: square bodies, big flappy paper heads
// ---------------------------------------------------------------------------

const BODY_W = 46;
const BODY_TOP = -62;
const BODY_H = 44;
const NECK_Y = -62;
const HEAD_CY = -26;
const HEAD_RX = 33;
const HEAD_RY = 28;
/** The vest and gloves every Sweatport local seems to own. */
const VEST = '#33302c';
const GLOVE = '#2b2724';
/** How far a hop lifts the doll's drawn body, in its own units. */
export const AIR_LIFT = 34;


export interface EnemyVisual {
  look: Look;
  walk: number;
  headAng: number;
  legs: number;
  state: string;
  hpFrac: number;
  size: number;
  /** 0 grounded, 1 at the top of a hop: legs tuck and the shadow shrinks. */
  air?: number;
  /** 0..1 stride amount, eased so a stop plants the feet instead of snapping. */
  gait?: number;
  /** 0..1 night, so the lens deepens as the street goes dark under it. */
  night?: number;
}

/** The face off the reference sheet: big white ovals, small pupils, stubble. */
function drawFace(
  ctx: CanvasRenderingContext2D,
  look: Look,
  cy: number,
  shout: boolean,
  seed: number,
): void {
  const ex = 13;
  const ey = cy + 1;
  for (const s of [-1, 1]) {
    paperEllipse(ctx, s * ex, ey, 12, 13, PAL.paper, 41 + s, 0.4, 16, {
      stroke: PAL.black,
      edge: 2.6,
      shadow: 0,
    });
  }
  // The pupils sit slightly inboard and off-centre, as if drawn by hand.
  const shift = (hash(seed) - 0.5) * 3;
  paperEllipse(ctx, -ex + 2 + shift, ey + 2, 3.4, 3.8, PAL.black, 43, 0.2, 10, {
    stroke: null,
    shadow: 0,
  });
  paperEllipse(ctx, ex - 2 + shift, ey + 2, 3.4, 3.8, PAL.black, 44, 0.2, 10, {
    stroke: null,
    shadow: 0,
  });

  // Thick brows, tilted in over the nose until the lad looks put out.
  const brow = shade(look.hair, -0.45);
  ctx.save();
  ctx.translate(-ex, cy - 14);
  ctx.rotate(0.22);
  paperRect(ctx, -10, 0, 20, 6, brow, 45, 0.5, { shadow: 0, stroke: PAL.black, edge: 1.6 });
  ctx.restore();
  ctx.save();
  ctx.translate(ex, cy - 14);
  ctx.rotate(-0.22);
  paperRect(ctx, -10, 0, 20, 6, brow, 46, 0.5, { shadow: 0, stroke: PAL.black, edge: 1.6 });
  ctx.restore();

  // Nose: one hand-drawn hook.
  ctx.save();
  ctx.strokeStyle = shade(look.skin, -0.32);
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, cy + 8, 5, 0.15 * Math.PI, 0.7 * Math.PI);
  ctx.stroke();
  ctx.restore();

  // Stubble along the jaw, a few dots either side of the mouth.
  ctx.fillStyle = shade(look.skin, -0.3);
  for (let i = 0; i < 10; i++) {
    const side = i < 5 ? -1 : 1;
    const t = (i % 5) / 4;
    const x = side * (13 + t * 12);
    const y = cy + 10 + t * 14;
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth: a small dark slot, or an open shout while swinging.
  const my = cy + 17;
  paperRect(ctx, -6, my - (shout ? 5 : 3), 12, shout ? 12 : 6, PAL.black, 47, 0.5, {
    shadow: 0,
    stroke: null,
  });
  if (shout) {
    paperRect(ctx, -4, my - 3, 8, 3, PAL.paper, 48, 0.3, { shadow: 0, stroke: null });
  }
}

function drawHair(ctx: CanvasRenderingContext2D, hair: string, style: number): void {
  const cy = HEAD_CY;
  if (style === 1) {
    // beanie, sitting above the brow line
    paper(ctx, wobble(rectPts(-31, cy - 46, 62, 22, 5), 1.2, 51), hair, {
      stroke: PAL.black,
      edge: 3,
    });
    paperRect(ctx, -34, cy - 26, 68, 8, hair, 52, 1, { shadow: 0.14, stroke: PAL.black, edge: 2.4 });
    paperEllipse(ctx, 0, cy - 46, 6, 5, shade(hair, 0.25), 53, 0.4, 12, { shadow: 0, stroke: null });
  } else if (style === 2) {
    // a low cap with spikes pushed through it
    paper(ctx, wobble(rectPts(-32, cy - 34, 64, 16, 5), 1.3, 54), hair, {
      stroke: PAL.black,
      edge: 3,
    });
    for (let i = 0; i < 5; i++) {
      const bx = -24 + i * 12;
      paper(
        ctx,
        wobble(
          [
            [bx - 6, cy - 18],
            [bx, cy - 44 - hash(i + 3) * 8],
            [bx + 6, cy - 18],
          ],
          0.9,
          i + 61,
        ),
        hair,
        { shadow: 0.14, edge: 2.6, stroke: PAL.black },
      );
    }
  } else if (style === 3) {
    // the reference mop: a cap with a jagged fringe over the brow
    paper(
      ctx,
      wobble(
        [
          [-34, cy + 2],
          [-34, cy - 16],
          [-24, cy - 28],
          [0, cy - 32],
          [24, cy - 28],
          [34, cy - 16],
          [34, cy + 2],
          [24, cy - 6],
          [12, cy - 12],
          [0, cy - 5],
          [-13, cy - 13],
          [-25, cy - 4],
        ],
        0.9,
        71,
      ),
      hair,
      { shadow: 0.2, edge: 3.2, stroke: PAL.black },
    );
  } else {
    // side tufts over a low band, so it reads as a cut rather than a bald cap
    paper(ctx, wobble(rectPts(-31, cy - 26, 62, 12, 5), 1.2, 83), hair, {
      stroke: PAL.black,
      edge: 2.8,
    });
    paperEllipse(ctx, -30, cy + 2, 6, 11, hair, 81, 0.5, 12, { shadow: 0, stroke: PAL.black, edge: 2.2 });
    paperEllipse(ctx, 30, cy + 2, 6, 11, hair, 82, 0.5, 12, { shadow: 0, stroke: PAL.black, edge: 2.2 });
  }
  // A couple of sketchy glints, the way the reference draws hair lines.
  ctx.save();
  ctx.strokeStyle = shade(hair, 0.3);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-20 + i * 14, cy - 26 + i * 3);
    ctx.quadraticCurveTo(-12 + i * 14, cy - 17 + i * 3, -5 + i * 14, cy - 24 + i * 3);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The shadow the show puts under everybody: one flat lens of shade on the
 * ground under the feet, about as wide as the figure. Unlike the cast shade on
 * cars and houses it has no direction — the sun never stretches it — which is
 * what keeps a street of these reading as South Park rather than a diorama of
 * lit paper.
 */
export function drawCharacterShadow(
  ctx: CanvasRenderingContext2D,
  half: number,
  air = 0,
  night = 0,
): void {
  // It shrinks and fades a little as the doll leaves the ground.
  const k = 1 - 0.4 * air;
  // The lens deepens after dark and turns a cold ink, because a midday-grey
  // blob simply disappears on the night street: the shade has to sit darker
  // than pavement that is already nearly black.
  const n = Math.min(1, Math.max(0, night));
  // Capped well short of black: on pavement a streetlamp is already throwing
  // light on, a full-depth lens turns into an ink puddle next to its own shadow.
  const a = 0.3 + 0.18 * n - 0.18 * air;
  const r = Math.round(30 - 10 * n);
  const g = Math.round(27 - 1 * n);
  const b = Math.round(25 + 14 * n);
  paperEllipse(ctx, 0, 0, half * k, half * 0.23 * k, `rgba(${r},${g},${b},${a.toFixed(3)})`, 9, 0.55, 24, {
    shadow: 0,
    stroke: null,
  });
}

/** Draw one whole cutout. ctx must already sit at the feet, in world units. */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  v: EnemyVisual,
  tint: string | null,
  back = false,
): void {
  const look = v.look;
  const fill = (c: string) => tint ?? c;
  const flat = tint !== null;
  const air = v.air ?? 0;
  const swing = air > 0 ? 0 : Math.sin(v.legs * 2.1) * 0.55;
  const seed = Math.round(hash(v.size * 991 + v.walk * 0.001) * 500);

  // Every character carries the show's lens, scaled to its build; the hit
  // flash (`flat`) whitens the whole cutout, so the shade goes with it.
  if (!flat) {
    drawCharacterShadow(ctx, look.hairStyle === 4 ? 30 : look.hairStyle === 5 ? 22 : 32, air, v.night ?? 0);
  }
  if (air > 0) {
    ctx.save();
    ctx.translate(0, -air * AIR_LIFT);
  }

  // The two characters off the reference sheet have their own renderer, drawn
  // to that sheet's proportions instead of this squat doll's.
  if (look.hairStyle === 4 || look.hairStyle === 5) {
    const doll = look.hairStyle === 4 ? drawCurlsDoll : drawMaskDoll;
    doll(ctx, look, tint, back, {
      swing,
      air,
      headAng: v.headAng,
      shout: v.state === 'windup',
      seed,
      gait: v.gait,
    });
    if (air > 0) ctx.restore();
    if (v.hpFrac < 0.999 && !flat) {
      const w = 40;
      const filled = Math.ceil(v.hpFrac * 4);
      for (let i = 0; i < 4; i++) {
        paperRect(ctx, -w / 2 + i * 10 + 1, -150, 8, 5, i < filled ? PAL.red : PAL.kraft, 500 + i, 0.4, {
          shadow: 0,
          edge: 1,
        });
      }
    }
    return;
  }

  // legs, with shoes on the ends. In the air they scissor: one knee up, one
  // trailing, which is the pose that reads as a leap from behind.
  const leg = (x: number, ang: number, s: number) => {
    ctx.save();
    ctx.translate(x, -18);
    ctx.rotate(ang);
    if (air > 0) ctx.scale(1, 1 - 0.28 * air);
    paperRect(ctx, -6, 0, 12, 18, fill(look.pants), s, 0.7, {
      shadow: flat ? 0 : 0.16,
      stroke: PAL.black,
      edge: 2.4,
    });
    paperRect(ctx, -7, 13, 16, 6, fill(GLOVE), s + 1, 0.5, {
      shadow: 0,
      stroke: PAL.black,
      edge: 1.8,
    });
    ctx.restore();
  };
  leg(-12, swing * 0.55 - air * 1.05, seed + 2);
  leg(12, -swing * 0.55 + air * 0.7, seed + 3);

  // body: the shirt, with the black vest laid over the middle of it
  paperRect(ctx, -BODY_W / 2, BODY_TOP, BODY_W, BODY_H, fill(look.shirt), seed + 4, 1.1, {
    shadow: flat ? 0 : 0.22,
    stroke: PAL.black,
    edge: 3.2,
  });
  paperRect(ctx, -19, BODY_TOP + 5, 38, BODY_H - 7, fill(VEST), seed + 5, 0.7, {
    shadow: 0,
    stroke: PAL.black,
    edge: 2,
  });
  // Collar, zip and pocket are front-of-vest only; the back is plain cloth.
  if (!back) {
    paperRect(ctx, -11, BODY_TOP + 5, 22, 6, shade(VEST, 0.18), seed + 6, 0.4, {
      shadow: 0,
      stroke: PAL.black,
      edge: 1.4,
    });
    ctx.save();
    ctx.strokeStyle = shade(VEST, 0.4);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, BODY_TOP + 12);
    ctx.lineTo(0, BODY_TOP + BODY_H - 4);
    ctx.stroke();
    ctx.restore();
    paperRect(ctx, 5, BODY_TOP + 18, 12, 8, fill(VEST), seed + 7, 0.4, {
      shadow: 0,
      stroke: PAL.black,
      edge: 1.6,
    });
  }

  // arms, ending in black gloves
  const arm = (x: number, ang: number, s: number) => {
    ctx.save();
    ctx.translate(x, -58);
    ctx.rotate(ang);
    paperRect(ctx, -6.5, 0, 13, 34, fill(look.shirt), s, 0.7, {
      shadow: flat ? 0 : 0.18,
      stroke: PAL.black,
      edge: 2.6,
    });
    // shirt cuff, so the black glove is not lost against the black vest
    paperRect(ctx, -6.5, 24, 13, 5, fill(shade(look.shirt, -0.28)), s + 2, 0.3, {
      shadow: 0,
      stroke: PAL.black,
      edge: 1.4,
    });
    paperEllipse(ctx, 0, 31, 8.5, 9, fill(GLOVE), s + 1, 0.5, 14, {
      shadow: flat ? 0 : 0.16,
      stroke: PAL.black,
      edge: 2.2,
    });
    ctx.restore();
  };
  arm(-BODY_W / 2 - 2, -swing * 0.8 - 0.08, seed + 8);
  arm(BODY_W / 2 + 2, swing * 0.8 + 0.08, seed + 9);

  // head, on its spring pivot at the neck
  ctx.save();
  ctx.translate(0, NECK_Y);
  ctx.rotate(v.headAng);
  paperRect(ctx, -8, -12, 16, 18, fill(look.skin), seed + 10, 0.7, {
    shadow: flat ? 0 : 0.14,
    stroke: PAL.black,
    edge: 2.4,
  });
  paperEllipse(ctx, 0, HEAD_CY, HEAD_RX, HEAD_RY, fill(look.skin), seed + 11, 1.1, 26, {
    shadow: flat ? 0 : 0.24,
    stroke: PAL.black,
    edge: 3.4,
  });
  if (back) {
    // Seen from behind: a head of hair, the nape of a neck, and nothing else.
    paperEllipse(ctx, 0, HEAD_CY - 2, HEAD_RX, HEAD_RY - 2, fill(look.hair), seed + 11, 1.2, 26, {
      shadow: flat ? 0 : 0.22,
      stroke: PAL.black,
      edge: 3.4,
    });
    paperEllipse(ctx, 0, HEAD_CY + HEAD_RY * 0.74, HEAD_RX * 0.6, HEAD_RY * 0.3, fill(look.skin), seed + 12, 0.8, 14, {
      shadow: 0,
      stroke: PAL.black,
      edge: 2.2,
    });
  } else if (flat) {
    // Hit flash: the whole cutout goes white, so only the ink stays.
    paperEllipse(ctx, 0, HEAD_CY - 10, HEAD_RX - 2, 15, tint, seed + 13, 1, 20, { shadow: 0, stroke: null });
    paperEllipse(ctx, -10, HEAD_CY + 1, 3, 3.4, PAL.black, 45, 0.2, 8, { shadow: 0, stroke: null });
    paperEllipse(ctx, 10, HEAD_CY + 1, 3, 3.4, PAL.black, 46, 0.2, 8, { shadow: 0, stroke: null });
    ctx.strokeStyle = PAL.black;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, HEAD_CY + 18);
    ctx.lineTo(6, HEAD_CY + 18);
    ctx.stroke();
  } else {
    drawHair(ctx, fill(look.hair), look.hairStyle);
    drawFace(ctx, look, HEAD_CY, v.state === 'windup', seed);
  }
  ctx.restore();

  if (air > 0) ctx.restore();

  // damage pips above the head
  if (v.hpFrac < 0.999 && !flat) {
    const w = 40;
    const filled = Math.ceil(v.hpFrac * 4);
    for (let i = 0; i < 4; i++) {
      paperRect(ctx, -w / 2 + i * 10 + 1, -150, 8, 5, i < filled ? PAL.red : PAL.kraft, 500 + i, 0.4, {
        shadow: 0,
        edge: 1,
      });
    }
  }
}

/** The player's pistol, held at the hip of the paper doll in third person. */
export function drawHeldGun(ctx: CanvasRenderingContext2D, tone: string, back: boolean): void {
  const steel = shade(tone, -0.06);
  const dark = shade(tone, -0.4);
  ctx.save();
  // Seen from behind, the right hand sits on the viewer's right; from the front,
  // it is on the left.
  ctx.translate(back ? 24 : -24, -34);
  ctx.rotate(back ? 0.12 : -0.12);
  paperRect(ctx, -5, -4, 10, 21, '#6b4529', 781, 0.6, { shadow: 0.16, edge: 1.1 });
  paperRect(ctx, -11, -13, 26, 10, steel, 782, 0.6, { shadow: 0.2, edge: 1.1 });
  paperRect(ctx, 13, -11.5, 8, 6, dark, 783, 0.4, { shadow: 0, edge: 1 });
  ctx.restore();
}

/** A single loose piece, drawn centred on the origin. Used by flying debris. */
export function drawLoosePart(
  ctx: CanvasRenderingContext2D,
  kind: Debris['kind'],
  look: Look,
  seed: number,
): void {
  if (kind === 'head') {
    // The sheet characters carry their own head, hair and mask.
    if (look.hairStyle === 4 || look.hairStyle === 5) {
      drawDollHead(ctx, look, look.hairStyle);
      return;
    }
    paperEllipse(ctx, 0, 0, HEAD_RX, HEAD_RY, look.skin, seed, 1.2, 22, {
      shadow: 0.16,
      stroke: PAL.black,
      edge: 3,
    });
    // Face and hair live in head-space, so shift them onto the origin.
    ctx.save();
    ctx.translate(0, -HEAD_CY);
    drawHair(ctx, look.hair, look.hairStyle);
    drawFace(ctx, look, HEAD_CY, false, seed);
    ctx.restore();
  } else if (kind === 'body') {
    paperRect(ctx, -BODY_W / 2, -BODY_H / 2, BODY_W, BODY_H, look.shirt, seed, 1.2, {
      shadow: 0.16,
      stroke: PAL.black,
      edge: 2.6,
    });
  } else if (kind === 'arm') {
    paperRect(ctx, -6, -15, 12, 30, look.shirt, seed, 0.8, { shadow: 0.14, stroke: PAL.black, edge: 2.2 });
    paperEllipse(ctx, 0, 16, 6, 5.5, GLOVE, seed + 1, 0.4, 10, { shadow: 0.1, stroke: PAL.black, edge: 1.8 });
  } else {
    paperRect(ctx, -6, -16, 12, 32, look.pants, seed, 0.8, { shadow: 0.14 });
  }
}

// ---------------------------------------------------------------------------
// Scenery props
// ---------------------------------------------------------------------------

/** `bend` shears the tree from the roots: positive leans it toward screen right. */
export function drawTree(ctx: CanvasRenderingContext2D, seed: number, bend = 0): void {
  ctx.save();
  ctx.transform(1, 0, -bend, 1, 0, 0);
  paperEllipse(ctx, 0, -2, 26, 7, 'rgba(45,38,30,0.2)', 1, 0.6, 14, { shadow: 0, stroke: null });
  paperRect(ctx, -9, -96, 18, 96, PAL.brown, seed, 1.4, { shadow: 0.2 });
  paperRect(ctx, -4, -90, 6, 84, shade(PAL.brown, -0.16), seed + 1, 1, { shadow: 0, edge: 1 });
  const blobs: [number, number, number, number][] = [
    [-22, -104, 30, 26],
    [22, -100, 28, 24],
    [0, -132, 38, 30],
    [-10, -156, 24, 20],
  ];
  for (let i = 0; i < blobs.length; i++) {
    const [x, y, rx, ry] = blobs[i];
    paperEllipse(ctx, x, y, rx, ry, i % 2 ? PAL.leaf : shade(PAL.leaf, 0.1), seed + 2 + i, 1.8, 20, {
      shadow: 0.16,
    });
  }
  paperEllipse(ctx, -16, -142, 14, 11, shade(PAL.leaf, 0.22), seed + 9, 1.2, 16, { shadow: 0.1 });
  ctx.restore();
}

export function drawBush(ctx: CanvasRenderingContext2D, seed: number): void {
  paperEllipse(ctx, 0, -1, 22, 6, 'rgba(45,38,30,0.18)', 1, 0.5, 12, { shadow: 0, stroke: null });
  const blobs: [number, number, number][] = [
    [-14, -14, 15],
    [12, -16, 17],
    [0, -26, 18],
  ];
  for (let i = 0; i < blobs.length; i++) {
    const [x, y, r] = blobs[i];
    paperEllipse(ctx, x, y, r, r * 0.85, i % 2 ? PAL.leafDark : PAL.leaf, seed + i, 1.3, 16, {
      shadow: 0.14,
    });
  }
}

export function drawCrate(ctx: CanvasRenderingContext2D, seed: number): void {
  paperEllipse(ctx, 0, -1, 24, 7, 'rgba(45,38,30,0.2)', 1, 0.6, 12, { shadow: 0, stroke: null });
  paperRect(ctx, -26, -52, 52, 52, PAL.kraft, seed, 1.3, { shadow: 0.22 });
  paperRect(ctx, -26, -52, 52, 9, shade(PAL.kraft, -0.14), seed + 1, 1, { shadow: 0, edge: 1.1 });
  ctx.strokeStyle = shade(PAL.kraft, -0.3);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-24, -50);
  ctx.lineTo(24, -4);
  ctx.moveTo(24, -50);
  ctx.lineTo(-24, -4);
  ctx.stroke();
}

export function drawRock(ctx: CanvasRenderingContext2D, seed: number): void {
  paperEllipse(ctx, 0, -1, 22, 6, 'rgba(45,38,30,0.2)', 1, 0.5, 12, { shadow: 0, stroke: null });
  paper(ctx, wobble(rectPts(-24, -26, 48, 26, 4), 3.2, seed), PAL.grey, { shadow: 0.2 });
  paperEllipse(ctx, -8, -20, 12, 7, shade(PAL.grey, 0.18), seed + 1, 1, 12, { shadow: 0, stroke: null });
}

export function drawTuft(ctx: CanvasRenderingContext2D, seed: number): void {
  for (let i = 0; i < 3; i++) {
    const bx = -5 + i * 5;
    const h = 9 + hash(seed + i) * 8;
    paper(
      ctx,
      [
        [bx - 2.6, 0],
        [bx + (hash(seed + i * 3) - 0.5) * 5, -h],
        [bx + 2.6, 0],
      ],
      PAL.grassDark,
      { shadow: 0.1, edge: 1 },
    );
  }
}

export interface SwimState {
  /** Stroke phase in radians; the arms are half a cycle apart. */
  stroke: number;
  /** 0 with your head up, 1 under the surface. */
  dive: number;
  /** Air left while under, 0..1. */
  breath: number;
  skin: string;
  shirt: string;
  time: number;
}

/**
 * The swimmer's own cut-out: two arms at the surface and the water they are in,
 * cut from one sheet with a torn edge. The sheet climbs the frame as your head
 * goes under, so a dive reads as the sea rising over the lens.
 */
export function drawSwim(ctx: CanvasRenderingContext2D, s: SwimState): void {
  const surface = VIEW_H - 46 - s.dive * (VIEW_H + 90);
  const skinDark = shade(s.skin, -0.18);
  const FOAM = '#efe9dc';
  const arms = Math.max(0, 1 - s.dive * 1.3);

  // ---- arms: one reaches forward while the other pulls back ----
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const reach = Math.sin(s.stroke + i * Math.PI);
    const lift = 0.5 + 0.5 * Math.cos(s.stroke + i * Math.PI);
    const ex = VIEW_W * 0.5 + side * 380;
    const ey = VIEW_H + 60;
    const hx = VIEW_W * 0.5 + side * (225 - 105 * reach);
    const hy = surface - 48 - 42 * reach - 16 * lift * (1 - Math.max(0, reach));
    const len = Math.hypot(hx - ex, hy - ey);
    // The wash where the arm goes through the surface, behind the hand.
    if (reach < 0.2 && arms > 0.02) {
      ctx.save();
      ctx.globalAlpha = (0.2 - reach) * 3.6 * arms;
      paperEllipse(ctx, hx, surface + 10, 58, 16, FOAM, 734 + i * 9, 1.6, 14, {
        shadow: 0,
        stroke: null,
      });
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = arms;
    ctx.translate(ex, ey);
    ctx.rotate(Math.atan2(hy - ey, hx - ex));
    paperRect(ctx, -20, -30, len * 0.44, 60, s.shirt, 730 + i * 9, 1.6, { shadow: 0.2 });
    paperRect(ctx, len * 0.36, -22, len * 0.5, 44, s.skin, 731 + i * 9, 1.2, { shadow: 0.16 });
    paperRect(ctx, len * 0.4, -22, len * 0.42, 10, skinDark, 732 + i * 9, 0.8, { shadow: 0, stroke: null });
    paperEllipse(ctx, len * 0.92, 0, 34, 25, s.skin, 733 + i * 9, 1.1, 16, {
      shadow: 0.18,
      stroke: PAL.black,
      edge: 2.2,
    });
    ctx.strokeStyle = skinDark;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let f = -1; f <= 1; f++) {
      const a = f * 0.4;
      ctx.beginPath();
      ctx.moveTo(len * 0.92 + Math.cos(a) * 18, Math.sin(a) * 14);
      ctx.lineTo(len * 0.92 + Math.cos(a) * 46, Math.sin(a) * 34);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- the water: one sheet, torn along its top edge ----
  const crest: [number, number][] = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const x = -20 + ((VIEW_W + 40) * i) / n;
    crest.push([x, surface + Math.sin(x * 0.012 + s.time * 1.9) * 8 + Math.sin(x * 0.027 - s.time * 2.4) * 4]);
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(crest[0][0], surface - 140);
  for (const [x, y] of crest) ctx.lineTo(x, y);
  ctx.lineTo(VIEW_W + 20, VIEW_H + 140);
  ctx.lineTo(-20, VIEW_H + 140);
  ctx.closePath();
  ctx.globalAlpha = 0.32 + 0.46 * s.dive;
  ctx.fillStyle = PAL.sea;
  ctx.fill();

  // Below the surface everything is seen through the sheet: caustics, then the
  // bubbles coming off the paper.
  ctx.clip();
  ctx.globalAlpha = 0.28 + 0.34 * s.dive;
  ctx.strokeStyle = '#c3e6ee';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    for (let x = -20; x <= VIEW_W + 20; x += 34) {
      const y = surface + 46 + i * 64 + Math.sin(x * 0.02 + s.time * 1.3 + i) * 9;
      if (x < 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  if (s.dive > 0.12) {
    for (let i = 0; i < 10; i++) {
      const t = (s.time * 0.32 + i * 0.23) % 1;
      const bx = VIEW_W * 0.5 + Math.sin(i * 2.3) * (60 + i * 34);
      const by = VIEW_H + 20 - t * (VIEW_H + 160);
      ctx.globalAlpha = (0.25 + 0.5 * s.dive) * (1 - t);
      paperEllipse(ctx, bx, by, 4 + (i % 3) * 2.4, 4 + (i % 3) * 2.4, '#e4f2f6', 750 + i, 0.5, 12, {
        shadow: 0,
        stroke: 'rgba(43,39,36,0.3)',
        edge: 1,
      });
    }
  }
  ctx.restore();

  // The white line where the sheet was cut, riding the same wave.
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = FOAM;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  crest.forEach(([x, y], i) => (i ? ctx.lineTo(x, y - 2) : ctx.moveTo(x, y - 2)));
  ctx.stroke();
  ctx.restore();

  // ---- air, only while the head is under ----
  if (s.dive > 0.4) {
    const a = Math.min(1, (s.dive - 0.4) * 4);
    const w = 176;
    const x0 = VIEW_W * 0.5 - w / 2;
    const y0 = VIEW_H - 76;
    ctx.save();
    ctx.globalAlpha = a * 0.9;
    paperRect(ctx, x0, y0, w, 26, PAL.kraft, 760, 1.1, { shadow: 0.24 });
    ctx.globalAlpha = a;
    paperText(ctx, 'AIR', x0 + 14, y0 + 18, 11, PAL.black, { shadow: 0, stroke: null });
    paperRect(ctx, x0 + 46, y0 + 11, 118, 7, 'rgba(43,39,36,0.2)', 761, 0.2, { shadow: 0, stroke: null });
    paperRect(ctx, x0 + 46, y0 + 11, Math.max(2, 118 * s.breath), 7, s.breath > 0.3 ? PAL.seaShallow : PAL.red, 762, 0.2, {
      shadow: 0,
      stroke: null,
    });
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// HUD + screens
// ---------------------------------------------------------------------------

function card(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  label: string,
): void {
  paperRect(ctx, x, y, w, h, PAL.kraft, seed, 1.2, { shadow: 0.28 });
  paperText(ctx, label, x + 14, y + h - 12, 17, PAL.black, { shadow: 0, stroke: null });
}

/** A slim, slightly translucent card — the default plate for the clean HUD. */
export function plate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  alpha = 0.88,
  fill = PAL.cream,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  paperRect(ctx, x, y, w, h, fill, seed, 0.8, {
    shadow: 0.16,
    edge: 1.2,
    stroke: 'rgba(43,39,36,0.45)',
  });
  ctx.restore();
}

export function drawHud(
  ctx: CanvasRenderingContext2D,
  s: {
    health: number;
    ammo: number;
    maxAmmo: number;
    heat: number;
    reload: number;
    driving: boolean;
    phone: boolean;
    crouched: boolean;
    /** Wave loop only: which wave is up, and what is left of it. */
    wave?: number;
    waveLeft?: number;
    waveTotal?: number;
  },
): void {
  // Health and the stars share one dark strip under the map, and the whole
  // thing stays away until you are hurt or wanted.
  const hx = 24;
  if (s.health < 99.9 || s.heat > 0) {
    const hot = s.heat > 0;
    ctx.save();
    ctx.globalAlpha = 0.6;
    paperRect(ctx, hx, 220, 190, hot ? 50 : 18, '#1b1712', 404, 0.6, { shadow: 0.18, stroke: null });
    ctx.restore();
    const frac = Math.max(0, Math.min(1, s.health / 100));
    paperRect(ctx, hx + 8, 226, 174, 8, 'rgba(244,238,224,0.22)', 402, 0.2, { shadow: 0, stroke: null });
    if (frac > 0.01) {
      const col = s.health > 55 ? '#6fa055' : s.health > 25 ? PAL.mustard : PAL.red;
      paperRect(ctx, hx + 8, 226, 174 * frac, 8, col, 403, 0.2, { shadow: 0, stroke: null });
    }
    // The five stars are 154 wide, so centre them in the 190 strip instead of
    // letting the row hug the left corner.
    if (hot) drawStars(ctx, hx + 31, 252, s.heat);
  }

  // Stance tag beside the strip, so a crouch shows even at full health with
  // nobody looking for you.
  if (s.crouched) {
    const tagW = 78;
    paperRect(ctx, hx + 198, 221, tagW, 17, PAL.mustard, 407, 0.6, { shadow: 0.2, edge: 1.1 });
    paperText(ctx, 'CROUCHED', hx + 198 + tagW / 2, 233, 9, PAL.black, { align: 'center', shadow: 0, stroke: null });
  }

  // The wave card sits under the clock and above the ammo, on its own paper
  // strip: the run's whole scoreboard, cut out like the rest of the HUD.
  if (s.wave) {
    const ax = VIEW_W - 236;
    const ay = 158;
    plate(ctx, ax, ay, 212, 46, 431, 0.9);
    paperRect(ctx, ax + 13, ay + 10, 7, 26, PAL.mustard, 432, 0.4, { shadow: 0, edge: 1 });
    paperText(ctx, 'WAVE', ax + 30, ay + 21, 10, PAL.kraftDark, { shadow: 0, stroke: null });
    paperText(ctx, `${s.wave}`, ax + 30, ay + 41, 20, PAL.black, { shadow: 0, stroke: null });
    const left = Math.max(0, s.waveLeft ?? 0);
    const total = Math.max(1, s.waveTotal ?? 1);
    paperText(ctx, `${left} LEFT`, ax + 196, ay + 32, 15, PAL.black, {
      align: 'right',
      shadow: 0,
      stroke: null,
    });
    const frac = 1 - Math.min(1, left / total);
    paperRect(ctx, ax + 92, ay + 38, 104, 5, 'rgba(43,39,36,0.2)', 433, 0.2, { shadow: 0, stroke: null });
    paperRect(ctx, ax + 92, ay + 38, Math.max(1, 104 * frac), 5, PAL.mustard, 434, 0.2, {
      shadow: 0,
      stroke: null,
    });
  }

  // The phone covers this corner of the screen, so the ammo card gets out of
  // its way; the health strip on the far side stays where it is.
  if (s.driving || s.phone) return;

  // Ammo rides under the clock, the way an open-world game keeps the gun in
  // the top corner and leaves the bottom right to the weapon view.
  const ax = VIEW_W - 236;
  const ay = 108;
  plate(ctx, ax, ay, 212, 42, 421, 0.88);
  const fracAmmo = s.maxAmmo > 0 ? s.ammo / s.maxAmmo : 0;
  paperText(ctx, `${s.ammo} / ${s.maxAmmo}`, ax + 196, ay + 29, 18, PAL.black, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });
  paperRect(ctx, ax + 16, ay + 34, 180, 5, 'rgba(43,39,36,0.2)', 422, 0.2, { shadow: 0, stroke: null });
  paperRect(
    ctx,
    ax + 16,
    ay + 34,
    Math.max(2, 180 * fracAmmo),
    5,
    s.reload > 0 ? PAL.red : PAL.mustard,
    423,
    0.2,
    { shadow: 0, stroke: null },
  );
  if (s.reload > 0) {
    paperText(ctx, 'RELOADING', ax + 126, ay + 20, 9, PAL.red, { align: 'right', shadow: 0, stroke: null });
  }
}

export function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number, hot: boolean): void {
  const c = hot ? PAL.red : PAL.black;
  paperRect(ctx, cx - 16, cy - 1.6, 10, 3.2, c, 601, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, cx + 6, cy - 1.6, 10, 3.2, c, 602, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, cx - 1.6, cy - 16, 3.2, 10, c, 603, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, cx - 1.6, cy + 6, 3.2, 10, c, 604, 0.3, { shadow: 0, edge: 1 });
}

export function drawBanner(ctx: CanvasRenderingContext2D, text: string, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha * 2);
  const y = HORIZON - 96;
  paperRect(ctx, VIEW_W / 2 - 210, y - 6, 420, 70, PAL.mustard, 701, 1.6, { shadow: 0.3 });
  paperText(ctx, text, VIEW_W / 2, y + 46, 46, PAL.paper, {
    align: 'center',
    shadow: 0.45,
    stroke: PAL.black,
  });
  ctx.restore();
}

function jitteredWord(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  size: number,
  fill: string,
): void {
  ctx.font = `900 ${size}px "Arial Black", "Arial Bold", Impact, sans-serif`;
  const widths = [...text].map((ch) => ctx.measureText(ch).width * 0.94);
  const total = widths.reduce((a, b) => a + b, 0);
  let x = cx - total / 2;
  for (let i = 0; i < text.length; i++) {
    const w = widths[i];
    const rot = (hash(i * 5.7 + size) - 0.5) * 0.16;
    const dy = (hash(i * 3.1 + size * 2) - 0.5) * 14;
    paperText(ctx, text[i], x + w / 2, cy + dy, size, i % 3 === 1 ? PAL.mustard : fill, {
      align: 'center',
      rot,
      shadow: 0.42,
      stroke: PAL.black,
    });
    x += w;
  }
}

/** What the career sheet knows, for the line under the controls card. */
export interface TitleCareer {
  bestWave: number;
  bestScore: number;
  bodies: number;
  guns: number;
}

/** The continue plate on the title card, so a click can be aimed at it. */
export const TITLE_RESUME = { x: VIEW_W / 2 - 210, y: 576, w: 420, h: 52 };

/** The run a closed tab was standing in, offered on the title card. */
export interface TitleResume {
  wave: number;
  open: boolean;
  score: number;
  cash: number;
}

export function drawTitle(
  ctx: CanvasRenderingContext2D,
  t: number,
  career?: TitleCareer,
  resume?: TitleResume,
): void {
  ctx.fillStyle = 'rgba(28,22,17,0.42)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  paperRect(ctx, VIEW_W / 2 - 372, 118, 744, 236, PAL.cream, 801, 2.4, { shadow: 0.34 });
  jitteredWord(ctx, 'PAPER', VIEW_W / 2, 232, 118, PAL.paper);
  jitteredWord(ctx, 'RIOT', VIEW_W / 2, 336, 118, PAL.red);

  paperRect(ctx, VIEW_W / 2 - 300, 396, 600, 132, PAL.cream, 802, 2, { shadow: 0.3 });
  const lines = [
    'WASD move   -   DRAG / ARROWS turn',
    'CLICK hold to fire   -   R reload   -   ESC pause',
  ];
  for (let i = 0; i < lines.length; i++) {
    paperText(ctx, lines[i], VIEW_W / 2, 438 + i * 34, 20, PAL.black, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }
  paperText(ctx, 'the world is flat. deal with it.', VIEW_W / 2, 506, 17, PAL.kraftDark, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  // What the last sessions added up to. A blank title card after a good night is
  // a bug.
  if (career && career.bodies > 0) {
    paperText(
      ctx,
      `BEST WAVE ${career.bestWave}   ·   BODIES ${career.bodies}   ·   GUNS ${career.guns}/8`,
      VIEW_W / 2,
      556,
      15,
      PAL.ink,
      { align: 'center', shadow: 0.2, stroke: null },
    );
  }

  if (resume) {
    // A run the tab was closed in: the plate takes the space the prompt used, so
    // the card offers one thing to press instead of two that fight.
    paperRect(ctx, TITLE_RESUME.x, TITLE_RESUME.y, TITLE_RESUME.w, TITLE_RESUME.h, PAL.mustard, 803, 1.4, {
      shadow: 0.32,
      edge: 1.4,
    });
    const label = resume.open ? 'CONTINUE  ·  ON THE STREET' : `CONTINUE  ·  WAVE ${resume.wave}`;
    paperText(ctx, label, VIEW_W / 2, TITLE_RESUME.y + 35, 24, PAL.black, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, 'CLICK THE PLATE OR PRESS C   ·   ENTER STARTS A NEW RUN', VIEW_W / 2, 654, 14, PAL.paper, {
      align: 'center',
      shadow: 0.3,
      stroke: PAL.ink,
    });
    return;
  }

  const pulse = 0.55 + Math.sin(t * 3.4) * 0.45;
  ctx.globalAlpha = pulse;
  paperText(ctx, 'CLICK OR PRESS ENTER', VIEW_W / 2, 592, 38, PAL.mustard, {
    align: 'center',
    shadow: 0.4,
    stroke: PAL.black,
  });
  ctx.globalAlpha = 1;
}

export function drawPaused(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = 'rgba(28,22,17,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  paperRect(ctx, VIEW_W / 2 - 220, 262, 440, 150, PAL.cream, 951, 2, { shadow: 0.32 });
  paperText(ctx, 'PAUSED', VIEW_W / 2, 344, 58, PAL.paper, {
    align: 'center',
    shadow: 0.4,
    stroke: PAL.black,
  });
  paperText(ctx, 'ESC to resume', VIEW_W / 2, 388, 18, PAL.black, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

// ---------------------------------------------------------------------------
// Sweatport props
// ---------------------------------------------------------------------------

/** `bend` shears the palm from the roots; the crown swings furthest. */
export function drawPalm(ctx: CanvasRenderingContext2D, seed: number, bend = 0): void {
  ctx.save();
  ctx.transform(1, 0, -bend, 1, 0, 0);
  paperEllipse(ctx, 0, -1, 20, 6, 'rgba(45,38,30,0.2)', 1, 0.5, 12, { shadow: 0, stroke: null });
  ctx.save();
  ctx.rotate(-0.07);
  paperRect(ctx, -8, -126, 16, 128, PAL.brown, seed, 1.3, { shadow: 0.2 });
  paperRect(ctx, -4, -124, 5, 120, shade(PAL.brown, -0.2), seed + 1, 0.8, { shadow: 0, edge: 1 });
  ctx.restore();

  const top = -128;
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * (1.06 + i * 0.176);
    const len = 56 + hash(seed + i) * 26;
    const tipX = Math.cos(a) * len;
    const tipY = top + Math.sin(a) * len * 0.55;
    paper(
      ctx,
      [
        [-4, top],
        [tipX, tipY],
        [4, top],
      ],
      i % 2 ? PAL.leaf : PAL.leafDark,
      { shadow: 0.14, edge: 1.4 },
    );
  }
  paperEllipse(ctx, -6, top + 6, 6, 5, PAL.brownDark, seed + 9, 0.5, 10, { shadow: 0.1 });
  paperEllipse(ctx, 7, top + 9, 6, 5, PAL.brownDark, seed + 10, 0.5, 10, { shadow: 0.1 });
  ctx.restore();
}

/** The roadside sign that tells you where you are. */
export function drawSign(ctx: CanvasRenderingContext2D, seed: number): void {
  paperEllipse(ctx, 0, -1, 34, 8, 'rgba(45,38,30,0.22)', 1, 0.6, 12, { shadow: 0, stroke: null });
  paperRect(ctx, -7, -170, 14, 170, PAL.brownDark, seed, 1, { shadow: 0.22 });
  paperRect(ctx, -8, -160, 16, 10, shade(PAL.brownDark, -0.2), seed + 1, 0.6, { shadow: 0 });
  const board: [number, number][] = [
    [-98, -232],
    [98, -232],
    [104, -152],
    [-104, -152],
  ];
  paper(ctx, wobble(board, 1.6, seed + 2), PAL.cream, { shadow: 0.28 });
  paperRect(ctx, -96, -224, 192, 15, PAL.orange, seed + 3, 1, { shadow: 0 });
  paperText(ctx, 'SWEATPORT', 0, -184, 27, PAL.black, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, 'FLORIDA-ISH', 0, -164, 13, PAL.kraftDark, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

// ---------------------------------------------------------------------------
// Map and HUD extras
// ---------------------------------------------------------------------------

export interface Blip {
  x: number;
  z: number;
  cop: boolean;
  /** The job marker, so the thing you are being paid for stands out. */
  gold?: boolean;
}

/** The whole of Sweatport in a corner of the screen. */
export function drawMinimap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  player: { x: number; z: number; yaw: number },
  blips: Blip[],
): void {
  const pad = 9;
  const inner = size - pad * 2;
  const s = inner / (WORLD * 2);
  const px = (wx: number) => x + pad + (wx + WORLD) * s;
  const pz = (wz: number) => y + pad + (wz + WORLD) * s;

  paperRect(ctx, x, y, size, size, PAL.cream, 901, 1.1, { shadow: 0.22, edge: 1.4, stroke: 'rgba(43,39,36,0.5)' });

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + pad, y + pad, inner, inner);
  ctx.clip();

  // Open sea, then the state's paper cut-out over it, then counties and roads.
  ctx.fillStyle = PAL.sea;
  ctx.fillRect(x + pad, y + pad, inner, inner);
  const landPath = () => {
    ctx.beginPath();
    for (const poly of LAND) {
      for (let i = 0; i < poly.length; i++) {
        if (i) ctx.lineTo(px(poly[i][0]), pz(poly[i][1]));
        else ctx.moveTo(px(poly[i][0]), pz(poly[i][1]));
      }
      ctx.closePath();
    }
  };
  landPath();
  ctx.fillStyle = '#7fa05e';
  ctx.fill();
  ctx.save();
  landPath();
  ctx.clip();
  for (const d of DISTRICTS) {
    ctx.fillStyle = d.ground;
    ctx.fillRect(px(d.x0), pz(d.z0), (d.x1 - d.x0) * s, (d.z1 - d.z0) * s);
  }
  ctx.fillStyle = '#efe9dc';
  for (const r of ROADS) {
    ctx.fillRect(px(r - 70), pz(-ROAD_SPAN), 140 * s, ROAD_SPAN * 2 * s);
    ctx.fillRect(px(-ROAD_SPAN), pz(r - 70), ROAD_SPAN * 2 * s, 140 * s);
  }
  for (const w of WATERS) {
    ctx.beginPath();
    w.poly.forEach((p, i) => {
      if (i) ctx.lineTo(px(p[0]), pz(p[1]));
      else ctx.moveTo(px(p[0]), pz(p[1]));
    });
    ctx.closePath();
    ctx.fillStyle = '#6fa9b8';
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(43,39,36,0.5)';
  ctx.lineWidth = 1;
  landPath();
  ctx.stroke();

  for (const b of blips) {
    if (b.gold) {
      ctx.fillStyle = PAL.mustard;
      ctx.strokeStyle = PAL.black;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px(b.x), pz(b.z), 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = b.cop ? '#b8332c' : 'rgba(58,48,38,0.55)';
    ctx.beginPath();
    ctx.arc(px(b.x), pz(b.z), b.cop ? 3.2 : 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(px(player.x), pz(player.z));
  ctx.rotate(-player.yaw);
  ctx.fillStyle = PAL.paper;
  ctx.strokeStyle = PAL.black;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 9);
  ctx.lineTo(6, -6);
  ctx.lineTo(0, -2);
  ctx.lineTo(-6, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  ctx.strokeStyle = 'rgba(43,39,36,0.4)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + pad, y + pad, inner, inner);

  // Compass mark, the way a satnav map carries one.
  paperText(ctx, 'N', x + size - 15, y + 20, 10, 'rgba(43,39,36,0.7)', {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

/** Wanted level. */
export function drawStars(ctx: CanvasRenderingContext2D, x: number, y: number, heat: number): void {
  for (let i = 0; i < 5; i++) {
    paper(ctx, starPts(x + i * 32, y, 13, 5, 110 + i, 0.44), i < heat ? PAL.mustard : PAL.kraftDark, {
      shadow: 0.22,
      edge: 1.4,
    });
  }
}

// ---------------------------------------------------------------------------
// Character customisation
// ---------------------------------------------------------------------------

export interface CustomizeState {
  look: Look;
  sel: number[];
  row: number;
  /** Which loop the run starts in: the open street, or the wave arena. */
  run: 'open' | 'wave';
}

const CUSTOM_ROWS = ['SKIN TONE', 'HAIR', 'SHIRT', 'PANTS', 'MODE'];

function customSwatches(row: number): string[] {
  if (row === 0) return SKIN_TONES;
  if (row === 1) return HAIR_OPTIONS.map((h) => h.color);
  if (row === 2) return SHIRT_COLORS;
  return PANT_COLORS;
}

export function drawCustomize(ctx: CanvasRenderingContext2D, st: CustomizeState, t: number): void {
  ctx.fillStyle = 'rgba(28,22,17,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  paperRect(ctx, VIEW_W / 2 - 290, 34, 580, 92, PAL.cream, 801, 2, { shadow: 0.34 });
  jitteredWord(ctx, 'PAPER RIOT', VIEW_W / 2, 104, 58, PAL.paper);
  paperText(ctx, 'SWEATPORT, FLORIDA-ISH', VIEW_W / 2, 158, 18, PAL.kraft, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  // the paper doll
  paperRect(ctx, 150, 186, 330, 440, PAL.cream, 802, 2, { shadow: 0.3 });
  ctx.save();
  ctx.beginPath();
  ctx.rect(152, 188, 326, 436);
  ctx.clip();
  // changing-room stripes behind the doll
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#e6dcc6' : '#efe8d6';
    ctx.fillRect(152 + i * 55, 188, 55, 436);
  }
  // Scaled to fit the card: the taller heads need a little more headroom.
  ctx.translate(315, 604);
  ctx.scale(2.9, 2.9);
  drawEnemy(
    ctx,
    { look: st.look, walk: 0, headAng: Math.sin(t * 2) * 0.05, legs: 0, state: 'chase', hpFrac: 1, size: 1 },
    null,
  );
  ctx.restore();

  // option rows
  const x = 560;
  const y0 = 198;
  for (let r = 0; r < 5; r++) {
    const y = y0 + r * 92;
    const active = r === st.row;
    // A character drawn from an art sheet has her colours baked into the art,
    // so those rows are not pretend-options: they say so and cannot be picked.
    const locked = r < 4 && st.look.hairStyle === FIXED_LOOK_STYLE && r !== 1;
    ctx.globalAlpha = locked ? 0.45 : 1;
    if (active) {
      paperRect(ctx, x - 18, y - 30, 560, 84, PAL.mustard, 810 + r, 1.5, { shadow: 0.32 });
    } else {
      paperRect(ctx, x - 18, y - 30, 560, 84, PAL.cream, 820 + r, 1.2, { shadow: 0.2 });
    }
    paperText(ctx, CUSTOM_ROWS[r], x, y, 20, PAL.black, { shadow: 0, stroke: null });
    if (r === 4) {
      // The run itself is a pick: the open street, or the wave arena.
      const modes: { label: string; id: 'open' | 'wave' }[] = [
        { label: 'OPEN WORLD', id: 'open' },
        { label: 'WAVE RIOT', id: 'wave' },
      ];
      for (let i = 0; i < modes.length; i++) {
        const on = st.run === modes[i].id;
        paperRect(ctx, x + i * 232, y + 8, 206, 38, on ? PAL.mustard : PAL.kraft, 850 + r * 4 + i, 0.9, {
          shadow: on ? 0.26 : 0.12,
          edge: on ? 2.8 : 1.4,
          stroke: on ? PAL.black : 'rgba(43,39,36,0.35)',
        });
        paperText(ctx, modes[i].label, x + i * 232 + 103, y + 33, 15, PAL.black, {
          align: 'center',
          shadow: 0,
          stroke: null,
        });
      }
      if (active) {
        paperText(ctx, '<', x + 486, y + 33, 22, PAL.black, { align: 'center', shadow: 0, stroke: null });
        paperText(ctx, '>', x + 526, y + 33, 22, PAL.black, { align: 'center', shadow: 0, stroke: null });
      }
    } else if (locked) {
      paperText(ctx, 'FIXED BY HER DESIGN', x + 6, y + 40, 16, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
    } else {
      const list = customSwatches(r);
      const chosen = st.sel[r] % list.length;
      for (let i = 0; i < list.length; i++) {
        paperRect(ctx, x + i * 64, y + 10, 50, 32, list[i], 830 + r * 10 + i, 1, {
          shadow: 0.2,
          edge: i === chosen ? 3.5 : 1.6,
          stroke: i === chosen ? PAL.black : undefined,
        });
      }
      if (active) {
        paperText(ctx, '<', x + 418, y + 38, 24, PAL.black, { align: 'center', shadow: 0, stroke: null });
        paperText(ctx, '>', x + 470, y + 38, 24, PAL.black, { align: 'center', shadow: 0, stroke: null });
      }
    }
    ctx.globalAlpha = 1;
  }

  ctx.globalAlpha = 0.6 + Math.sin(t * 3.2) * 0.4;
  paperText(ctx, 'ENTER TO HIT THE STREETS', VIEW_W / 2, 690, 34, PAL.mustard, {
    align: 'center',
    shadow: 0.4,
    stroke: PAL.black,
  });
  ctx.globalAlpha = 1;
  paperText(ctx, 'UP/DOWN choose   LEFT/RIGHT change', VIEW_W / 2, 662, 16, PAL.kraft, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

// ---------------------------------------------------------------------------
// Weapon wheel
// ---------------------------------------------------------------------------

export interface WheelState {
  /** The eight spokes, empty ones included. */
  slots: (string | null)[];
  /** Which spoke the pointer is over. */
  sel: number;
  /** The spoke holding the gun you actually have out. */
  equipped: number;
  /** 0 shut, 1 fully open: the ring swells in and the set blurs behind it. */
  open: number;
  /** Seconds, for the reel's dust and scratches. */
  time: number;
}

/** Centred paper type, which is every label on the wheel. */
function wheelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  paperText(ctx, text, x, y, size, color, { align: 'center', shadow: 0, stroke: null });
}

/** A paper silhouette of the gun on its spoke. */
function wheelGun(ctx: CanvasRenderingContext2D, d: ItemDef, seed: number): void {
  const dark = shade(d.color, -0.3);
  const block = (x: number, y: number, w: number, h: number, s: number) =>
    paperRect(ctx, x, y, w, h, d.color, seed + s, 0.7, { shadow: 0.16, edge: 1.1 });
  if (d.id === 'pistol') {
    block(-20, -8, 40, 12, 1);
    ctx.save();
    ctx.translate(6, 3);
    ctx.rotate(0.2);
    block(0, 0, 13, 22, 2);
    ctx.restore();
    paperRect(ctx, -20, -8, 10, 4, dark, seed + 3, 0.4, { shadow: 0, stroke: null });
  } else if (d.id === 'smg') {
    block(-24, -9, 46, 13, 1);
    block(-4, 2, 10, 20, 2);
    block(20, -6, 8, 4, 3);
    paperRect(ctx, 14, -2, 7, 11, dark, seed + 4, 0.5, { shadow: 0, edge: 1 });
  } else if (d.id === 'rifle') {
    block(-36, -8, 68, 11, 1);
    block(-2, 1, 9, 18, 2);
    block(30, -6, 14, 8, 3);
    paperRect(ctx, 14, -5, 12, 5, dark, seed + 4, 0.5, { shadow: 0, edge: 1 });
    paperRect(ctx, -36, -8, 8, 3, dark, seed + 5, 0.4, { shadow: 0, stroke: null });
  } else {
    block(-38, -8, 70, 10, 1);
    block(-14, 1, 20, 7, 2);
    block(28, -6, 14, 9, 3);
    paperRect(ctx, -38, -8, 8, 3, dark, seed + 4, 0.4, { shadow: 0, stroke: null });
  }
}

/**
 * The weapon wheel: eight paper spokes, the set gone soft behind them, and a
 * film of dust and scratches over the whole frame, so the world reads as a
 * paused reel while you choose.
 */
export function drawWeaponWheel(ctx: CanvasRenderingContext2D, s: WheelState): void {
  const open = s.open;
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2 + 6;
  // One spoke per slot, with slot 0 centred on straight up.
  const step = (Math.PI * 2) / s.slots.length;
  const gap = 0.014;
  const R1 = 104;
  const R2 = 268;

  // ---- the film: a cold wash, dust, and two scratches running down it ----
  ctx.save();
  ctx.globalAlpha = open;
  ctx.fillStyle = 'rgba(14,20,26,0.46)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let i = 0; i < 28; i++) {
    const x = hash(i * 7.7 + 3) * VIEW_W;
    const y = hash(i * 3.1 + 11) * VIEW_H;
    ctx.globalAlpha = open * (0.16 + hash(i * 2.3 + s.time * 0.7) * 0.3);
    ctx.fillStyle = i % 3 ? '#f7f2e6' : '#2b2724';
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + hash(i * 5.9) * 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = open * 0.35;
  ctx.strokeStyle = '#f4eee0';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 2; i++) {
    const x = 140 + i * 850 + Math.sin(s.time * 9 + i) * 7;
    ctx.beginPath();
    ctx.moveTo(x, -10);
    ctx.lineTo(x + 16, VIEW_H + 10);
    ctx.stroke();
  }
  ctx.restore();

  // ---- the spokes: one transform and one fade for the whole ring ----
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.86 + 0.14 * open, 0.86 + 0.14 * open);
  for (let i = 0; i < s.slots.length; i++) {
    const a = -Math.PI / 2 + (i - 0.5) * step;
    const mid = a + step / 2;
    const on = i === s.sel;
    const def = s.slots[i] ? ITEMS[s.slots[i] as string] : null;
    // Empty spokes are ghosted; the rest ride the open fade.
    ctx.globalAlpha = open * (def ? 1 : 0.5);

    ctx.beginPath();
    ctx.arc(0, 0, R2 + (on ? 14 : 0), a + gap, a + step - gap);
    ctx.arc(0, 0, R1, a + step - gap, a + gap, true);
    ctx.closePath();
    ctx.fillStyle = on ? 'rgba(250,246,236,0.97)' : 'rgba(232,222,200,0.88)';
    ctx.fill();
    ctx.strokeStyle = on ? PAL.red : 'rgba(43,39,36,0.45)';
    ctx.lineWidth = on ? 3.2 : 1.6;
    ctx.stroke();

    // The gun already in your hands wears a mustard tab on its inner edge, so
    // the spoke you are holding reads at a glance, hovered or not.
    if (i === s.equipped && def) {
      ctx.beginPath();
      ctx.arc(0, 0, R1 + 17, a + 0.06, a + step - 0.06);
      ctx.arc(0, 0, R1 + 5, a + step - 0.06, a + 0.06, true);
      ctx.closePath();
      ctx.fillStyle = PAL.mustard;
      ctx.fill();
      ctx.strokeStyle = '#8a6415';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // The gun and its name, upright, on the spoke's mid line.
    ctx.save();
    ctx.translate(Math.cos(mid) * 192, Math.sin(mid) * 192);
    if (def) {
      ctx.save();
      ctx.scale(0.9, 0.9);
      wheelGun(ctx, def, i * 31 + 7);
      ctx.restore();
      wheelText(ctx, def.name, 0, 32, 11, PAL.black);
      if (i === s.equipped) wheelText(ctx, 'IN HAND', 0, 46, 9, '#8a6415');
    } else {
      wheelText(ctx, 'EMPTY', 0, 4, 11, PAL.kraftDark);
    }
    ctx.restore();
  }
  ctx.restore();

  // ---- the middle: what is under the pointer, and the way out ----
  const hovered = s.slots[s.sel] ? ITEMS[s.slots[s.sel] as string] : null;
  ctx.save();
  ctx.globalAlpha = open;
  paperEllipse(ctx, cx, cy, 100, 100, '#221c17', 1901, 1.4, 30, {
    shadow: 0.5,
    stroke: PAL.kraftDark,
    edge: 3,
  });
  wheelText(ctx, hovered ? hovered.name : 'EMPTY', cx, cy - 18, 15, PAL.paper);
  if (hovered) {
    wheelText(ctx, `MAG  ${hovered.mag ?? 0}`, cx, cy + 10, 20, PAL.mustard);
    wheelText(ctx, `DMG  ${hovered.dmg ?? 0}`, cx, cy + 32, 11, PAL.kraftDark);
  }
  ctx.restore();

  // The way out, under the ring where nothing else is drawn.
  ctx.save();
  ctx.globalAlpha = open * 0.9;
  wheelText(ctx, 'RELEASE  TAB  EQUIP        ESC  PUT  AWAY', cx, VIEW_H - 44, 12, PAL.paper);
  ctx.restore();
}

function wrapText(text: string, width: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > width) {
      lines.push(line.trim());
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** A card lying on the ground that you can pick up. */
export function drawLootCard(ctx: CanvasRenderingContext2D, d: ItemDef, seed: number): void {
  const w = d.w * 13;
  const h = d.h * 13;
  paperEllipse(ctx, 0, -1, w * 0.66, 4, 'rgba(45,38,30,0.22)', 1, 0.5, 10, { shadow: 0, stroke: null });
  ctx.save();
  ctx.rotate(-0.13 + hash(seed) * 0.2);
  paperRect(ctx, -w / 2, -h - 3, w, h, d.color, seed, 1, { shadow: 0.26, edge: 1.2 });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

function windows(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  topGap: number,
  lights = 0,
): void {
  // Upper storeys only: the shopfront owns everything below the awning.
  const areaTop = -h + topGap;
  const areaH = -150 - areaTop;
  if (areaH < 40) return;
  const room = w - 40;
  const cols = Math.max(2, Math.round(room / 80));
  const rows = Math.max(1, Math.round(areaH / 86));
  const cellW = room / cols;
  const cellH = areaH / rows;
  const ww = Math.max(34, Math.min(74, cellW - 24));
  const wh = Math.max(40, Math.min(64, cellH - 22));
  const glass = mixHex('#cfe3ea', '#7d93a7', lights);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + 20 + c * cellW + (cellW - ww) / 2;
      const y = areaTop + r * cellH + (cellH - wh) / 2;
      const on = lights > 0.08 && hash(seed * 1.3 + r * 5.7 + c * 11.3) < 0.24 + lights * 0.46;
      paperRect(ctx, x, y, ww, wh, on ? '#ffe3a0' : glass, seed + r * 7 + c, 0.5, { shadow: 0, edge: 1.2 });
      paperRect(ctx, x - 2, y + wh, ww + 4, 5, '#6d6860', seed + 61 + r * 7 + c, 0.4, {
        shadow: 0.1,
        edge: 1,
      });
    }
  }
}

/** A pane of shop glass, person-high, with a sill and a bit of reflection. */
export function shopGlass(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  gw: number,
  gh: number,
  seed: number,
  lights = 0,
): void {
  // After dark the shops put their lights on: the panes go warm and throw a
  // little glow onto the wall and awning around them.
  if (lights > 0.08) {
    paperRect(ctx, x - 12, y - 12, gw + 24, gh + 22, `rgba(255,214,140,${0.16 * lights})`, seed + 89, 1.2, {
      shadow: 0,
      stroke: null,
    });
  }
  paperRect(ctx, x - 3, y - 3, gw + 6, gh + 6, '#6d6860', seed, 0.8, { shadow: 0.16, edge: 1 });
  paperRect(ctx, x, y, gw, gh, mixHex('#cfe3ea', '#ffd68c', lights), seed + 1, 0.7, {
    shadow: 0,
    edge: 1.2,
  });
  paperRect(ctx, x + gw * 0.52 - 2, y + 2, 4, gh - 4, '#a8c3cd', seed + 2, 0.3, {
    shadow: 0,
    edge: 1,
    stroke: null,
  });
  paper(
    ctx,
    [
      [x + 5, y + gh - 5],
      [x + gw * 0.26, y + 4],
      [x + gw * 0.42, y + 4],
      [x + gw * 0.21, y + gh - 5],
    ],
    'rgba(250,246,236,0.45)',
    { shadow: 0, stroke: null },
  );
  paperRect(ctx, x - 4, y + gh + 3, gw + 8, 6, '#b8ae99', seed + 3, 0.5, { shadow: 0.1, edge: 1 });
}

/** A shop door. `y` is the top of the frame; it always lands on the floor. */
function shopDoor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dw: number,
  dh: number,
  seed: number,
  fill: string,
): void {
  paperRect(ctx, x - 5, y - 6, dw + 10, dh + 6, '#6d6860', seed, 0.7, { shadow: 0.2, edge: 1.3 });
  paperRect(ctx, x, y, dw, dh - 4, fill, seed + 1, 0.6, { shadow: 0, edge: 1.1 });
  paperRect(ctx, x + dw * 0.16, y + 6, dw * 0.68, (dh - 4) * 0.42, '#cfe3ea', seed + 2, 0.4, {
    shadow: 0,
    edge: 1,
  });
  paperEllipse(ctx, x + dw * 0.84, y + dh * 0.56, 3.2, 3.2, PAL.mustard, seed + 3, 0.3, 10, {
    shadow: 0,
    edge: 1,
  });
}

/** Striped shop awning: the thing that makes a storefront read from any angle. */
function awning(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  aw: number,
  seed: number,
): void {
  const h = 28;
  paper(
    ctx,
    [
      [x, y],
      [x + aw, y],
      [x + aw - 7, y + h],
      [x + 7, y + h],
    ],
    PAL.mustard,
    { shadow: 0.24, edge: 1.4 },
  );
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 2);
  ctx.lineTo(x + aw - 4, y + 2);
  ctx.lineTo(x + aw - 10, y + h - 3);
  ctx.lineTo(x + 10, y + h - 3);
  ctx.closePath();
  ctx.clip();
  const sw = (aw - 22) / 5;
  for (let i = 0; i < 5; i += 2) {
    paperRect(ctx, x + 11 + i * sw, y, sw, h, PAL.cream, seed + i, 0.6, {
      shadow: 0,
      edge: 1,
      stroke: null,
    });
  }
  ctx.restore();
  paper(
    ctx,
    [
      [x + 2, y + h],
      [x + aw - 2, y + h],
      [x + aw - 7, y + h + 10],
      [x + 7, y + h + 10],
    ],
    shade(PAL.mustard, -0.14),
    { shadow: 0.16, edge: 1.2 },
  );
}

function houseWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ww: number,
  wh: number,
  seed: number,
  lights = 0,
): void {
  const on = lights > 0.1 && hash(seed * 2.3) > 0.42;
  paperRect(ctx, x - 4, y - 4, ww + 8, wh + 8, '#8c7a6b', seed, 0.6, { shadow: 0.16, edge: 1.2 });
  paperRect(ctx, x, y, ww, wh, on ? '#ffdc96' : mixHex('#cfe3ea', '#7d93a7', lights), seed + 1, 0.5, {
    shadow: 0,
    edge: 1,
  });
  paperRect(ctx, x + ww * 0.48, y, 3, wh, '#8c7a6b', seed + 2, 0.3, {
    shadow: 0,
    edge: 1,
    stroke: null,
  });
  paperRect(ctx, x - 7, y + wh + 4, ww + 14, 6, '#b8ae99', seed + 3, 0.5, { shadow: 0.12, edge: 1 });
}

function houseDoor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dw: number,
  dh: number,
  seed: number,
  fill: string,
): void {
  paperRect(ctx, x - 4, y - 5, dw + 8, dh + 5, '#8c7a6b', seed, 0.6, { shadow: 0.18, edge: 1.2 });
  paperRect(ctx, x, y, dw, dh - 3, fill, seed + 1, 0.5, { shadow: 0, edge: 1 });
  paperRect(ctx, x + dw * 0.18, y + 8, dw * 0.64, dh * 0.3, '#cfe3ea', seed + 2, 0.4, {
    shadow: 0,
    edge: 1,
  });
  paperEllipse(ctx, x + dw * 0.84, y + dh * 0.58, 3, 3, PAL.mustard, seed + 3, 0.3, 10, {
    shadow: 0,
    edge: 1,
  });
}

/** A downtown block: flat facade, roof cap, windows and a shopfront on every side. */
export function drawBuilding(
  ctx: CanvasRenderingContext2D,
  seed: number,
  w: number,
  h: number,
  color: string,
  side = 0,
  lights = 0,
): void {
  // After dark the slab itself goes cold and blue; the lit windows are left warm,
  // so the facades read as buildings with the lights on rather than flat paint.
  color = mixHex(color, '#2a3352', lights * 0.45);
  const trim = shade(color, -0.3);
  paperEllipse(ctx, 0, -1, w * 0.5, 9, 'rgba(45,38,30,0.22)', 1, 0.6, 14, { shadow: 0, stroke: null });
  paperRect(ctx, -w / 2, -h, w, h, color, seed, 1.6, { shadow: 0.26 });
  // folded paper edges, so the block still reads as a slab side-on
  paperRect(ctx, -w / 2, -h, 9, h, shade(color, -0.13), seed + 13, 0.7, {
    shadow: 0,
    edge: 1,
    stroke: null,
  });
  paperRect(ctx, w / 2 - 9, -h, 9, h, shade(color, -0.13), seed + 14, 0.7, {
    shadow: 0,
    edge: 1,
    stroke: null,
  });
  paperRect(ctx, -w / 2 - 7, -h - 16, w + 14, 20, trim, seed + 1, 1.2, { shadow: 0.2 });
  paperRect(ctx, -w / 2 - 4, -h - 24, w + 8, 9, shade(color, -0.42), seed + 2, 0.8, {
    shadow: 0,
    edge: 1,
  });
  // the ground storey is a shade darker than the upper wall
  paperRect(ctx, -w / 2, -116, w, 116, shade(color, -0.1), seed + 3, 1.3, {
    shadow: 0,
    edge: 1.2,
  });
  windows(ctx, w, h, seed + 2 + side * 7, 20, lights);

  if (side === 0) {
    const fg = Math.max(32, w / 2 - 54);
    shopGlass(ctx, -w / 2 + 12, -100, fg, 84, seed + 40, lights);
    shopGlass(ctx, w / 2 - 12 - fg, -100, fg, 84, seed + 44, lights);
    paperRect(ctx, -46, -9, 92, 11, '#b8ae99', seed + 50, 0.6, { shadow: 0.12, edge: 1 });
    shopDoor(ctx, -29, -112, 58, 112, seed + 48, shade(color, -0.44));
    awning(ctx, -w / 2 + 12, -140, w - 24, seed + 52);
  } else if (side === 2) {
    // round the back: service door, loading canopy, dumpster and glazing
    shopGlass(ctx, -w / 2 + 12, -100, 58, 84, seed + 45, lights * 0.6);
    shopDoor(ctx, w * 0.06, -104, 48, 104, seed + 41, '#6f7a6a');
    paper(
      ctx,
      [
        [w * 0.06 - 16, -126],
        [w * 0.06 + 64, -126],
        [w * 0.06 + 58, -112],
        [w * 0.06 - 10, -112],
      ],
      '#5f665b',
      { shadow: 0.2, edge: 1.2 },
    );
    paperRect(ctx, -w * 0.36, -48, 36, 48, '#7d8478', seed + 43, 0.8, { shadow: 0.18, edge: 1.2 });
    paperRect(ctx, -w * 0.36 - 3, -52, 42, 6, '#5f665b', seed + 44, 0.4, { shadow: 0.1, edge: 1 });
  } else {
    // a flank: the awning wraps round, with glass and a service door
    const s = side === 1 ? seed + 60 : seed + 70;
    shopGlass(ctx, -w / 2 + 24, -100, w * 0.3, 84, s + 1, lights);
    shopDoor(ctx, w * 0.1, -110, 48, 110, s + 4, shade(color, -0.42));
    paperRect(ctx, w / 2 - 8, -h + 18, 7, h - 18, trim, s + 8, 0.5, {
      shadow: 0.08,
      stroke: null,
    });
    awning(ctx, -w / 2 + 18, -138, w - 56, s);
  }
}

/** A small house with a pitched roof and a door a person fits through. */
export function drawHouse(
  ctx: CanvasRenderingContext2D,
  seed: number,
  w: number,
  h: number,
  color: string,
  side = 0,
  lights = 0,
): void {
  color = mixHex(color, '#2a3352', lights * 0.45);
  const roofC = mixHex(seed % 2 ? PAL.roof : PAL.roof2, '#2a2233', lights * 0.45);
  const flank = side === 1 || side === 3;
  const peak = flank ? h * 0.3 : h * 0.44;

  paperEllipse(ctx, 0, -1, w * 0.54, 7, 'rgba(45,38,30,0.2)', 1, 0.5, 12, { shadow: 0, stroke: null });
  paperRect(ctx, -w / 2, -h, w, h, color, seed, 1.4, { shadow: 0.24 });
  paperRect(ctx, -w / 2, -h, 7, h, shade(color, -0.12), seed + 21, 0.6, {
    shadow: 0,
    edge: 1,
    stroke: null,
  });
  paperRect(ctx, w / 2 - 7, -h, 7, h, shade(color, -0.12), seed + 22, 0.6, {
    shadow: 0,
    edge: 1,
    stroke: null,
  });

  // the chimney sits behind the roof, so it is still there from every angle
  paperRect(ctx, w * 0.2 - 10, -h - peak - 18, 20, peak + 26, '#a9907e', seed + 5, 0.8, {
    shadow: 0.18,
    edge: 1.2,
  });
  paperRect(ctx, w * 0.2 - 13, -h - peak - 23, 26, 7, '#8c7a6b', seed + 6, 0.5, {
    shadow: 0.1,
    edge: 1,
  });

  if (flank) {
    // from the gable end you see the long slope of the roof
    paper(
      ctx,
      wobble(
        [
          [-w / 2 - 10, -h + 2],
          [w / 2 + 10, -h + 2],
          [w / 2 + 3, -h - peak],
          [-w / 2 - 3, -h - peak],
        ],
        1.5,
        seed + 3,
      ),
      roofC,
      { shadow: 0.22 },
    );
    paperRect(ctx, -w / 2 - 5, -h - peak - 9, w + 10, 12, shade(roofC, -0.16), seed + 4, 0.8, {
      shadow: 0.14,
      edge: 1,
    });
    for (let i = 1; i < 3; i++) {
      const inset = ((w / 2 + 3) * i) / 3;
      paperRect(
        ctx,
        -w / 2 - 3 + inset,
        -h - (peak * i) / 3,
        w + 6 - inset * 2,
        4,
        shade(roofC, -0.12),
        seed + 10 + i,
        0.4,
        { shadow: 0, edge: 1, stroke: null },
      );
    }
  } else {
    // gable end: a triangle with the near slope shaded darker
    paper(
      ctx,
      wobble([[-w / 2 - 9, -h + 2], [0, -h - peak], [w / 2 + 9, -h + 2]], 1.4, seed + 3),
      roofC,
      { shadow: 0.22 },
    );
    paper(ctx, [[-w / 2 - 9, -h + 2], [0, -h - peak], [0, -h + 2]], shade(roofC, -0.1), {
      shadow: 0,
      edge: 1.2,
    });
    paperRect(ctx, -w / 2 - 11, -h - 2, w + 22, 8, shade(roofC, -0.2), seed + 4, 0.7, {
      shadow: 0.12,
      edge: 1,
    });
  }

  if (side === 0) {
    houseWindow(ctx, -w * 0.25 - 21, -h + 10, 42, 42, seed + 30, lights);
    houseWindow(ctx, w * 0.25 - 21, -h + 10, 42, 42, seed + 31, lights);
    paperRect(ctx, -34, -8, 68, 10, '#bdb3a0', seed + 34, 0.6, { shadow: 0.1, edge: 1 });
    houseDoor(ctx, -23, -108, 46, 108, seed + 33, PAL.brownDark);
  } else if (side === 2) {
    houseWindow(ctx, -w / 2 + 14, -h * 0.7, 36, 36, seed + 40, lights);
    houseDoor(ctx, w / 2 - 50, -100, 42, 100, seed + 41, shade(color, -0.34));
    paperRect(ctx, -w / 2 + 18, -34, 24, 34, '#7d8478', seed + 42, 0.7, { shadow: 0.16, edge: 1.2 });
    paperRect(ctx, -w / 2 + 15, -39, 30, 6, '#5f665b', seed + 43, 0.4, { shadow: 0.1, edge: 1 });
  } else {
    houseWindow(ctx, -w / 2 + 14, -h * 0.7, 36, 36, seed + 50, lights);
    houseDoor(ctx, w / 2 - 50, -100, 42, 100, seed + 51, shade(color, -0.3));
    paper(
      ctx,
      [
        [w / 2 - 62, -110],
        [w / 2 - 2, -110],
        [w / 2 - 8, -96],
        [w / 2 - 56, -96],
      ],
      shade(roofC, -0.1),
      { shadow: 0.16 },
    );
  }
}

/** A little floating label over a person you can talk to. */
export function drawNameTag(ctx: CanvasRenderingContext2D, name: string, x: number, y: number): void {
  const w = name.length * 9 + 26;
  paperRect(ctx, x - w / 2, y - 26, w, 23, PAL.cream, 1900 + name.length, 0.6, { shadow: 0.3 });
  paperText(ctx, name, x, y - 9, 12, PAL.black, { align: 'center', shadow: 0, stroke: null });
}

/** The conversation panel. */
export function drawDialogue(ctx: CanvasRenderingContext2D, npc: Npc, line: number): void {
  ctx.fillStyle = 'rgba(22,18,14,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const px = 110;
  const py = VIEW_H - 222;
  const pw = VIEW_W - 220;
  const ph = 192;
  paperRect(ctx, px, py, pw, ph, PAL.cream, 2001, 2, { shadow: 0.4 });

  paperRect(ctx, px + 22, py + 24, 144, 144, '#e2d7bd', 2002, 1.2, { shadow: 0.22 });
  ctx.save();
  ctx.translate(px + 94, py + 138);
  ctx.scale(2.2, 2.2);
  drawLoosePart(ctx, 'head', npc.def.look, npc.seed);
  ctx.restore();

  paperText(ctx, npc.def.name, px + 188, py + 50, 30, PAL.black, { shadow: 0, stroke: null });
  paperText(ctx, npc.def.role, px + 190, py + 74, 14, PAL.red, { shadow: 0, stroke: null });

  const text = npc.def.lines[Math.min(line, npc.def.lines.length - 1)];
  const rows = wrapText(text, 58);
  for (let i = 0; i < rows.length && i < 4; i++) {
    paperText(ctx, rows[i], px + 190, py + 108 + i * 24, 19, PAL.black, { shadow: 0, stroke: null });
  }

  const last = line >= npc.def.lines.length - 1;
  paperText(ctx, last ? 'E  CLOSE' : 'E  NEXT', px + pw - 26, py + ph - 18, 15, PAL.kraftDark, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });
}

// ---------------------------------------------------------------------------
// Vehicles and street furniture
// ---------------------------------------------------------------------------

/**
 * Cars are paper cutouts like everything else, so we pick whichever of three
 * flat views matches the angle we are looking at them from.
 */
/**
 * The boat: a paper hull with a mustard rubbing strake, an open cockpit well, a
 * windscreen and an outboard, rocking on the swell. Same paper as the cars, but
 * no wheels and no cabin, because it lives in the water.
 */
function drawBoat(
  ctx: CanvasRenderingContext2D,
  color: string,
  seed: number,
  view: 'side' | 'front' | 'rear',
  damage: number,
  t: number,
): void {
  const len = 134;
  ctx.save();
  ctx.translate(0, Math.sin(t * 1.7 + seed) * 2.4);
  // The hull's own shadow in the water, so it sits in the surface.
  const shadowW = view === 'side' ? len * 0.46 : 30;
  paperEllipse(ctx, 0, 1, shadowW, view === 'side' ? 9 : 5, 'rgba(18,42,56,0.12)', seed, 1, 12, {
    shadow: 0,
    stroke: null,
  });

  if (view === 'side') {
    paper(
      ctx,
      [
        [-len / 2, -21],
        [len * 0.3, -24],
        [len / 2 - 6, -18],
        [len / 2, -1],
        [len / 2 - 12, 2],
        [-len / 2, 2],
      ],
      color,
      { shadow: 0.3 },
    );
    // The rubbing strake, in the mustard the signage uses.
    paper(
      ctx,
      [
        [-len / 2, -21],
        [len * 0.3, -24],
        [len * 0.3, -18],
        [-len / 2, -15],
      ],
      '#d8b64a',
      { shadow: 0.06 },
    );
    // Cockpit well, its benches, and the windscreen over them.
    paperRect(ctx, -len * 0.4, -31, len * 0.62, 12, '#efe4c8', seed + 3, 0.5, {
      shadow: 0.06,
      edge: 1,
    });
    paperRect(ctx, -len * 0.36, -29, len * 0.2, 7, '#c9b08a', seed + 4, 0.6, {
      shadow: 0,
      edge: 0.8,
    });
    paperRect(ctx, len * 0.12, -29, len * 0.09, 7, '#c9b08a', seed + 5, 0.6, {
      shadow: 0,
      edge: 0.8,
    });
    paper(
      ctx,
      [
        [len * 0.22, -24],
        [len * 0.34, -24],
        [len * 0.3, -40],
        [len * 0.19, -40],
      ],
      '#cfe3ea',
      { shadow: 0.18 },
    );
    // Outboard: the cowling, then the leg under it.
    paperRect(ctx, -len / 2 - 9, -30, 13, 20, '#2b2724', seed + 6, 0.5, { shadow: 0.2 });
    paperRect(ctx, -len / 2 - 5, -12, 5, 12, '#57524a', seed + 7, 0.5, { shadow: 0.1 });
    paperRect(ctx, len * 0.44, -26, 4, 5, '#57524a', seed + 8, 0.5, { shadow: 0, edge: 0.8 });
    paperEllipse(ctx, -len * 0.12, -14, 5, 7, '#e4dcc6', seed + 9, 0.8, 10, {
      shadow: 0.08,
      edge: 1,
    });
  } else {
    // Bow and stern read the same: a narrow hull flaring to a keel, the pale
    // mouth of the cockpit, and a little glass over it.
    const w = 58;
    paper(
      ctx,
      [
        [-w / 2, -34],
        [w / 2, -34],
        [w / 2 - 6, -16],
        [w / 2 - 20, -2],
        [-w / 2 + 20, -2],
        [-w / 2 + 6, -16],
      ],
      color,
      { shadow: 0.3 },
    );
    paperRect(ctx, -w / 2, -36, w, 4, '#d8b64a', seed + 3, 0.4, { shadow: 0.06, edge: 1 });
    paperRect(ctx, -w / 2 + 9, -34, w - 18, 9, '#efe4c8', seed + 4, 0.5, {
      shadow: 0,
      edge: 1,
    });
    paperRect(ctx, -w / 2 + 12, -47, w - 24, 11, '#cfe3ea', seed + 5, 0.4, {
      shadow: 0.14,
      edge: 1,
    });
    if (view === 'rear') {
      paperRect(ctx, -7, -21, 14, 12, '#2b2724', seed + 6, 0.4, { shadow: 0.18, edge: 1 });
    }
  }

  if (damage > 0.3) {
    paperEllipse(ctx, -len * 0.1, -20, 16, 9, 'rgba(40,34,28,0.4)', seed + 10, 0.9, 10, {
      shadow: 0,
      stroke: null,
    });
  }
  if (damage >= 1) {
    paperRect(ctx, -len / 2, -42, len, 46, 'rgba(38,32,26,0.4)', seed + 11, 1.4, {
      shadow: 0,
      stroke: null,
    });
  }
  ctx.restore();
}

export function drawVehicle(
  ctx: CanvasRenderingContext2D,
  color: string,
  kind: VehicleKind,
  seed: number,
  view: 'side' | 'front' | 'rear',
  flip: boolean,
  damage = 0,
  t = 0,
): void {
  const DARK = '#2b2724';
  const dent = 'rgba(46,39,32,0.6)';
  ctx.save();
  if (flip) ctx.scale(-1, 1);

  /** A jagged break in the glass. */
  const crack = (x: number, y: number, s: number) => {
    ctx.strokeStyle = 'rgba(248,244,230,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4 * s, y + 5 * s);
    ctx.lineTo(x + 1 * s, y + 10 * s);
    ctx.lineTo(x + 8 * s, y + 15 * s);
    ctx.stroke();
  };

  /** Blackened, crumpled paper where the car has taken hits. */
  const scuffs = (w: number, h: number, top: number) => {
    const n = Math.ceil(damage * 3.2);
    for (let i = 0; i < n; i++) {
      const px = -w / 2 + 8 + hash(seed + i * 13.7) * (w - 16);
      const py = -top - 4 + hash(seed + i * 27.3) * (h - 8);
      paperEllipse(ctx, px, py, 7 + hash(seed + i * 3.1) * 9, 5 + hash(seed + i * 5.9) * 6, dent, seed + i, 1.3, 9, {
        shadow: 0,
        stroke: null,
      });
    }
  };

  /** A blown engine pours smoke as it crawls down the street. */
  const smoke = (top: number) => {
    if (damage < 0.45) return;
    const puffs = damage >= 1 ? 4 : 3;
    for (let i = 0; i < puffs; i++) {
      const ph = (t * 0.55 + i / puffs) % 1;
      const sy = -top - 12 - ph * 30;
      const sx = Math.sin((t + i * 2) * 1.6) * 6;
      const alpha = (damage >= 1 ? 0.58 : 0.36) * (1 - ph);
      paperEllipse(ctx, sx, sy, 7 + ph * 10, 6 + ph * 9, `rgba(54,47,40,${alpha})`, seed + i * 7, 1.5, 9, {
        shadow: 0,
        stroke: null,
      });
    }
  };

  if (kind === 'boat') {
    drawBoat(ctx, color, seed, view, damage, t);
    ctx.restore();
    return;
  }

  if (kind === 'hotrod' || kind === 'racer') {
    drawGarageCar(ctx, color, kind, seed, view, damage, t);
    ctx.restore();
    return;
  }

  if (view === 'side') {
    const len = kind === 'van' ? 112 : kind === 'pickup' ? 104 : 92;
    const bodyH = kind === 'van' ? 44 : 34;
    paperEllipse(ctx, 0, -1, len * 0.52, 7, 'rgba(45,38,30,0.24)', 1, 0.6, 12, { shadow: 0, stroke: null });
    paperEllipse(ctx, -len * 0.28, -8, 11, 11, DARK, seed + 1, 0.7, 12, { shadow: 0.12 });
    paperEllipse(ctx, len * 0.28, -8, 11, 11, DARK, seed + 2, 0.7, 12, { shadow: 0.12 });
    paperRect(ctx, -len / 2, -bodyH - 10, len, bodyH, color, seed, 1.4, { shadow: 0.26 });
    const cabW = kind === 'van' ? len * 0.7 : len * 0.46;
    const cabX = kind === 'pickup' ? len * 0.12 : 0;
    const cabH = kind === 'van' ? 26 : 20;
    paperRect(ctx, cabX - cabW / 2, -bodyH - 10 - cabH, cabW, cabH, color, seed + 3, 1, { shadow: 0.2 });
    paperRect(ctx, cabX - cabW / 2 + 4, -bodyH - 6 - cabH, cabW - 8, cabH - 9, '#cfe3ea', seed + 4, 0.4, {
      shadow: 0,
      edge: 1.1,
    });
    paperRect(ctx, len / 2 - 9, -bodyH - 2, 7, 8, '#f2e3b8', seed + 5, 0.3, { shadow: 0, edge: 1 });
    paperRect(ctx, -len / 2 + 2, -bodyH - 2, 6, 8, '#b8332c', seed + 6, 0.3, { shadow: 0, edge: 1 });

    if (damage > 0.12) scuffs(len, bodyH, bodyH);
    if (damage > 0.28) crack(cabX - cabW * 0.22, -bodyH - 4 - cabH, 1);
    if (damage > 0.55) {
      crack(cabX + cabW * 0.2, -bodyH - 3 - cabH, -0.9);
      paperRect(ctx, len / 2 - 9, -bodyH - 2, 7, 8, '#1f1c19', seed + 12, 0.3, { shadow: 0, stroke: null });
      paper(
        ctx,
        [
          [len * 0.1, -bodyH - 8],
          [len * 0.4, -bodyH - 19],
          [len * 0.43, -bodyH - 13],
          [len * 0.13, -bodyH - 4],
        ],
        color,
        { shadow: 0.16 },
      );
    }
    if (damage >= 1) {
      paperRect(ctx, -len / 2, -bodyH - 10, len, bodyH, 'rgba(38,32,26,0.5)', seed + 20, 1.4, {
        shadow: 0,
        stroke: null,
      });
    }
    smoke(bodyH + cabH + 10);
    ctx.restore();
    return;
  }

  const w = kind === 'van' ? 66 : 60;
  const h = kind === 'van' ? 52 : 44;
  paperEllipse(ctx, 0, -1, w * 0.62, 7, 'rgba(45,38,30,0.24)', 1, 0.6, 12, { shadow: 0, stroke: null });
  paperRect(ctx, -w / 2, -h - 8, w, h, color, seed, 1.4, { shadow: 0.26 });
  paperRect(ctx, -w / 2 + 7, -h - 26, w - 14, 20, color, seed + 3, 1, { shadow: 0.18 });
  paperRect(ctx, -w / 2 + 11, -h - 22, w - 22, 13, '#cfe3ea', seed + 4, 0.4, { shadow: 0, edge: 1.1 });
  const light = view === 'front' ? '#f2e3b8' : '#b8332c';
  paperRect(ctx, -w / 2 + 6, -h + 8, 13, 9, light, seed + 5, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, w / 2 - 19, -h + 8, 13, 9, light, seed + 6, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, -w / 2, -8, w, 8, '#5a564d', seed + 7, 0.4, { shadow: 0, edge: 1 });

  if (damage > 0.12) scuffs(w, h, h);
  if (damage > 0.28) crack(-w * 0.2, -h - 20, 1);
  if (damage > 0.55) {
    crack(w * 0.22, -h - 18, -0.9);
    paperRect(ctx, -w / 2 + 6, -h + 8, 13, 9, '#1f1c19', seed + 12, 0.3, { shadow: 0, stroke: null });
  }
  if (damage >= 1) {
    paperRect(ctx, -w / 2, -h - 8, w, h, 'rgba(38,32,26,0.5)', seed + 20, 1.4, { shadow: 0, stroke: null });
  }
  smoke(h + 26);
  ctx.restore();
}

/** A street lamp, for the sidewalks. */
/**
 * The cars the garages keep: lower, longer and rarer than anything parked on the
 * street. The roadster is a big-tyre hot rod with a stripe; the racer is a wedge
 * with a wing. Both sit on the same floor line as every other car — wheels at
 * y = -8 — so they park on the road the same way.
 */
function drawGarageCar(
  ctx: CanvasRenderingContext2D,
  color: string,
  kind: 'hotrod' | 'racer',
  seed: number,
  view: 'side' | 'front' | 'rear',
  damage: number,
  t: number,
): void {
  const DARK = '#2b2724';
  const rod = kind === 'hotrod';
  const trim = rod ? '#e0ad3c' : PAL.cream;
  const glass = '#cfe3ea';

  /** Blackened paper where the paint has been hit. */
  const scuffs = (w: number, h: number) => {
    const n = Math.ceil(damage * 3.4);
    for (let i = 0; i < n; i++) {
      const px = -w / 2 + 8 + hash(seed + i * 13.7) * (w - 16);
      const py = -10 - hash(seed + i * 27.3) * h;
      paperEllipse(ctx, px, py, 7 + hash(seed + i * 3.1) * 9, 5 + hash(seed + i * 5.9) * 6, 'rgba(46,39,32,0.6)', seed + i, 1.3, 9, {
        shadow: 0,
        stroke: null,
      });
    }
  };

  if (view === 'side') {
    const len = rod ? 132 : 142;
    // Contact shadow, then the big rear tyre and the small front one.
    paperEllipse(ctx, 0, -1, len * 0.54, 6, 'rgba(45,38,30,0.26)', 1, 0.6, 12, { shadow: 0, stroke: null });
    paperEllipse(ctx, -len * 0.3, -10, rod ? 16 : 13, rod ? 16 : 13, DARK, seed + 1, 0.7, 12, { shadow: 0.14 });
    paperEllipse(ctx, len * 0.32, -9, 11, 11, DARK, seed + 2, 0.7, 12, { shadow: 0.12 });
    paperEllipse(ctx, -len * 0.3, -10, rod ? 7 : 5, rod ? 7 : 5, '#8d8677', seed + 3, 0.4, 12, { shadow: 0 });
    paperEllipse(ctx, len * 0.32, -9, 4, 4, '#8d8677', seed + 4, 0.4, 12, { shadow: 0 });

    // The body: long nose on the right, chopped cab over the back axle and a
    // kicked-up tail, wound clockwise from the front bumper.
    paper(
      ctx,
      [
        [len / 2, -10],
        [len / 2, rod ? -34 : -26],
        [len * 0.1, rod ? -38 : -32],
        [-len * 0.08, rod ? -64 : -56],
        [-len * 0.34, rod ? -62 : -54],
        [-len / 2, rod ? -40 : -30],
        [-len / 2, -10],
      ],
      color,
      { shadow: 0.3 },
    );
    // The greenhouse: a raked screen and a short roof, filled with glass.
    paper(
      ctx,
      rod
        ? [
            [len * 0.1, -38],
            [len * 0.02, -56],
            [-len * 0.26, -56],
            [-len * 0.32, -40],
          ]
        : [
            [len * 0.08, -32],
            [-len * 0.02, -56],
            [-len * 0.3, -54],
            [-len * 0.34, -32],
          ],
      glass,
      { shadow: 0.1 },
    );
    // A racing stripe down the flank and the trim along the sill.
    paperRect(ctx, -len * 0.44, rod ? -28 : -22, len * 0.86, 5, trim, seed + 5, 0.3, { shadow: 0, stroke: null });
    paperRect(ctx, -len * 0.46, -13, len * 0.92, 4, shadeOfHex(color, -0.3), seed + 6, 0.3, {
      shadow: 0,
      stroke: null,
    });
    // Wheel arches, cut from the body colour, so the tyres sit in the paint.
    paperEllipse(ctx, -len * 0.3, -12, rod ? 20 : 16, rod ? 20 : 16, color, seed + 7, 0.6, 12, { shadow: 0.1 });
    paperEllipse(ctx, -len * 0.3, -10, rod ? 16 : 13, rod ? 16 : 13, DARK, seed + 8, 0.5, 12, { shadow: 0 });
    paperEllipse(ctx, len * 0.32, -10, 14, 14, color, seed + 9, 0.5, 12, { shadow: 0.08 });
    paperEllipse(ctx, len * 0.32, -9, 11, 11, DARK, seed + 10, 0.5, 12, { shadow: 0 });
    // Headlight and tail light.
    paperRect(ctx, len / 2 - 10, rod ? -30 : -24, 8, 7, '#f2e3b8', seed + 11, 0.3, { shadow: 0, edge: 1 });
    paperRect(ctx, -len / 2 + 2, rod ? -36 : -28, 6, 8, '#b8332c', seed + 12, 0.3, { shadow: 0, edge: 1 });
    // The wing, on the racer only: two posts and a blade.
    if (!rod) {
      paperRect(ctx, -len * 0.44, -52, 5, 18, DARK, seed + 13, 0.3, { shadow: 0.08 });
      paperRect(ctx, -len / 2 - 2, -58, 34, 7, DARK, seed + 14, 0.4, { shadow: 0.14 });
    }
    // Twin pipes under the tail.
    paperRect(ctx, -len / 2 - 6, -20, 12, 5, '#8d8677', seed + 15, 0.3, { shadow: 0, edge: 1 });
    paperRect(ctx, -len / 2 - 6, -28, 12, 5, '#8d8677', seed + 16, 0.3, { shadow: 0, edge: 1 });

    if (damage > 0.12) scuffs(len, rod ? 54 : 46);
    if (damage > 0.3) {
      ctx.strokeStyle = 'rgba(248,244,230,0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(len * 0.04, -54);
      ctx.lineTo(len * 0.08, -48);
      ctx.lineTo(len * 0.02, -42);
      ctx.stroke();
    }
    if (damage >= 1) {
      paperRect(ctx, -len / 2, -66, len, 56, 'rgba(38,32,26,0.5)', seed + 20, 1.4, { shadow: 0, stroke: null });
      // Smoke out of a dead engine.
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.55 + i / 4) % 1;
        paperEllipse(
          ctx,
          Math.sin((t + i * 2) * 1.6) * 6,
          -74 - ph * 30,
          7 + ph * 10,
          6 + ph * 9,
          `rgba(54,47,40,${0.58 * (1 - ph)})`,
          seed + i * 7,
          1.5,
          9,
          { shadow: 0, stroke: null },
        );
      }
    }
    return;
  }

  // Front and rear: wide, low, on fat tyres, with the wing over it.
  const w = rod ? 74 : 82;
  const h = rod ? 34 : 28;
  paperEllipse(ctx, 0, -1, w * 0.66, 6, 'rgba(45,38,30,0.26)', 1, 0.6, 12, { shadow: 0, stroke: null });
  paperEllipse(ctx, -w * 0.44, -9, 12, 12, DARK, seed + 1, 0.6, 12, { shadow: 0.12 });
  paperEllipse(ctx, w * 0.44, -9, 12, 12, DARK, seed + 2, 0.6, 12, { shadow: 0.12 });
  paperRect(ctx, -w / 2, -h - 12, w, h, color, seed + 3, 1.4, { shadow: 0.28 });
  paperRect(ctx, -w / 2 + 9, -h - 30, w - 18, 18, color, seed + 4, 1, { shadow: 0.16 });
  paperRect(ctx, -w / 2 + 13, -h - 26, w - 26, 12, glass, seed + 5, 0.4, { shadow: 0, edge: 1.1 });
  // The stripe, up the nose.
  paperRect(ctx, -6, -h - 12, 12, h, trim, seed + 6, 0.3, { shadow: 0, stroke: null });
  const lamp = view === 'front' ? '#f2e3b8' : '#b8332c';
  paperRect(ctx, -w / 2 + 6, -h + 4, 15, 8, lamp, seed + 7, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, w / 2 - 21, -h + 4, 15, 8, lamp, seed + 8, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, -w / 2 + 3, -9, w - 6, 7, '#5a564d', seed + 9, 0.4, { shadow: 0, edge: 1 });
  if (!rod) {
    paperRect(ctx, -w / 2 - 3, -h - 44, w + 6, 8, DARK, seed + 10, 0.5, { shadow: 0.18 });
    paperRect(ctx, -w / 2 + 8, -h - 38, 5, 10, DARK, seed + 11, 0.3, { shadow: 0.08 });
    paperRect(ctx, w / 2 - 13, -h - 38, 5, 10, DARK, seed + 12, 0.3, { shadow: 0.08 });
  }
  if (damage > 0.12) scuffs(w, h + 20);
  if (damage >= 1) paperRect(ctx, -w / 2, -h - 12, w, h, 'rgba(38,32,26,0.5)', seed + 13, 1.4, { shadow: 0, stroke: null });
}

/** Darken or lighten a hex without touching anything else. */
function shadeOfHex(hex: string, amt: number): string {
  if (!hex.startsWith('#')) return hex;
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 90)));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

export function drawLamp(ctx: CanvasRenderingContext2D, seed: number, lights = 0): void {
  paperEllipse(ctx, 0, -1, 9, 3, 'rgba(45,38,30,0.18)', 1, 0.4, 8, { shadow: 0, stroke: null });
  paperRect(ctx, -3.5, -148, 7, 148, '#6a655b', seed, 0.7, { shadow: 0.18 });
  paper(ctx, [[0, -148], [32, -156], [34, -146], [2, -138]], '#6a655b', { shadow: 0.16 });
  paperRect(ctx, 22, -158, 22, 11, mixHex('#f2e3b8', '#fff0c2', lights), seed + 1, 0.5, {
    shadow: 0.22,
    edge: 1,
  });
}

/** A traffic signal: paper post, black head, one lamp lit per state. */
export function drawSignal(
  ctx: CanvasRenderingContext2D,
  seed: number,
  state: 'green' | 'amber' | 'red',
): void {
  paperEllipse(ctx, 0, -1, 9, 3, 'rgba(45,38,30,0.18)', seed, 0.4, 8, { shadow: 0, stroke: null });
  paperRect(ctx, -8, -8, 16, 8, '#4e4a44', seed + 4, 0.4, { shadow: 0.16, edge: 1 });
  paperRect(ctx, -4, -126, 8, 120, '#66625a', seed + 1, 0.6, { shadow: 0.2 });
  paperRect(ctx, -10, -176, 20, 50, '#2f2c28', seed + 2, 0.6, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, -12, -176, 24, 6, '#1d1a17', seed + 5, 0.4, { shadow: 0, stroke: null });
  paperRect(ctx, -7, -170, 14, 44, '#221f1c', seed + 3, 0.4, { shadow: 0, stroke: null });
  const on = state === 'red' ? 0 : state === 'amber' ? 1 : 2;
  const lit = ['#e0413a', '#f0b93c', '#59c46a'];
  const dim = ['#5a2a28', '#5c4a22', '#2c5233'];
  for (let i = 0; i < 3; i++) {
    paperEllipse(ctx, 0, -158 + i * 13, 5, 5, i === on ? lit[i] : dim[i], seed + 9 + i, 0.3, 6, {
      shadow: 0,
      stroke: i === on ? '#1d1a17' : null,
      edge: 1,
    });
  }
}

/** A gold job marker: a paper post with a bobbing diamond and a nameplate. */
export function drawObjective(ctx: CanvasRenderingContext2D, title: string, t: number): void {
  const bob = Math.sin(t * 2.6) * 6;
  paperEllipse(ctx, 0, -1, 24, 7, 'rgba(40,33,26,0.2)', 5004, 0.5, 10, { shadow: 0, stroke: null });
  paperRect(ctx, -3.5, -178, 7, 178, '#8f8678', 5001, 0.5, { shadow: 0.18, stroke: null });
  paper(ctx, wobble(starPts(0, -196 + bob, 27, 4, 5002, 0.42), 1.2, 5005), PAL.mustard, {
    shadow: 0.3,
    edge: 1.4,
  });
  paperRect(ctx, -62, -238 + bob, 124, 28, PAL.cream, 5003, 0.6, { shadow: 0.24, edge: 1.1 });
  paperText(ctx, title.slice(0, 15), 0, -219 + bob, 12, PAL.black, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

/**
 * Flames coming off a wreck, drawn at the car's feet and stepped at eight
 * poses a second so the fire pops like the rest of the animation.
 */
export function drawFire(ctx: CanvasRenderingContext2D, seed: number, t: number, s = 1): void {
  const flick = Math.floor(t * 8);
  ctx.save();
  for (let i = 0; i < 5; i++) {
    const bx = (-28 + i * 14) * s;
    const h = (34 + hash(seed + i * 3.1 + flick) * 50) * s;
    const w = (9 + hash(seed + i * 7.3 + flick * 2) * 7) * s;
    ctx.globalAlpha = 0.55 + hash(seed + i + flick) * 0.45;
    paper(ctx, [[bx - w, -20 * s], [bx, -20 * s - h], [bx + w, -20 * s]], i % 2 ? '#ffcf5e' : '#f08a3c', {
      shadow: 0,
      stroke: null,
    });
  }
  ctx.globalAlpha = 0.85;
  paperEllipse(ctx, 0, -24 * s, 26 * s, 11 * s, '#ffeaa8', seed + 9, 1, 14, { shadow: 0, stroke: null });
  ctx.restore();
}

/**
 * A fireball: a ground shockwave ring under a layered paper burst. The caller
 * draws it with 'lighter', so the layers stack into a white-hot core.
 */
export function drawBlast(ctx: CanvasRenderingContext2D, t: number, seed: number): void {
  const r = 60 + t * 210;
  const fade = Math.max(0, 1 - t);
  ctx.save();

  ctx.globalAlpha = fade * 0.45;
  ctx.strokeStyle = '#ffe6ae';
  ctx.lineWidth = 2 + 8 * fade;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.1, r * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();

  const layers: [number, string][] = [
    [1, '#fff6d0'],
    [0.72, '#ffd35e'],
    [0.5, '#f59344'],
    [0.3, '#d1522c'],
  ];
  for (const [k, col] of layers) {
    ctx.globalAlpha = fade * (k > 0.9 ? 0.95 : 0.7);
    paper(ctx, wobble(starPts(0, -r * 0.55, r * k, 11, seed + k * 7, 0.55), 3, seed + k * 5), col, {
      shadow: 0,
      stroke: null,
    });
  }

  ctx.restore();
}
