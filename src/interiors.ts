// The insides of the shops: three rooms on the same paper street, each with a
// merchant behind a counter. A shop is a room drawn in the same projection as
// the world — floor quad, four segmented walls, cut-out furniture — so walking
// in keeps the camera, the controls and the look and only changes the set.
import { EYE, PAL, VIEW_H, VIEW_W } from './config';
import { Cam, fillGroundQuad, projectAt } from './renderer';
import { hash, paperEllipse, paperRect, paperText } from './paper';
import { drawEnemy } from './art';
import { CIV_LOOKS } from './entities';

export type ShopKind = 'guns' | 'clothes' | 'food';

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
    floor: '#cbb99a',
    rug: '#9d8567',
    items: [
      { def: 'tank', label: 'TANK TOP', price: 90 },
      { def: 'poncho', label: 'PONCHO', price: 120 },
      { def: 'hawaiian', label: 'HAWAIIAN SHIRT', price: 140 },
      { def: 'camo', label: 'SWAMP CAMO', price: 180 },
    ],
  },
  food: {
    kind: 'food',
    sign: "EL PAPI'S CUBAN",
    motto: 'PRESSED FLAT. SERVED WARM.',
    wall: '#9aa07a',
    back: '#87906a',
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
export const ROOM = { x0: -300, x1: 300, z0: -260, z1: 240, h: 200 };
/** Where you may walk: short of the counter, and off the shop's own walls. */
export const WALK = { x0: -200, x1: 200, z0: -96, z1: 196 };
/** Where you arrive, looking at the counter (yaw 0 faces +z). */
export const ENTRY = { x: 0, z: 150, yaw: Math.PI };
/** The cards stand on the counter at this height and depth. */
const CARD_Y = 84;
const CARD_Z = -150;
const COUNTER_Z = -124;

/** The screen rectangle of one price card, so the aim can pick it. */
export interface CardRect {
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
    const x = -150 + i * 100;
    const p = projectAt(cam, x, CARD_Z, CARD_Y);
    if (!p) continue;
    const w = 92 * p.s;
    const h = 54 * p.s;
    // Centred on the card's anchor, so a level look at the counter puts the
    // middle of the screen on a card instead of under one.
    out.push({ i, x: p.x - w / 2, y: p.y - h / 2, w, h });
  }
  return out;
}

/** Which card the middle of the screen is on, or -1. */
export function pickCard(cam: Cam, kind: ShopKind): number {
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const rects = cardRects(cam, kind);
  for (const r of rects) {
    if (cx >= r.x - 14 && cx <= r.x + r.w + 14 && cy >= r.y - 14 && cy <= r.y + r.h + 14) return r.i;
  }
  return -1;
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
  fill: string,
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
    ctx.fillStyle = shadeOf(fill, (hash(seed + i * 3.7) - 0.5) * 0.12);
    ctx.fill();
  }
}

function shadeOf(hex: string, amt: number): string {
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
  draw: (c: CanvasRenderingContext2D, s: number) => void,
): void {
  const p = projectAt(cam, x, z, 0);
  if (!p) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.s * scale, p.s * scale);
  draw(ctx, p.s);
  ctx.restore();
}

export interface InteriorView {
  shop: ShopKind;
  seed: number;
  hot: number;
  tick: number;
  /** 0..1, eased in on the first frames inside. */
  fade: number;
}

/**
 * The room. Everything is painted back to front: ceiling, floor, the four
 * walls, then the furniture standing against them, the merchant, the counter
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
  wall(ctx, cam, ROOM.x0, ROOM.z0, ROOM.x1, ROOM.z0, ROOM.h, def.back, v.seed + 1);
  wall(ctx, cam, ROOM.x0, ROOM.z0, ROOM.x0, ROOM.z1, ROOM.h, shadeOf(def.wall, -0.1), v.seed + 2);
  wall(ctx, cam, ROOM.x1, ROOM.z0, ROOM.x1, ROOM.z1, ROOM.h, shadeOf(def.wall, 0.05), v.seed + 3);
  wall(ctx, cam, ROOM.x0, ROOM.z1, ROOM.x1, ROOM.z1, ROOM.h, shadeOf(def.wall, -0.16), v.seed + 4);

  // The sign on the back wall.
  const back = projectAt(cam, 0, ROOM.z0 + 2, 150);
  if (back) {
    ctx.save();
    ctx.translate(back.x, back.y);
    ctx.scale(back.s, back.s);
    paperRect(ctx, -150, -34, 300, 68, PAL.cream, v.seed + 9, 1.1, { shadow: 0.24 });
    paperText(ctx, def.sign, 0, -6, 22, PAL.black, { align: 'center', shadow: 0.2, stroke: null });
    paperText(ctx, def.motto, 0, 18, 11, PAL.kraftDark, { align: 'center', shadow: 0, stroke: null });
    ctx.restore();
  }

  // The furniture each trade needs, standing along the back wall.
  if (v.shop === 'guns') {
    // A locked rack: two boards, each with a row of paper rifles on it.
    for (const side of [-1, 1]) {
      stand(ctx, cam, side * 190, ROOM.z0 + 16, 1, (c) => {
        paperRect(c, -78, -122, 156, 122, '#5c4630', v.seed + 21 + side, 1.2, { shadow: 0.24 });
        paperRect(c, -70, -112, 140, 8, '#7d6a4d', v.seed + 23 + side, 0.6, { shadow: 0 });
        for (let i = 0; i < 3; i++) {
          const x = -52 + i * 52;
          paperRect(c, x, -84, 7, 58, '#3f3a33', v.seed + 30 + i + side, 0.4, { shadow: 0.1 });
          paperRect(c, x - 6, -30, 19, 12, '#6b5a44', v.seed + 40 + i + side, 0.4, { shadow: 0.1 });
          paperRect(c, x, -112, 7, 20, '#3f3a33', v.seed + 50 + i + side, 0.3, { shadow: 0 });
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
  } else {
    // A counter warmer on the left, a fridge of sodas on the right.
    stand(ctx, cam, -196, ROOM.z0 + 20, 1, (c) => {
      paperRect(c, -70, -96, 140, 96, '#b0a99a', v.seed + 81, 1.1, { shadow: 0.22 });
      paperRect(c, -60, -78, 120, 54, '#d9d3c5', v.seed + 82, 0.8, { shadow: 0.1, edge: 1.2 });
      for (let i = 0; i < 4; i++) {
        paperRect(c, -50 + i * 28, -70, 20, 14, i % 2 ? PAL.mustard : PAL.orange, v.seed + 83 + i, 0.5, {
          shadow: 0.08,
        });
      }
    });
    stand(ctx, cam, 196, ROOM.z0 + 20, 1, (c) => {
      paperRect(c, -58, -150, 116, 150, '#cfd9d0', v.seed + 91, 1.1, { shadow: 0.22 });
      paperRect(c, -50, -142, 100, 134, '#8fb4c6', v.seed + 92, 0.9, { shadow: 0, edge: 1.2 });
      for (let r = 0; r < 3; r++) {
        paperRect(c, -48, -130 + r * 44, 96, 4, PAL.cream, v.seed + 93 + r, 0.3, { shadow: 0 });
        for (let i = 0; i < 4; i++) {
          paperRect(c, -42 + i * 24, -122 + r * 44, 14, 30, i % 2 ? '#b8332c' : '#3f80b2', v.seed + 100 + r * 5 + i, 0.4, {
            shadow: 0.06,
          });
        }
      }
    });
  }

  // The merchant stands behind the counter, so they are laid down first and the
  // counter is cut out over their legs.
  const look = CIV_LOOKS[v.seed % CIV_LOOKS.length];
  const apron =
    v.shop === 'guns' ? '#5c4630' : v.shop === 'clothes' ? '#b8332c' : '#d9d3c5';
  stand(ctx, cam, hash(v.seed * 1.7) * 60 - 30, ROOM.z0 + 62, 1.16, (c) => {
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
  // A paper name tag, so the merchant reads as the shop rather than a bystander.
  const tag = projectAt(cam, 0, ROOM.z0 + 62, 128);
  if (tag) {
    ctx.save();
    ctx.translate(tag.x, tag.y);
    ctx.scale(tag.s, tag.s);
    paperRect(ctx, -34, -128, 68, 18, PAL.cream, v.seed + 120, 0.4, { shadow: 0.12, edge: 1 });
    paperText(ctx, 'CLERK', 0, -114, 9, PAL.ink, { align: 'center', shadow: 0, stroke: null });
    ctx.restore();
  }

  // The counter itself: a paper box with a lighter top.
  const cFront = projectAt(cam, 0, COUNTER_Z, 0);
  if (cFront) {
    ctx.save();
    ctx.translate(cFront.x, cFront.y);
    ctx.scale(cFront.s, cFront.s);
    paperRect(ctx, -170, -62, 340, 62, '#8a6b4a', v.seed + 111, 1.3, { shadow: 0.26 });
    paperRect(ctx, -178, -70, 356, 12, '#b39870', v.seed + 112, 0.9, { shadow: 0.18, edge: 1.2 });
    for (let i = 0; i < 3; i++) {
      paperRect(ctx, -150 + i * 110, -48, 84, 34, shadeOf('#8a6b4a', -0.08), v.seed + 113 + i, 0.5, {
        shadow: 0.1,
        edge: 1.1,
      });
    }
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
    const size = Math.max(7, 13 * (r.w / 92));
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

/** The sign over the street door, drawn in the building's own local units. */
export function drawShopSign(ctx: CanvasRenderingContext2D, kind: ShopKind, w: number, h: number, seed: number): void {
  const def = SHOPS[kind];
  const bw = Math.min(w - 22, 150);
  paperRect(ctx, -bw / 2, -h - 74, bw, 30, PAL.cream, seed + 300, 1, { shadow: 0.26 });
  paperText(ctx, def.sign, 0, -h - 52, 13, PAL.black, { align: 'center', shadow: 0.16, stroke: null });
  // A little awning stripe, in the shop's own colour.
  paperRect(ctx, -bw / 2, -h - 44, bw, 6, def.rug, seed + 301, 0.4, { shadow: 0.14, stroke: null });
}

/** Where the door on a building's facade is, in world units. */
export function doorOf(b: { x: number; z: number; w: number; face: number }): { x: number; z: number } {
  const d = b.w * 0.5 + 46;
  return { x: b.x + Math.sin(b.face) * d, z: b.z + Math.cos(b.face) * d };
}

/** The eye height the room is framed from, so the door apron matches outside. */
export const INTERIOR_EYE = EYE;
