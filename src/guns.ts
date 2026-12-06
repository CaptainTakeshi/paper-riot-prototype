// The gun in your hands, drawn the way the rest of Sweatport is drawn: flat
// paper cut-outs with a torn edge, seen from the side and tilted up toward the
// crosshair. Every weapon has its own silhouette, because a paper Glock and a
// paper double-barrel should not be the same rectangle with a different colour.
//
// Local space for a gun: the muzzle points down -X, the grip runs down +Y from
// the trigger, and everything is in pixels at 1280x720. The whole cut-out is
// then tilted and parked in the bottom right of the frame.
import { PAL, VIEW_H, VIEW_W } from './config';
import { paper, paperEllipse, paperRect, shade, wobble } from './paper';

export interface GunState {
  /** Which weapon is in hand: the ItemDef id. */
  kind: string;
  swayX: number;
  swayY: number;
  recoil: number;
  flash: number;
  bob: number;
  reload: number;
  /** The player's shirt, so the sleeves match the doll. */
  shirt: string;
  /** Slide colour of the equipped weapon. */
  tone: string;
}

/** Where the hands go, and where the round comes out, in gun-local space. */
interface Shape {
  muzzle: [number, number];
  /** Front hand on the handguard, for the long guns. */
  fore?: [number, number];
}

const STEEL_DARK = '#22262b';
const MUZZLE = '#2b2724';
const WOOD = '#8a5b3a';
const WOOD_DARK = '#6b4529';
const GLOVE = '#2b2724';

interface Steel {
  steel: string;
  top: string;
  dark: string;
}

function steels(tone: string): Steel {
  return { steel: tone, top: shade(tone, 0.24), dark: shade(tone, -0.34) };
}

// ---------------------------------------------------------------------------
// Slides, barrels and furniture
// ---------------------------------------------------------------------------

/** A box of metal with a lighter top facet, so the cut-out reads as solid. */
function block(
  ctx: CanvasRenderingContext2D,
  s: Steel,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  facet = 0.32,
): void {
  paperRect(ctx, x, y, w, h, s.steel, seed, 0.9, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, x, y, w, Math.max(5, h * facet), s.top, seed + 1, 0.6, {
    shadow: 0,
    stroke: null,
  });
}

/** Vertical cuts on a slide, the way serrations catch the light. */
function serrations(
  ctx: CanvasRenderingContext2D,
  s: Steel,
  x: number,
  y: number,
  n: number,
  h: number,
): void {
  ctx.strokeStyle = s.dark;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.moveTo(x + i * 9, y + 3);
    ctx.lineTo(x + i * 9 + 5, y + h - 3);
    ctx.stroke();
  }
}

/** The trigger and its guard, which every gun here has somewhere behind the barrel. */
function trigger(ctx: CanvasRenderingContext2D, cx: number, cy: number, r = 26): void {
  ctx.strokeStyle = MUZZLE;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -0.16, Math.PI * 0.98);
  ctx.stroke();
  paperRect(ctx, cx - 4, cy - r * 0.55, 8, r * 0.7, MUZZLE, 343, 0.5, {
    shadow: 0,
    edge: 1,
  });
}

// ---------------------------------------------------------------------------
// One builder per weapon
// ---------------------------------------------------------------------------

/** Glock-ish: squared slide, polymer frame, grip raked back. */
function buildPistol(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  block(ctx, s, -158, -80, 174, 40, 410);
  paperRect(ctx, -168, -76, 16, 32, s.dark, 411, 0.6, { shadow: 0.2, edge: 1 });
  serrations(ctx, s, -26, -76, 5, 32);
  paperRect(ctx, -152, -92, 12, 13, s.dark, 412, 0.5, { shadow: 0.1, edge: 1 });
  paperRect(ctx, 2, -92, 14, 13, s.dark, 413, 0.5, { shadow: 0.1, edge: 1 });
  // frame under the slide, then the grip down and back
  paperRect(ctx, -120, -44, 132, 14, s.dark, 414, 0.7, { shadow: 0.18, edge: 1 });
  paper(
    ctx,
    wobble([[6, -44], [42, -44], [64, 108], [20, 116]], 1, 415),
    s.dark,
    { shadow: 0.24 },
  );
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = s.top;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20 + i * 3, 6 + i * 30);
    ctx.lineTo(44 + i * 2, 1 + i * 30);
    ctx.stroke();
  }
  trigger(ctx, 10, -18, 24);
  return { muzzle: [-168, -62] };
}

/** Six-shot revolver: cylinder, ribbed barrel, swept wooden grip. */
function buildRevolver(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  paperRect(ctx, -196, -66, 136, 22, s.steel, 420, 0.9, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, -196, -70, 136, 7, s.top, 421, 0.6, { shadow: 0, stroke: null });
  paperRect(ctx, -186, -44, 108, 9, s.dark, 422, 0.6, { shadow: 0.16, edge: 1 });
  // frame and the cylinder it hinges on
  block(ctx, s, -66, -78, 86, 44, 423);
  paperRect(ctx, -62, -84, 62, 58, s.dark, 424, 0.8, { shadow: 0.24, edge: 1.4 });
  for (let i = 0; i < 3; i++) {
    paperEllipse(ctx, -50 + i * 17, -56, 6, 8, '#4b5158', 425 + i, 0.4, 12, {
      shadow: 0,
      stroke: MUZZLE,
      edge: 1,
    });
  }
  paper(ctx, [[-4, -84], [14, -104], [20, -84]], s.steel, { shadow: 0.18, edge: 1 });
  // wooden grip, swept back like a plough handle
  paper(ctx, wobble([[10, -40], [48, -44], [70, 104], [26, 114]], 1.2, 429), WOOD, {
    shadow: 0.26,
  });
  paperRect(ctx, 14, -40, 34, 10, WOOD_DARK, 430, 0.5, { shadow: 0, edge: 1 });
  trigger(ctx, 12, -20, 25);
  return { muzzle: [-196, -58] };
}

/** Uzi-ish machine pistol: boxy body, magazine through the grip, wire stock. */
function buildUzi(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  block(ctx, s, -94, -88, 142, 48, 440);
  paperRect(ctx, -162, -76, 74, 17, s.dark, 441, 0.7, { shadow: 0.22, edge: 1 });
  paperRect(ctx, -170, -82, 12, 28, s.dark, 442, 0.5, { shadow: 0.16, edge: 1 });
  // Magazine doubling as the grip. It is kept a shade lighter than the receiver
  // so the black glove wrapped round it still reads as a hand.
  paperRect(ctx, 4, -42, 46, 152, shade(s.dark, 0.4), 443, 0.8, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, 10, -34, 34, 136, shade(s.dark, 0.18), 444, 0.6, {
    shadow: 0,
    stroke: null,
  });
  trigger(ctx, 48, -18, 22);
  // stock folded along the receiver, the way an Uzi lives in a glovebox
  paperRect(ctx, 42, -96, 84, 10, s.dark, 445, 0.4, { shadow: 0.14, stroke: null });
  paperRect(ctx, 118, -96, 10, 26, s.dark, 447, 0.4, { shadow: 0.14, stroke: null });
  serrations(ctx, s, 20, -84, 4, 38);
  return { muzzle: [-170, -66] };
}

/** MP5-ish: tube receiver, curved magazine, slim stock. */
function buildSmg(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  block(ctx, s, -120, -86, 152, 44, 450);
  paperRect(ctx, -198, -74, 82, 17, s.dark, 451, 0.7, { shadow: 0.22, edge: 1 });
  paperRect(ctx, -204, -80, 10, 28, s.dark, 452, 0.5, { shadow: 0.16, edge: 1 });
  // handguard with cooling slots
  paperRect(ctx, -176, -82, 66, 36, s.dark, 453, 0.8, { shadow: 0.22, edge: 1.2 });
  for (let i = 0; i < 3; i++) {
    paperRect(ctx, -168 + i * 19, -74, 10, 20, MUZZLE, 454 + i, 0.4, {
      shadow: 0,
      stroke: null,
    });
  }
  // banana magazine, ahead of the grip as it is on the real thing
  paper(
    ctx,
    wobble([[-66, -44], [-16, -44], [-26, 96], [-62, 86]], 1, 458),
    s.dark,
    { shadow: 0.26 },
  );
  paperRect(ctx, -60, -40, 40, 10, s.top, 459, 0.4, { shadow: 0, stroke: null });
  paperRect(ctx, 34, -80, 104, 20, s.steel, 460, 0.7, { shadow: 0.22, edge: 1 });
  paperRect(ctx, 132, -88, 13, 46, s.dark, 461, 0.5, { shadow: 0.2, edge: 1 });
  trigger(ctx, 14, -18, 24);
  paperRect(ctx, -152, -96, 28, 11, s.dark, 462, 0.4, { shadow: 0.1, edge: 1 });
  return { muzzle: [-204, -66], fore: [-136, -6] };
}

/** Pump shotgun: long barrel over a tube, wooden forend and stock. */
function buildShotgun(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  paperRect(ctx, -300, -74, 262, 17, s.steel, 470, 0.9, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, -300, -78, 262, 6, s.top, 471, 0.6, { shadow: 0, stroke: null });
  paperRect(ctx, -268, -54, 212, 15, s.dark, 472, 0.6, { shadow: 0.2, edge: 1 });
  paperRect(ctx, -300, -84, 10, 10, s.dark, 473, 0.4, { shadow: 0.1, edge: 1 });
  // the pump
  paperRect(ctx, -246, -64, 86, 42, WOOD, 474, 1.1, { shadow: 0.26, edge: 1.4 });
  for (let i = 0; i < 4; i++) {
    paperRect(ctx, -238 + i * 19, -58, 7, 30, WOOD_DARK, 475 + i, 0.4, {
      shadow: 0,
      stroke: null,
    });
  }
  // receiver and ejection port
  block(ctx, s, -64, -86, 100, 46, 479);
  paperRect(ctx, -48, -72, 46, 16, MUZZLE, 480, 0.5, { shadow: 0, edge: 1 });
  // stock
  paper(ctx, wobble([[36, -82], [158, -74], [176, 12], [46, -22]], 1.2, 481), WOOD, {
    shadow: 0.26,
  });
  paperRect(ctx, 160, -78, 14, 88, WOOD_DARK, 482, 0.5, { shadow: 0.2, edge: 1 });
  trigger(ctx, 22, -18, 26);
  return { muzzle: [-300, -66], fore: [-206, -6] };
}

/** Side-by-side double: two barrels, a hinge, and a lot of wood. */
function buildDouble(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  paperRect(ctx, -292, -80, 242, 18, s.steel, 490, 0.9, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, -292, -62, 242, 18, s.steel, 491, 0.9, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, -292, -80, 242, 5, s.top, 492, 0.5, { shadow: 0, stroke: null });
  // muzzle face with both bores showing
  paperRect(ctx, -302, -84, 16, 42, s.dark, 493, 0.6, { shadow: 0.22, edge: 1.2 });
  paperEllipse(ctx, -295, -71, 4, 5, MUZZLE, 494, 0.3, 12, { shadow: 0, stroke: null });
  paperEllipse(ctx, -295, -53, 4, 5, MUZZLE, 495, 0.3, 12, { shadow: 0, stroke: null });
  // forend under the barrels
  paperRect(ctx, -232, -44, 100, 28, WOOD, 496, 1.1, { shadow: 0.24, edge: 1.2 });
  paperRect(ctx, -206, -40, 52, 8, WOOD_DARK, 497, 0.5, { shadow: 0, stroke: null });
  // action, top lever and stock
  block(ctx, s, -76, -86, 94, 48, 498);
  paperRect(ctx, -6, -96, 40, 11, s.dark, 499, 0.4, { shadow: 0.14, edge: 1 });
  paper(ctx, wobble([[14, -84], [140, -76], [158, 10], [24, -22]], 1.2, 500), WOOD, {
    shadow: 0.26,
  });
  paperRect(ctx, 142, -80, 14, 88, WOOD_DARK, 501, 0.5, { shadow: 0.2, edge: 1 });
  trigger(ctx, 6, -20, 26);
  return { muzzle: [-302, -62], fore: [-190, -4] };
}

/** AR-ish: flat-top receiver, vented handguard, curved thirty-round magazine. */
function buildRifle(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  block(ctx, s, -98, -88, 134, 32, 510);
  // rail teeth along the top
  for (let i = 0; i < 7; i++) {
    paperRect(ctx, -92 + i * 18, -96, 10, 9, s.dark, 511 + i, 0.4, {
      shadow: 0,
      stroke: null,
    });
  }
  paperRect(ctx, -214, -84, 120, 28, s.dark, 519, 0.8, { shadow: 0.24, edge: 1.2 });
  for (let i = 0; i < 3; i++) {
    paperRect(ctx, -204 + i * 30, -77, 18, 13, MUZZLE, 520 + i, 0.4, {
      shadow: 0,
      stroke: null,
    });
  }
  paperRect(ctx, -272, -72, 62, 13, s.dark, 524, 0.5, { shadow: 0.18, edge: 1 });
  // front sight tower
  paper(ctx, [[-244, -84], [-232, -110], [-218, -84]], s.dark, { shadow: 0.16, edge: 1 });
  // curved magazine, forward of the trigger where an AR keeps it
  paper(
    ctx,
    wobble([[-76, -44], [-20, -44], [-6, 94], [-70, 84]], 1, 525),
    s.dark,
    { shadow: 0.26 },
  );
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = shade(s.dark, 0.18);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-66 + i * 2, 6 + i * 20);
    ctx.lineTo(-16 + i * 2, 2 + i * 20);
    ctx.stroke();
  }
  // pistol grip and adjustable stock
  paper(ctx, wobble([[8, -42], [42, -42], [56, 92], [18, 100]], 1, 529), s.dark, {
    shadow: 0.24,
  });
  paperRect(ctx, 36, -80, 78, 18, s.steel, 530, 0.6, { shadow: 0.22, edge: 1 });
  paper(ctx, [[112, -86], [152, -88], [152, -34], [114, -42]], s.dark, {
    shadow: 0.22,
    edge: 1.2,
  });
  trigger(ctx, 16, -18, 24);
  return { muzzle: [-272, -66], fore: [-170, -6] };
}

/** Lever action: octagonal barrel, tube magazine, and the loop. */
function buildLever(ctx: CanvasRenderingContext2D, s: Steel): Shape {
  paperRect(ctx, -296, -70, 240, 19, s.steel, 540, 0.9, { shadow: 0.26, edge: 1.2 });
  paperRect(ctx, -296, -74, 240, 7, s.top, 541, 0.5, { shadow: 0, stroke: null });
  paperRect(ctx, -266, -51, 208, 13, s.dark, 542, 0.6, { shadow: 0.18, edge: 1 });
  paperRect(ctx, -296, -82, 10, 12, s.dark, 543, 0.4, { shadow: 0.1, edge: 1 });
  block(ctx, s, -78, -82, 96, 44, 544);
  // hammer cocked at the rear
  paper(ctx, [[6, -82], [22, -104], [30, -82]], s.steel, { shadow: 0.18, edge: 1 });
  // the lever loop, which is the whole point
  ctx.strokeStyle = s.dark;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(14, -6, 34, 0.35, Math.PI * 1.25);
  ctx.stroke();
  paper(ctx, wobble([[24, -82], [150, -66], [168, 16], [34, -24]], 1.2, 548), WOOD, {
    shadow: 0.26,
  });
  paperRect(ctx, 152, -70, 14, 84, WOOD_DARK, 549, 0.5, { shadow: 0.2, edge: 1 });
  trigger(ctx, 8, -26, 20);
  return { muzzle: [-296, -62], fore: [-208, -6] };
}

const BUILDERS: Record<string, (ctx: CanvasRenderingContext2D, s: Steel) => Shape> = {
  pistol: buildPistol,
  revolver: buildRevolver,
  uzi: buildUzi,
  smg: buildSmg,
  shotgun: buildShotgun,
  double: buildDouble,
  rifle: buildRifle,
  lever: buildLever,
};

// ---------------------------------------------------------------------------
// Hands, sleeves and the flash
// ---------------------------------------------------------------------------

/** A gloved hand wrapped round the furniture, the way the whole town wears them. */
function hand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  seed: number,
  thumb: boolean,
): void {
  paperEllipse(ctx, x, y, 29, 24, GLOVE, seed, 1.1, 16, {
    shadow: 0.22,
    stroke: PAL.black,
    edge: 2.6,
  });
  ctx.strokeStyle = shade(GLOVE, 0.42);
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 13 + i * 13);
    ctx.lineTo(x + 24, y - 17 + i * 13);
    ctx.stroke();
  }
  if (thumb) {
    paperEllipse(ctx, x + 6, y - 24, 13, 9, shade(GLOVE, 0.14), seed + 3, 0.6, 12, {
      shadow: 0,
      stroke: PAL.black,
      edge: 1.8,
    });
  }
}

/** A torn star for the muzzle flash, cut from the same sheet as everything else. */
function flash(ctx: CanvasRenderingContext2D, x: number, y: number, f: number, seed: number): void {
  const spikes = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 + 0.3;
    const r = i % 2 ? (26 * f + 6) * 0.4 : 46 * f + 12;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  paper(ctx, pts, '#fbe08a', { shadow: 0.2, edge: 2 });
  paper(ctx, pts.map(([px, py]) => [x + (px - x) * 0.55, y + (py - y) * 0.55] as [number, number]), PAL.paper, {
    shadow: 0,
    edge: 1.4,
  });
  void seed;
}

// ---------------------------------------------------------------------------
// The viewmodel
// ---------------------------------------------------------------------------

export function drawGun(ctx: CanvasRenderingContext2D, g: GunState): void {
  const s = steels(g.tone);
  const build = BUILDERS[g.kind] ?? buildPistol;

  // Parked high enough that the grip and the hand on it clear the bottom edge,
  // even for the guns that hang a magazine under them.
  const ax = VIEW_W * 0.78 + g.swayX;
  const ay = VIEW_H * 0.86 + g.swayY + g.bob;

  // Sleeves first, in screen space: the arms enter from the bottom right corner
  // the way they do in any first-person view. A long gun gets a second arm on
  // the handguard; a pistol is a one-handed grip, so it gets one.
  const twoHanded = ['smg', 'shotgun', 'double', 'rifle', 'lever'].includes(g.kind);
  ctx.save();
  ctx.translate(ax + 30, ay + 34);
  ctx.rotate(-0.5);
  paperRect(ctx, -54, 0, 118, 520, shade(g.shirt, -0.06), 330, 1.6, { shadow: 0.24 });
  if (twoHanded) {
    paperRect(ctx, -244, 10, 104, 500, shade(g.shirt, -0.22), 331, 1.6, { shadow: 0.2 });
  }
  ctx.restore();

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(0.42 + g.recoil * 0.1);
  ctx.scale(0.85, 0.85);
  // Recoil drives the gun back along its own barrel, toward the shoulder.
  ctx.translate(g.recoil * 16, 0);
  // The reload dip takes the gun down out of the way, not off the bottom of the
  // screen, so the magazine you are swapping stays visible.
  if (g.reload > 0) ctx.translate(0, Math.sin(g.reload * Math.PI) * 96);

  const shape = build(ctx, s);
  hand(ctx, 30, 30, 350, true);
  if (shape.fore) hand(ctx, shape.fore[0], shape.fore[1], 355, false);
  if (g.flash > 0) flash(ctx, shape.muzzle[0], shape.muzzle[1], g.flash, 321);

  ctx.restore();
}
