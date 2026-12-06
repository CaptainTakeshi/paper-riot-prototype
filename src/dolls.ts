import type { Look } from './entities';

/**
 * The two characters off the reference sheet, drawn the way the sheet is drawn:
 * smooth flat shapes, no ink outline, no drop shadow, colours meeting edge to
 * edge. Same-colour pieces are drawn without strokes so they merge into one
 * silhouette. Doll units: origin between the feet, y negative upwards.
 */

export interface DollPose {
  swing: number;
  air: number;
  headAng: number;
  shout: boolean;
  seed: number;
  /** 0 = feet planted, 1 = full stride. Eased by the caller so a stop lands. */
  gait?: number;
}

const CREAM = '#f1ece0';
const SNEAKER = '#24262a';
const LENS = 'rgba(120,32,44,0.1)';
const FRAME = '#3d1519';

const SHOULDER_Y = -74;
const HIP_Y = -52;

/** Catmull-Rom through the points, as a closed smooth path. */
function closedSmooth(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  const n = pts.length;
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6,
      p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6,
      p2[1] - (p3[1] - p1[1]) / 6,
      p2[0],
      p2[1],
    );
  }
  ctx.closePath();
}

function fill(ctx: CanvasRenderingContext2D, colour: string, pts: [number, number][]): void {
  ctx.beginPath();
  closedSmooth(ctx, pts);
  ctx.fillStyle = colour;
  ctx.fill();
}

function oval(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colour: string,
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}

function line(
  ctx: CanvasRenderingContext2D,
  path: (c: CanvasRenderingContext2D) => void,
  colour: string,
  width: number,
): void {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  path(ctx);
  ctx.stroke();
  ctx.restore();
}

/** Fine detail only pays for itself when the doll is big on screen. */
function detailed(ctx: CanvasRenderingContext2D): boolean {
  return Math.abs(ctx.getTransform().a) * 120 >= 64;
}

const SPRITE_H = 128;
const SPRITE = { sx: 58, sy: 44, sw: 866, sh: 2048, iw: 984, ih: 2137 };

let female: HTMLImageElement | null = null;
if (typeof Image !== 'undefined') {
  const img = new Image();
  img.onload = () => {
    female = img;
  };
  // Resolved against the page, not the site root, so the same build works from a
  // github.io/repo/ subpath and from a folder opened off the disk.
  img.src = new URL('characters/female.png', document.baseURI).href;
}

/**
 * The sheet is 2137 px tall and can be drawn a hundred pixels high in the
 * street, so it is resampled once into two mip levels instead of every frame.
 * Quality matters here: a single 5x minification makes her edges mush.
 */
const MIP_HEIGHTS = [275, 550, 1100];
const mipCache = new Map<number, HTMLCanvasElement>();

/** The smallest level that still covers the pixels she is about to occupy. */
function mipFor(needPx: number): HTMLCanvasElement | null {
  const img = female;
  if (!img || !img.complete || !img.naturalWidth) return null;
  const h = MIP_HEIGHTS.find((m) => m >= needPx) ?? MIP_HEIGHTS[MIP_HEIGHTS.length - 1];
  const hit = mipCache.get(h);
  if (hit) return hit;
  const s = h / SPRITE.sh;
  const c = document.createElement('canvas');
  c.width = Math.round(SPRITE.sw * s);
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  const kx = img.naturalWidth / SPRITE.iw;
  const ky = img.naturalHeight / SPRITE.ih;
  g.drawImage(
    img,
    SPRITE.sx * kx,
    SPRITE.sy * ky,
    SPRITE.sw * kx,
    SPRITE.sh * ky,
    0,
    0,
    c.width,
    c.height,
  );
  mipCache.set(h, c);
  return c;
}

/** Where her legs are cut, in sheet pixels. Measured off the art, never typed. */
interface LegCuts {
  /** The skirt hem: everything below is legs. */
  hemY: number;
  /** The body crop stops here, a little under the hem, so the joint is hidden. */
  legTop: number;
  /** The seam between the two legs. */
  splitX: number;
  leftX: number;
  rightX: number;
}

let legCuts: LegCuts | null = null;
let cutsTried = false;

/**
 * Finds the hem, the seam and a pivot inside each leg by reading the alpha of
 * the smallest mip, so a replacement sheet with different proportions is cut in
 * the right places instead of tearing along yesterday's coordinates. One pass
 * over the pixels records each row's width, its first and last solid column and
 * its widest gap; choosing the four numbers after that is all lookups.
 */
function measureCuts(): LegCuts | null {
  const mip = mipFor(MIP_HEIGHTS[0]);
  const g = mip?.getContext('2d');
  if (!mip || !g) return null;
  const H = mip.height;
  const W = mip.width;
  const px = g.getImageData(0, 0, W, H).data;
  const rowW = new Int32Array(H);
  const rowGap = new Int32Array(H);
  const first = new Int32Array(H).fill(-1);
  const last = new Int32Array(H).fill(-1);
  for (let y = 0; y < H; y++) {
    let run = -1;
    for (let x = 0; x <= W; x++) {
      const solid = x < W && px[(y * W + x) * 4 + 3] > 24;
      if (solid && run < 0) run = x;
      if (solid || run < 0) continue;
      rowW[y] += x - run;
      if (first[y] < 0) first[y] = run;
      if (last[y] >= 0) rowGap[y] = Math.max(rowGap[y], x - last[y] - 1);
      last[y] = x - 1;
      run = -1;
    }
  }

  // Her feet: the lowest row where the silhouette is split by a real gap. No
  // such row and the sheet has no pair of legs to step with.
  let footRow = -1;
  for (let y = H - 2; y > H * 0.5 && footRow < 0; y--) {
    if (rowGap[y] > W * 0.012) footRow = y;
  }
  if (footRow < 0) return null;

  // Her hem: the lowest row that is still clearly wider than the legs. The
  // boots sit below this search, and the hands beside her skirt are part of
  // what makes those rows wide, which is fine: the skirt is the body.
  const legW = (rowW[footRow - 8] + rowW[footRow - 16] + rowW[footRow - 24]) / 3;
  let hemRow = -1;
  for (let y = footRow - 24; y > H * 0.35; y--) {
    if (rowW[y] > legW * 1.3) {
      hemRow = y;
      break;
    }
  }
  if (hemRow < 0) return null;
  const legRow = Math.round(hemRow + (footRow - hemRow) * 0.15);
  if (last[legRow] <= first[legRow]) return null;

  // Down there the row is legs and nothing else, so its middle is the seam and
  // the middle of each side is a pivot inside that leg.
  const seam = (first[legRow] + last[legRow]) / 2;
  const k = SPRITE.sh / H; // sheet px per mip px
  return {
    hemY: hemRow * k,
    legTop: (hemRow - H * 0.022) * k,
    splitX: seam * k,
    leftX: ((first[legRow] + seam) / 2) * k,
    rightX: ((seam + last[legRow]) / 2) * k,
  };
}

function cutsFor(): LegCuts | null {
  // One attempt, and only once the sheet is actually decoded, so an early call
  // cannot latch a failure; after that she is drawn whole rather than guessing.
  if (!legCuts && !cutsTried) {
    const img = female;
    if (!img || !img.complete || !img.naturalWidth) return null;
    cutsTried = true;
    legCuts = measureCuts();
  }
  return legCuts;
}

function slice(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  px: number,
  py: number,
  ang: number,
  dy = 0,
): void {
  ctx.save();
  ctx.translate(px, py + dy);
  ctx.rotate(ang);
  ctx.drawImage(img, sx, sy, sw, sh, sx - px, sy - py, sw, sh);
  ctx.restore();
}

/**
 * Seen from behind, the one sheet of her we have still shows her face, so the
 * shot is darkened instead: the front reads as the shaded side of the cutout
 * and she stops looking at you while she runs away.
 */
const BACK_FILTER = 'brightness(0.58) saturate(0.6)';

function drawFemaleSprite(
  ctx: CanvasRenderingContext2D,
  tint: string | null,
  back: boolean,
  a: DollPose,
): boolean {
  const sc = Math.abs(ctx.getTransform().a) || 1;
  const mip = mipFor(SPRITE_H * sc);
  if (!mip) return false;
  const mw = mip.width;
  const mh = mip.height;
  const k = SPRITE_H / mh; // doll units per mip pixel
  const u = (v: number) => (v * mh) / SPRITE.sh;

  // Seen from the front, a leg swinging on a hip reads as skating. She steps
  // instead: the leg lifts, swings out a touch, and comes down again.
  const gait = Math.max(0, Math.min(1, a.gait ?? 1));
  const step = Math.max(-1, Math.min(1, a.swing / 0.55)) * gait;
  const lift = mh * 0.028;
  const leftUp = Math.max(0, step);
  const rightUp = Math.max(0, -step);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  if (tint) ctx.filter = 'brightness(1.8) saturate(0.55)';
  else if (back) ctx.filter = BACK_FILTER;
  ctx.scale(k, k);
  ctx.translate(-mw / 2, -mh);
  // a whisper of body movement: the planted foot must stay on the ground
  ctx.translate(0, -Math.abs(step) * mh * 0.002);
  ctx.rotate(step * 0.012);

  const cut = cutsFor();
  if (!cut) {
    // No measurable legs on this sheet, so draw her whole rather than guess.
    ctx.drawImage(mip, 0, 0, mw, mh, 0, 0, mw, mh);
    ctx.restore();
    return true;
  }
  const hem = u(cut.hemY);
  const top = u(cut.legTop);
  const split = u(cut.splitX);
  const lx = u(cut.leftX);
  const rx = u(cut.rightX);
  const legH = mh - top;
  // feet first, then her body dropped over the hip joint
  slice(ctx, mip, split, top, mw - split, legH, rx, hem, 0.1 * rightUp, -lift * rightUp);
  slice(ctx, mip, 0, top, split, legH, lx, hem, -0.1 * leftUp, -lift * leftUp);
  ctx.drawImage(mip, 0, 0, mw, hem, 0, 0, mw, hem);
  ctx.restore();
  return true;
}

export function drawCurlsDoll(
  ctx: CanvasRenderingContext2D,
  look: Look,
  tint: string | null,
  back: boolean,
  a: DollPose,
): void {
  if (drawFemaleSprite(ctx, tint, back, a)) return;

  // Until the sheet has decoded, a plain silhouette keeps her from vanishing.
  fill(ctx, tint ?? look.shirt, [
    [-9.5, -74],
    [9.5, -74],
    [8.5, -58],
    [-8.5, -58],
  ]);
  oval(ctx, 0, -88, 9, 11, tint ?? look.skin);
}

// ---------------------------------------------------------------------------
// Him
// ---------------------------------------------------------------------------

function hisLeg(ctx: CanvasRenderingContext2D, x: number, pants: string, swing: number): void {
  ctx.save();
  ctx.translate(x, HIP_Y);
  ctx.rotate(swing);
  fill(ctx, pants, [
    [-5.6, 0],
    [-6.6, 16],
    [-5.8, 32],
    [-5.2, 44],
    [5.2, 44],
    [5.8, 32],
    [6.6, 16],
    [5.6, 0],
  ]);
  if (detailed(ctx)) {
    line(
      ctx,
      (c) => {
        c.moveTo(-3.8, 13);
        c.quadraticCurveTo(0, 16.4, 3.8, 12.6);
        c.moveTo(-4, 27);
        c.quadraticCurveTo(0.4, 30.4, 4, 26.4);
      },
      'rgba(0,0,0,0.16)',
      1.1,
    );
  }
  ctx.restore();
}

function hisShoe(ctx: CanvasRenderingContext2D, x: number, swing: number, fine: boolean): void {
  ctx.save();
  ctx.translate(x, HIP_Y);
  ctx.rotate(swing);
  fill(ctx, SNEAKER, [
    [-5.2, 42],
    [-5.8, 47.4],
    [-4.2, 50],
    [2.2, 50.4],
    [6.8, 48.8],
    [7.2, 46.2],
    [3.0, 44.2],
  ]);
  fill(ctx, CREAM, [
    [-5.8, 46],
    [7.2, 45],
    [7.2, 43.4],
    [-5.8, 44.6],
  ]);
  if (fine) {
    line(
      ctx,
      (c) => {
        c.moveTo(-1.2, 48);
        c.lineTo(5.2, 47.2);
      },
      CREAM,
      1.2,
    );
  }
  ctx.restore();
}

function hisArm(
  ctx: CanvasRenderingContext2D,
  x: number,
  ang: number,
  jacket: string,
  skin: string,
  fine: boolean,
  side: number,
): void {
  ctx.save();
  ctx.translate(x, -94);
  ctx.rotate(ang);
  fill(ctx, jacket, [
    [-5.6, 0],
    [-5.4, 16],
    [-4.6, 32],
    [-4.8, 38],
    [4.8, 38],
    [4.6, 32],
    [5.4, 16],
    [5.6, 0],
  ]);
  if (fine) {
    line(
      ctx,
      (c) => {
        c.moveTo(side * 4.6, 3);
        c.lineTo(side * 4.0, 35);
        c.moveTo(side * 2.6, 3);
        c.lineTo(side * 2.2, 36);
      },
      CREAM,
      1.2,
    );
  }
  oval(ctx, 0, 39.4, 3.1, 3.7, skin);
  ctx.restore();
}

function hisFace(
  ctx: CanvasRenderingContext2D,
  skin: string,
  hy: number,
  shout: boolean,
  fine: boolean,
): void {
  // the opening set into the mask
  oval(ctx, 0, hy + 4, 10.2, 8, skin);
  for (const s of [-1, 1]) {
    const x = s * 4.9;
    oval(ctx, x, hy + 1.4, 4.6, 2.9, '#fbf7ee');
    // the lid sits heavy over the top half
    ctx.beginPath();
    ctx.ellipse(x, hy - 0.6, 4.7, 2.4, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = skin;
    ctx.fill();
    oval(ctx, x + 0.5, hy + 2, 1.35, 1.25, '#241a1a');
    if (fine) {
      // a heavy dark brow, the thing that reads as his face
      line(
        ctx,
        (c) => {
          c.moveTo(x - 4.8, hy - 1.6);
          c.quadraticCurveTo(x, hy - 3.2, x + 4.8, hy - 1.2);
        },
        '#151112',
        1.9,
      );
      line(
        ctx,
        (c) => {
          c.moveTo(x - 4.7, hy - 0.4);
          c.quadraticCurveTo(x, hy - 1.4, x + 4.7, hy - 0.2);
        },
        '#1b1717',
        1.1,
      );
    }
  }
  oval(ctx, 0.3, hy + 3.4, 0.6, 0.65, 'rgba(0,0,0,0.26)');
  if (shout) {
    oval(ctx, 0, hy + 6, 1.9, 2.2, '#3a1a1a');
  } else {
    line(
      ctx,
      (c) => {
        c.moveTo(-2.3, hy + 6.2);
        c.quadraticCurveTo(0, hy + 4.8, 2.3, hy + 6.2);
      },
      '#3a2420',
      1.1,
    );
  }
}

export function drawMaskDoll(
  ctx: CanvasRenderingContext2D,
  look: Look,
  tint: string | null,
  back: boolean,
  a: DollPose,
): void {
  const c = (v: string) => tint ?? v;
  const skin = c(look.skin);
  const mask = c(look.hair);
  const jacket = c(look.shirt);
  const pants = c(look.pants);
  const fine = detailed(ctx);

  const swing = a.swing * 0.3;
  hisLeg(ctx, -6.4, pants, swing);
  hisLeg(ctx, 6.4, pants, -swing);
  hisShoe(ctx, -6.4, swing, fine);
  hisShoe(ctx, 6.4, -swing, fine);

  // body: jacket over the hips
  fill(ctx, jacket, [
    [-15.5, -94],
    [15.5, -94],
    [13.4, -60],
    [12.8, -46],
    [-12.8, -46],
    [-13.4, -60],
  ]);
  // the hood, bunched behind the neck
  fill(ctx, jacket, [
    [-11.4, -95],
    [-7, -101],
    [0, -99],
    [7, -101],
    [11.4, -95],
    [6.4, -90.6],
    [-6.4, -90.6],
  ]);
  if (!back) {
    // the tee, just at the collar, over the closed zip
    fill(ctx, CREAM, [
      [-4, -95],
      [4, -95],
      [3, -86],
      [-3, -86],
    ]);
    if (fine) {
      line(
        ctx,
        (c2) => {
          c2.moveTo(0, -86);
          c2.lineTo(0, -46.6);
        },
        'rgba(0,0,0,0.34)',
        1,
      );
      line(
        ctx,
        (c2) => {
          c2.moveTo(-3.6, -94.6);
          c2.quadraticCurveTo(0, -92.4, 3.6, -94.6);
        },
        '#cfc7b6',
        1.1,
      );
      line(
        ctx,
        (c2) => {
          c2.moveTo(-14.6, -92);
          c2.quadraticCurveTo(-8, -87.6, -4.4, -90.6);
          c2.moveTo(14.6, -92);
          c2.quadraticCurveTo(8, -87.6, 4.4, -90.6);
        },
        'rgba(0,0,0,0.32)',
        1.3,
      );
    }
  }

  hisArm(ctx, -13.6, -a.swing * 0.34 - 0.04, jacket, skin, fine, -1);
  hisArm(ctx, 13.6, a.swing * 0.34 + 0.04, jacket, skin, fine, 1);

  const hy = -38;
  ctx.save();
  ctx.translate(0, -74);
  ctx.rotate(a.headAng);
  oval(ctx, 0, hy + 16, 3.6, 8.4, skin);
  oval(ctx, 0, hy, 12.6, 15.4, mask);
  if (back) {
    line(
      ctx,
      (c2) => {
        c2.moveTo(0, hy - 8);
        c2.lineTo(0, hy + 8);
      },
      'rgba(0,0,0,0.4)',
      1.1,
    );
  } else {
    hisFace(ctx, skin, hy, a.shout, fine);
    if (fine) {
      line(
        ctx,
        (c2) => {
          c2.moveTo(0, hy - 15);
          c2.lineTo(0, hy - 9.6);
        },
        'rgba(0,0,0,0.36)',
        1.1,
      );
      line(
        ctx,
        (c2) => {
          c2.moveTo(-9, hy + 11.4);
          c2.quadraticCurveTo(0, hy + 14, 9, hy + 11.4);
        },
        'rgba(0,0,0,0.26)',
        1.1,
      );
    }
  }
  ctx.restore();
}

/** The head alone, for the flying-debris path. */
export function drawDollHead(
  ctx: CanvasRenderingContext2D,
  look: Look,
  kind: 4 | 5,
): void {
  if (kind === 4) {
    const img = female;
    if (img && img.complete && img.naturalWidth) {
      // just her head, cropped off the top of the sprite
      const kx = img.naturalWidth / SPRITE.iw;
      const ky = img.naturalHeight / SPRITE.ih;
      const sx = 250 * kx;
      const sy = 44 * ky;
      const sw = 480 * kx;
      const sh = 556 * ky;
      const h = 26;
      const w = (sw / sh) * h;
      ctx.drawImage(img, sx, sy, sw, sh, -w / 2, -h, w, h);
      return;
    }
    // before the sheet decodes, a plain head keeps the gib from vanishing
    oval(ctx, 0, 0, 9, 11, look.skin);
    return;
  }
  oval(ctx, 0, 0, 12.6, 15.4, look.hair);
  oval(ctx, 0, 0, 7.6, 5.6, look.skin);
}
