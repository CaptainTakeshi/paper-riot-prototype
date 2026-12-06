// The insides of the shops: three rooms on the same paper street, each with a
// merchant behind a counter. A shop is a room drawn in the same projection as
// the world — floor quad, four segmented walls, cut-out furniture — so walking
// in keeps the camera, the controls and the look and only changes the set.
import { PAL, VIEW_H, VIEW_W } from './config';
import { Cam, fillGroundQuad, projectAt } from './renderer';
import { hash, paperEllipse, paperRect, paperText } from './paper';
import { drawEnemy, drawVehicle, shopGlass } from './art';
import { CIV_LOOKS } from './entities';
import { mixHex } from './daylight';
import { GARAGE_MODELS, GarageModel } from './vehicles';

export type ShopKind = 'guns' | 'clothes' | 'food' | 'garage';

export interface ShopItem {
  /** An ITEMS id for a gun or an outfit; a counter-only id for food. */
  def: string;
  label: string;
  price: number;
  /** Food restores this much health. */
  heal?: number;
}

export interface ShopDef {
  kind: ShopKind;
  /** What the sign over the street door says. */
  sign: string;
  /** The line under the sign inside, on the wall. */
  motto: string;
  wall: string;
  /** The wall behind the counter, one shade warmer than the others. */
  back: string;
  /** The painted shopfront on the street, under the sign. */
  base: string;
  floor: string;
  rug: string;
  items: ShopItem[];
}

/**
 * The three counters. Prices are set against the street economy — a run starts
 * with $750, a cleared wave pays 40 x the wave, and salvaging a duplicate gun
 * pays $60 — so a first shop visit can buy one real thing, not the whole rack.
 */
export const SHOPS: Record<ShopKind, ShopDef> = {
  guns: {
    kind: 'guns',
    sign: 'PALMETTO GUN & PAWN',
    motto: 'NO REFUNDS. NO PAPERWORK.',
    wall: '#8d8069',
    back: '#7a6e58',
    base: '#6f5a41',
    floor: '#a99a80',
    rug: '#6b5a44',
    items: [
      { def: 'revolver', label: 'SALTWATER SIX', price: 300 },
      { def: 'smg', label: 'SWAMP SMG', price: 380 },
      { def: 'shotgun', label: 'GATOR BREACHER', price: 540 },
      { def: 'rifle', label: 'PALMETTO AR', price: 700 },
    ],
  },
  clothes: {
    kind: 'clothes',
    sign: 'SWEATPORT THREADS',
    motto: 'EVERYTHING IS LINEN NOW.',
    wall: '#c9b7a0',
    back: '#b8a48b',
    base: '#a24a41',
    floor: '#cbb99a',
    rug: '#9d8567',
    items: [
      { def: 'tank', label: 'TANK TOP', price: 90 },
      { def: 'poncho', label: 'PONCHO', price: 120 },
      { def: 'hawaiian', label: 'HAWAIIAN SHIRT', price: 140 },
      { def: 'camo', label: 'SWAMP CAMO', price: 180 },
    ],
  },
  // A garage is not a counter: it trades in one car and keeps it behind a
  // shutter, so its shelf is empty and the room does the talking.
  garage: {
    kind: 'garage',
    sign: 'SWEATPORT MOTOR CO.',
    motto: 'NO CREDIT. NO MERCY.',
    wall: '#8b8d86',
    back: '#787a74',
    base: '#4a4d4a',
    floor: '#94918a',
    rug: '#6f6d67',
    items: [],
  },
  food: {
    kind: 'food',
    sign: "EL PAPI'S CUBAN",
    motto: 'PRESSED FLAT. SERVED WARM.',
    wall: '#9aa07a',
    back: '#87906a',
    base: '#4e7b3f',
    floor: '#b3b28c',
    rug: '#7d7a55',
    items: [
      { def: 'meal-soda', label: 'WARM SODA', price: 15, heal: 15 },
      { def: 'meal-cuban', label: 'CUBAN SANDWICH', price: 40, heal: 35 },
      { def: 'meal-platter', label: 'THE WHOLE PLATTER', price: 70, heal: 100 },
    ],
  },
};

/** The room, in world units, with the counter along the far side. */
export const ROOM = { x0: -300, x1: 300, z0: -340, z1: 240, h: 200 };
/** Where you may walk: short of the counter, and off the shop's own walls. */
export const WALK = { x0: -200, x1: 200, z0: -140, z1: 196 };
/** Where you arrive, looking at the counter (yaw 0 faces +z). */
export const ENTRY = { x: 0, z: 150, yaw: Math.PI };
/** Where the garage parks the car it is selling, in the middle of the floor. */
export const GARAGE_SPOT = { x: 10, z: -30 };
/**
 * The cards stand on the counter at this height and depth. The height is set so
 * that a level look puts the middle of the screen on a card: a card is 32 tall
 * and the eye sits at 62, so 76 straddles the aim instead of floating above it.
 */
const CARD_Y = 76;
const CARD_Z = -214;
const COUNTER_Z = -190;
const COUNTER_TOP = 62;
const COUNTER = '#8a6b4a';
/** Card size and pitch, in world units. */
const CARD_W = 56;
const CARD_H = 32;
const CARD_STEP = 78;

/** The screen rectangle of one price card, so the aim can pick it. */
interface CardRect {
  i: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Every card's rectangle this frame. Draw and pick read the same numbers. */
export function cardRects(cam: Cam, kind: ShopKind): CardRect[] {
  const items = SHOPS[kind].items;
  const out: CardRect[] = [];
  for (let i = 0; i < items.length; i++) {
    const x = ((items.length - 1) / 2) * -CARD_STEP + i * CARD_STEP;
    const p = projectAt(cam, x, CARD_Z, CARD_Y);
    if (!p) continue;
    const w = CARD_W * p.s;
    const h = CARD_H * p.s;
    // Centred on the card's anchor, so a level look at the counter puts the
    // middle of the screen on a card instead of under one.
    out.push({ i, x: p.x - w / 2, y: p.y - h / 2, w, h });
  }
  return out;
}

/**
 * Which card the middle of the screen is on, or -1. An even row of cards has a
 * seam down the middle, so the aim takes the card it is nearest across rather
 * than requiring the reticle to be inside one: look at the row, not between it.
 */
export function pickCard(cam: Cam, kind: ShopKind): number {
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  let best = -1;
  let bestGap = Infinity;
  for (const r of cardRects(cam, kind)) {
    // The reticle has to be at the row's height at all.
    if (cy < r.y - 18 || cy > r.y + r.h + 18) continue;
    const gap = cx < r.x ? r.x - cx : cx > r.x + r.w ? cx - (r.x + r.w) : 0;
    if (gap < bestGap) {
      bestGap = gap;
      best = r.i;
    }
  }
  return bestGap <= 90 ? best : -1;
}

/**
 * One wall of the room, split into segments. A segment whose corners are all in
 * front of the near plane fills as a quad; one that straddles it is skipped,
 * and the segments either side cover it. Splitting is what lets a wall that runs
 * past the camera still read as a wall instead of vanishing whole.
 */
function wall(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  h: number,
  /** A hex colour: the shading happens once, inside, per panel. */
  fill: string,
  bias: number,
  seed: number,
): void {
  const N = 12;
  for (let i = 0; i < N; i++) {
    const t0 = i / N;
    const t1 = (i + 1) / N;
    const x0 = ax + (bx - ax) * t0;
    const z0 = az + (bz - az) * t0;
    const x1 = ax + (bx - ax) * t1;
    const z1 = az + (bz - az) * t1;
    const p0 = projectAt(cam, x0, z0, 0);
    const p1 = projectAt(cam, x1, z1, 0);
    const p2 = projectAt(cam, x1, z1, h);
    const p3 = projectAt(cam, x0, z0, h);
    if (!p0 || !p1 || !p2 || !p3) continue;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    // The paper stock is not uniform: every panel takes a breath of its own.
    ctx.fillStyle = shadeOf(fill, bias + (hash(seed + i * 3.7) - 0.5) * 0.12);
    ctx.fill();
  }
}

function shadeOf(hex: string, amt: number): string {
  // Only a hex can be shaded. Anything already resolved (an rgb string) is
  // handed straight back — shading it used to build rgb(NaN,...) and leave the
  // last colour in the brush, which is why the side walls went dark.
  if (!hex.startsWith('#')) return hex;
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt * 90));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt * 90));
  const b = Math.max(0, Math.min(255, (n & 255) + amt * 90));
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

/** A billboard standing on the floor at (x, z), drawn in its own scale. */
function stand(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  x: number,
  z: number,
  scale: number,
  draw: (c: CanvasRenderingContext2D) => void,
): void {
  const p = projectAt(cam, x, z, 0);
  if (!p) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.s * scale, p.s * scale);
  draw(ctx);
  ctx.restore();
}

export interface InteriorView {
  shop: ShopKind;
  seed: number;
  hot: number;
  tick: number;
  /** 0..1, eased in on the first frames inside. */
  fade: number;
  /** Which car this garage keeps, if it is a garage. */
  car?: GarageModel;
}

/**
 * The room. Everything is painted back to front: ceiling, floor, the four
 * walls, the furniture standing against them, the counter, the clerk beside it
 * and the price cards.
 */
export function drawInterior(ctx: CanvasRenderingContext2D, cam: Cam, v: InteriorView): void {
  const def = SHOPS[v.shop];
  const night = 0.12;

  // The ceiling is the page behind the room: with the walls segmented, this is
  // what shows above them when you look up.
  ctx.fillStyle = shadeOf(def.wall, -0.22);
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Floor, then a runner of torn paper down the middle of it.
  fillGroundQuad(ctx, cam, ROOM.x0, ROOM.z0, ROOM.x1, ROOM.z1, def.floor);
  fillGroundQuad(ctx, cam, -110, ROOM.z0 + 20, 110, ROOM.z1 - 10, def.rug);

  // Back wall first, then the two side walls. The front wall is behind the
  // camera on arrival and is only ever seen from the inside edge, so it is the
  // cheapest of the four: one dark band.
  wall(ctx, cam, ROOM.x0, ROOM.z0, ROOM.x1, ROOM.z0, ROOM.h, def.back, 0, v.seed + 1);
  wall(ctx, cam, ROOM.x0, ROOM.z0, ROOM.x0, ROOM.z1, ROOM.h, def.wall, -0.1, v.seed + 2);
  wall(ctx, cam, ROOM.x1, ROOM.z0, ROOM.x1, ROOM.z1, ROOM.h, def.wall, 0.05, v.seed + 3);
  wall(ctx, cam, ROOM.x0, ROOM.z1, ROOM.x1, ROOM.z1, ROOM.h, def.wall, -0.16, v.seed + 4);

  // The sign on the back wall.
  const back = projectAt(cam, 0, ROOM.z0 + 2, 150);
  if (back) {
    ctx.save();
    ctx.translate(back.x, back.y);
    ctx.scale(back.s, back.s);
    paperRect(ctx, -170, -38, 340, 76, PAL.cream, v.seed + 9, 1.1, { shadow: 0.24 });
    paperText(ctx, def.sign, 0, -8, 17, PAL.black, { align: 'center', shadow: 0.2, stroke: null });
    paperText(ctx, def.motto, 0, 18, 10, PAL.kraftDark, { align: 'center', shadow: 0, stroke: null });
    ctx.restore();
  }

  // The furniture each trade needs, standing along the back wall.
  if (v.shop === 'guns') {
    // A locked rack: two boards, each with a row of paper rifles on it.
    for (const side of [-1, 1]) {
      stand(ctx, cam, side * 190, ROOM.z0 + 16, 1, (c) => {
        // A pegboard: dark frame, light board, chunky paper guns, so the rack
        // reads as a gun shop and not as two stacked crates.
        paperRect(c, -86, -134, 172, 134, '#4a3a28', v.seed + 21 + side, 1.2, { shadow: 0.26 });
        paperRect(c, -79, -127, 158, 126, '#ad9d80', v.seed + 22 + side, 0.9, { shadow: 0.12, edge: 1.2 });
        paperRect(c, -79, -74, 158, 6, '#6b5a44', v.seed + 23 + side, 0.4, { shadow: 0.12 });
        for (let i = 0; i < 3; i++) {
          const x = -52 + i * 52;
          // A rifle above: barrel, receiver, stock.
          paperRect(c, x, -122, 5, 34, '#2f2b26', v.seed + 30 + i + side, 0.3, { shadow: 0.08 });
          paperRect(c, x - 5, -92, 17, 8, '#4a4038', v.seed + 40 + i + side, 0.3, { shadow: 0.08 });
          paperRect(c, x - 5, -92, 7, 18, '#6b5a44', v.seed + 50 + i + side, 0.3, { shadow: 0.08 });
          // A pistol below, on the lower peg.
          paperRect(c, x - 2, -62, 16, 6, '#2f2b26', v.seed + 60 + i + side, 0.3, { shadow: 0.08 });
          paperRect(c, x - 2, -62, 6, 16, '#3a352e', v.seed + 70 + i + side, 0.3, { shadow: 0.08 });
        }
      });
    }
  } else if (v.shop === 'clothes') {
    // Two rails of shirts, hung by the shoulders.
    for (const side of [-1, 1]) {
      stand(ctx, cam, side * 186, ROOM.z0 + 18, 1, (c) => {
        paperRect(c, -84, -150, 6, 150, PAL.brown, v.seed + 61 + side, 1, { shadow: 0.16 });
        paperRect(c, 78, -150, 6, 150, PAL.brown, v.seed + 62 + side, 1, { shadow: 0.16 });
        paperRect(c, -84, -152, 168, 8, PAL.brownDark, v.seed + 63 + side, 0.8, { shadow: 0.16 });
        const shirts = ['#c8493d', '#3f80b2', '#e0ad3c', '#6b4b8a', '#6f9a55'];
        for (let i = 0; i < 5; i++) {
          const x = -66 + i * 34;
          const fill = shirts[i % shirts.length];
          paperRect(c, x - 12, -142, 24, 30, fill, v.seed + 70 + i * 3 + side, 0.9, { shadow: 0.14 });
          paperRect(c, x - 14, -116, 10, 26, fill, v.seed + 71 + i * 3 + side, 0.6, { shadow: 0.1 });
          paperRect(c, x + 4, -116, 10, 26, fill, v.seed + 72 + i * 3 + side, 0.6, { shadow: 0.1 });
        }
      });
    }
  }

  // The food counter's own kit, at the two far corners where the counter does
  // not reach, so a nearer counter card can never paint over it.
  if (v.shop === 'food') {
    stand(ctx, cam, -250, ROOM.z0 + 34, 1, (c) => {
      // A hot case of pastries, at the far end of the counter.
      paperRect(c, -52, -102, 104, 102, '#b0a99a', v.seed + 81, 1.1, { shadow: 0.22 });
      paperRect(c, -44, -90, 88, 60, '#f2e3b8', v.seed + 82, 0.8, { shadow: 0.1, edge: 1.2 });
      for (let i = 0; i < 3; i++) {
        paperRect(c, -34 + i * 27, -82, 20, 16, i % 2 ? PAL.mustard : PAL.orange, v.seed + 83 + i, 0.5, {
          shadow: 0.08,
        });
      }
      paperRect(c, -54, -112, 108, 10, '#8a6b4a', v.seed + 87, 0.5, { shadow: 0.12, edge: 1 });
    });
    // The fridge sits behind the clerk at the other end, so it reads as the
    // backdrop they stand against rather than a pale slab over the counter.
    stand(ctx, cam, 250, ROOM.z0 + 34, 1, (c) => {
      paperRect(c, -40, -148, 80, 148, '#cfd9d0', v.seed + 91, 1.1, { shadow: 0.22 });
      paperRect(c, -33, -140, 66, 132, '#a8c8d6', v.seed + 92, 0.9, { shadow: 0, edge: 1.2 });
      for (let r = 0; r < 3; r++) {
        paperRect(c, -31, -126 + r * 40, 62, 4, PAL.cream, v.seed + 93 + r, 0.3, { shadow: 0 });
        for (let i = 0; i < 3; i++) {
          paperRect(c, -26 + i * 20, -118 + r * 40, 11, 25, i % 2 ? '#b8332c' : '#3f80b2', v.seed + 100 + r * 5 + i, 0.4, {
            shadow: 0.06,
          });
        }
      }
    });
  }

  // A garage has no counter, no cards and no clerk behind one: it has a shutter,
  // a bench, a wall of tyres and the car it is selling on the slab.
  if (v.shop === 'garage') {
    drawGarage(ctx, cam, v, def.sign);
  }

  // The counter itself: a paper box with a lighter top.
  const cFront = projectAt(cam, 0, COUNTER_Z, 0);
  if (cFront && v.shop !== 'garage') {
    ctx.save();
    ctx.translate(cFront.x, cFront.y);
    ctx.scale(cFront.s, cFront.s);
    paperRect(ctx, -170, -COUNTER_TOP, 340, COUNTER_TOP, COUNTER, v.seed + 111, 1.3, { shadow: 0.26 });
    paperRect(ctx, -178, -COUNTER_TOP - 8, 356, 12, '#b39870', v.seed + 112, 0.9, { shadow: 0.18, edge: 1.2 });
    for (let i = 0; i < 3; i++) {
      paperRect(ctx, -150 + i * 110, -COUNTER_TOP + 14, 84, 34, shadeOf(COUNTER, -0.08), v.seed + 113 + i, 0.5, {
        shadow: 0.1,
        edge: 1.1,
      });
    }
    ctx.restore();
  }

  // The clerk stands at the end of the counter, drawn after it: a billboard only
  // covers what it covers, so behind the counter's flat card they were cut off
  // at the waist and read as a head on a shelf.
  const look = CIV_LOOKS[v.seed % CIV_LOOKS.length];
  const apron =
    v.shop === 'guns'
      ? '#5c4630'
      : v.shop === 'clothes'
        ? '#b8332c'
        : v.shop === 'garage'
          ? '#3d4e69'
          : '#d9d3c5';
  stand(ctx, cam, 215, ROOM.z0 + 70, 1.16, (c) => {
    drawEnemy(
      c,
      {
        look: { ...look, shirt: apron },
        walk: 0,
        headAng: Math.sin(v.tick * 0.9 + v.seed) * 0.05,
        legs: 0,
        state: 'recover',
        hpFrac: 1,
        size: 1,
        night,
      },
      null,
    );
  });
  // A paper name tag, just over their head.
  const tag = projectAt(cam, 215, ROOM.z0 + 70, 146);
  if (tag) {
    ctx.save();
    ctx.translate(tag.x, tag.y);
    ctx.scale(tag.s, tag.s);
    paperRect(ctx, -34, -20, 68, 18, PAL.cream, v.seed + 120, 0.4, { shadow: 0.12, edge: 1 });
    paperText(ctx, v.shop === 'garage' ? 'MECHANIC' : 'CLERK', 0, -6, 9, PAL.ink, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    ctx.restore();
  }

  // The price cards, standing on the counter. The one under the crosshair is
  // lifted, inked in and given a line of text; the rest wait their turn.
  const rects = cardRects(cam, v.shop);
  for (const r of rects) {
    const item = def.items[r.i];
    if (!item) continue;
    const on = r.i === v.hot;
    const lift = on ? -6 : 0;
    if (on) {
      // A torn paper outline, so the card under the aim reads at a glance.
      paperRect(ctx, r.x - 5, r.y - 5 + lift, r.w + 10, r.h + 10, PAL.mustard, v.seed + 130 + r.i, 1.2, {
        shadow: 0.3,
      });
    }
    paperRect(ctx, r.x, r.y + lift, r.w, r.h, PAL.paper, v.seed + 140 + r.i, 0.9, { shadow: 0.26 });
    // Screen pixels, fitted to the label: a card twice as wide on screen must
    // not carry text twice as big, and a long name must still fit its card.
    const size = fitSize(ctx, item.label, r.w - 10, 12);
    paperText(ctx, item.label, r.x + r.w / 2, r.y + r.h * 0.42 + lift, size, PAL.black, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, `$${item.price}`, r.x + r.w / 2, r.y + r.h * 0.82 + lift, size * 0.92, PAL.ink, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }

  // Dust motes hang in the light of the room; a shop is never quite still.
  for (let i = 0; i < 10; i++) {
    const x = -220 + hash(v.seed + i * 7.3) * 440;
    const z = ROOM.z0 + 40 + hash(v.seed + i * 3.1) * 260;
    const y = 40 + Math.sin(v.tick * 0.6 + i) * 18 + hash(v.seed + i) * 90;
    const p = projectAt(cam, x, z, y);
    if (!p) continue;
    paperEllipse(ctx, p.x, p.y, 1.6 * p.s * 2, 1.6 * p.s * 2, 'rgba(255,250,238,0.5)', v.seed + 200 + i, 0.4, 8, {
      shadow: 0,
      stroke: null,
    });
  }

  // The way back out, painted on the floor behind you so it is never lost.
  const out = projectAt(cam, 0, ROOM.z1 - 6, 0);
  if (out) {
    ctx.save();
    ctx.translate(out.x, out.y);
    ctx.scale(out.s, out.s);
    paperRect(ctx, -60, -14, 120, 14, '#5c5142', v.seed + 210, 0.8, { shadow: 0.2, edge: 1.2 });
    ctx.restore();
  }

  // The first few frames: the room is printed onto the sheet, not cut into it.
  if (v.fade < 1) {
    ctx.fillStyle = `rgba(250,246,236,${1 - v.fade})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

/**
 * The inside of a garage: the shutter down the back, the bench and the tyre
 * wall either side, and the car it keeps up on the slab. The shutter stays
 * shut — you leave the way you came in, and the car goes out through the same
 * door onto the same street, in the same frame.
 */
function drawGarage(ctx: CanvasRenderingContext2D, cam: Cam, v: InteriorView, sign: string): void {
  // Oil on the concrete, where cars have stood and leaked.
  for (let i = 0; i < 5; i++) {
    const x = -180 + hash(v.seed + i * 5.1) * 340;
    const z = ROOM.z0 + 90 + hash(v.seed + i * 9.7) * 220;
    const p = projectAt(cam, x, z, 0);
    if (!p) continue;
    paperEllipse(
      ctx,
      p.x,
      p.y,
      (18 + hash(v.seed + i) * 26) * p.s,
      (8 + hash(v.seed + i * 2) * 10) * p.s,
      'rgba(58,52,46,0.22)',
      v.seed + 300 + i,
      0.8,
      10,
      { shadow: 0, stroke: null },
    );
  }

  // The shutter, panel by panel, with the name on a brass plate over it.
  stand(ctx, cam, 0, ROOM.z0 + 8, 1, (c) => {
    paperRect(c, -252, -198, 504, 198, '#484f4b', v.seed + 401, 1.3, { shadow: 0.26 });
    for (let i = 0; i < 9; i++) {
      paperRect(c, -246, -190 + i * 21, 492, 17, i % 2 ? '#59615c' : '#515955', v.seed + 410 + i, 0.7, {
        shadow: 0.08,
        edge: 1,
      });
    }
    paperRect(c, -128, -232, 256, 32, '#b39870', v.seed + 421, 0.9, { shadow: 0.24 });
    paperText(c, sign, 0, -210, fitSize(c, sign, 220, 15), PAL.black, { align: 'center', shadow: 0.16, stroke: null });
    // Hazard paint along the sill.
    for (let i = 0; i < 10; i++) {
      paperRect(c, -236 + i * 48, -14, 24, 8, i % 2 ? PAL.mustard : '#2f2b26', v.seed + 430 + i, 0.3, { shadow: 0 });
    }
  });

  // Tyres up the left wall, stacked the way a garage stacks what it will not sell.
  stand(ctx, cam, ROOM.x0 + 34, ROOM.z0 + 96, 1, (c) => {
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 3; i++) {
        paperEllipse(c, -30 + i * 30, -30 - r * 30, 15, 15, '#2f2b26', v.seed + 440 + r * 4 + i, 0.6, 12, {
          shadow: 0.14,
        });
        paperEllipse(c, -30 + i * 30, -30 - r * 30, 6, 6, '#8d8677', v.seed + 450 + r * 4 + i, 0.4, 12, { shadow: 0 });
      }
    }
  });

  // The bench, and the board of tools over it, on the right.
  stand(ctx, cam, ROOM.x1 - 44, ROOM.z0 + 100, 1, (c) => {
    paperRect(c, -88, -66, 176, 66, '#6b5741', v.seed + 461, 1.1, { shadow: 0.24 });
    paperRect(c, -94, -74, 188, 10, '#8a6b4a', v.seed + 462, 0.6, { shadow: 0.18, edge: 1.1 });
    paperRect(c, -84, -150, 168, 66, '#5a5d57', v.seed + 463, 0.9, { shadow: 0.2 });
    for (let i = 0; i < 4; i++) {
      const x = -62 + i * 40;
      paperRect(c, x, -142, 5, 34, '#b8ae99', v.seed + 470 + i, 0.3, { shadow: 0.08 });
      paperRect(c, x - 4, -112, 13, 7, '#b8ae99', v.seed + 480 + i, 0.3, { shadow: 0.08 });
    }
    paperRect(c, -70, -92, 18, 18, '#b8332c', v.seed + 490, 0.4, { shadow: 0.12, edge: 1 });
  });

  // The slab, then the car on it.
  const slab = projectAt(cam, GARAGE_SPOT.x, GARAGE_SPOT.z, 0);
  if (slab) {
    ctx.save();
    ctx.translate(slab.x, slab.y);
    ctx.scale(slab.s, slab.s);
    paperRect(ctx, -124, -8, 248, 16, '#6e6b64', v.seed + 501, 0.9, { shadow: 0.2, edge: 1.2 });
    paperRect(ctx, -116, -12, 232, 6, '#8e8b82', v.seed + 502, 0.5, { shadow: 0.1, stroke: null });
    ctx.restore();
  }
  const model = v.car;
  if (model) {
    stand(ctx, cam, GARAGE_SPOT.x, GARAGE_SPOT.z + 8, 1, (c) => {
      drawVehicle(c, GARAGE_MODELS[model].color, model, v.seed + 3, 'side', false, 0, v.tick);
    });
    // The lamp over the slab, pooling on the paint.
    if (slab) {
      paperEllipse(ctx, slab.x, slab.y - 12 * slab.s, 150 * slab.s, 42 * slab.s, 'rgba(255,246,214,0.13)', v.seed + 511, 1.2, 14, {
        shadow: 0,
        stroke: null,
      });
    }
  } else if (slab) {
    // The slab is empty: that car is out on the street. A drip tray and two
    // tyre marks say a car lives here, so the room never lies about it.
    ctx.save();
    ctx.translate(slab.x, slab.y);
    ctx.scale(slab.s, slab.s);
    paperRect(ctx, -84, -16, 168, 14, '#5a564d', v.seed + 520, 0.7, { shadow: 0.18, edge: 1.2 });
    paperRect(ctx, -74, -20, 148, 5, '#6e6b64', v.seed + 521, 0.4, { shadow: 0.08, stroke: null });
    paperEllipse(ctx, -30, -12, 26, 5, 'rgba(46,39,32,0.28)', v.seed + 522, 0.8, 10, { shadow: 0, stroke: null });
    paperEllipse(ctx, 34, -12, 18, 4, 'rgba(46,39,32,0.22)', v.seed + 523, 0.8, 10, { shadow: 0, stroke: null });
    ctx.restore();
  }
}

/**
 * The largest size at which `text` fits `maxW`, measured with the real font:
 * Arial Black is much wider than a characters-times-em guess, which is how long
 * shop names used to run off their sign boards.
 */
function fitSize(ctx: CanvasRenderingContext2D, text: string, maxW: number, max: number): number {
  let size = max;
  ctx.save();
  ctx.font = `900 ${size}px "Arial Black", "Arial Bold", Impact, sans-serif`;
  const m = ctx.measureText(text).width;
  ctx.restore();
  if (m > maxW) size = Math.max(6, (size * maxW) / m);
  return size;
}

/**
 * The storefront, cut onto the building's own facade in its local units: a
 * painted base for the ground floor, glass either side of the door, the sign
 * board over it and a striped awning edge under the sign. Drawn after the house
 * so it covers the domestic door and windows rather than floating above the
 * roof, where it used to be cropped by the top of the screen.
 */
export function drawShopFront(
  ctx: CanvasRenderingContext2D,
  kind: ShopKind,
  w: number,
  seed: number,
  lights: number,
): void {
  const def = SHOPS[kind];
  const halfW = w / 2;

  // A garage front is a shutter rather than a shop window: one wide ribbed door,
  // the sign over it, hazard paint at the sill.
  if (kind === 'garage') {
    paperRect(ctx, -halfW + 6, -126, w - 12, 126, def.base, seed + 300, 1.2, { shadow: 0.2 });
    const sw = Math.min(w - 40, 158);
    paperRect(ctx, -sw / 2, -118, sw, 106, '#424844', seed + 301, 1.1, { shadow: 0.26, edge: 1.2 });
    for (let i = 0; i < 6; i++) {
      paperRect(ctx, -sw / 2 + 4, -112 + i * 17, sw - 8, 13, i % 2 ? '#59615c' : '#515955', seed + 310 + i, 0.5, {
        shadow: 0.06,
        stroke: null,
      });
    }
    for (let i = 0; i < 8; i++) {
      paperRect(ctx, -sw / 2 + (i * sw) / 8, -20, sw / 16, 8, i % 2 ? PAL.mustard : '#2f2b26', seed + 320 + i, 0.3, {
        shadow: 0,
        stroke: null,
      });
    }
    // A service door cut into the shutter, so the way in reads as a way in.
    const dw = Math.max(24, sw * 0.22);
    const dx = sw / 2 - dw - 5;
    paperRect(ctx, dx, -102, dw, 88, shadeOf(def.base, -0.06), seed + 340, 0.8, { shadow: 0.2, edge: 1.2 });
    paperRect(ctx, dx + 4, -96, dw - 8, 26, mixHex('#cfe3ea', '#ffd68c', lights), seed + 341, 0.4, {
      shadow: 0,
      edge: 1,
    });
    paperRect(ctx, dx + 2, -56, 4, 12, PAL.mustard, seed + 342, 0.3, { shadow: 0, edge: 1 });
    paperRect(ctx, -halfW + 10, -162, w - 20, 36, PAL.cream, seed + 330, 1.1, { shadow: 0.28 });
    paperText(ctx, def.sign, 0, -138, fitSize(ctx, def.sign, w - 46, 14), PAL.black, {
      align: 'center',
      shadow: 0.16,
      stroke: null,
    });
    return;
  }

  // Ground floor: its own card of paint, over the house's plaster.
  paperRect(ctx, -halfW + 6, -126, w - 12, 126, def.base, seed + 300, 1.2, { shadow: 0.2 });
  paperRect(ctx, -halfW + 6, -126, w - 12, 7, shadeOf(def.base, 0.18), seed + 301, 0.5, {
    shadow: 0.1,
    stroke: null,
  });

  // Two windows, with the door in the middle of them.
  const gw = Math.max(24, (w - 24 - 96) / 2);
  shopGlass(ctx, -halfW + 14, -110, gw, 82, seed + 302, lights);
  shopGlass(ctx, halfW - 14 - gw, -110, gw, 82, seed + 304, lights);

  // Door: a dark panel with a glazed upper half and a step.
  paperRect(ctx, -29, -118, 58, 118, shadeOf(def.base, -0.26), seed + 306, 1, {
    shadow: 0.2,
    edge: 1.2,
  });
  paperRect(ctx, -22, -108, 44, 60, mixHex('#cfe3ea', '#ffd68c', lights), seed + 307, 0.6, {
    shadow: 0,
    edge: 1.1,
  });
  paperRect(ctx, 20, -60, 5, 10, PAL.mustard, seed + 308, 0.3, { shadow: 0, edge: 1 });
  paperRect(ctx, -38, -7, 76, 7, '#b8ae99', seed + 309, 0.4, { shadow: 0.14, edge: 1 });

  // The sign board, on the wall between the shopfront and the roof.
  paperRect(ctx, -halfW + 10, -162, w - 20, 36, PAL.cream, seed + 310, 1.1, { shadow: 0.28 });
  const size = fitSize(ctx, def.sign, w - 46, 14);
  paperText(ctx, def.sign, 0, -138, size, PAL.black, {
    align: 'center',
    shadow: 0.16,
    stroke: null,
  });

  // A striped awning edge under the sign, so the front reads as a shop at a
  // glance down the street.
  const aw = w - 18;
  paperRect(ctx, -aw / 2, -128, aw, 12, def.rug, seed + 311, 0.6, { shadow: 0.18, edge: 1.2 });
  for (let i = 0; i < 7; i += 2) {
    paperRect(ctx, -aw / 2 + 6 + i * (aw - 12) / 7, -128, (aw - 12) / 7, 12, PAL.cream, seed + 312 + i, 0.4, {
      shadow: 0,
      stroke: null,
    });
  }
}

/** Where the door on a building's facade is, in world units. */
export function doorOf(b: { x: number; z: number; w: number; face: number }): { x: number; z: number } {
  const d = b.w * 0.5 + 46;
  return { x: b.x + Math.sin(b.face) * d, z: b.z + Math.cos(b.face) * d };
}
