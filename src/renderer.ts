import { EYE, FOCAL, HORIZON, PAL, VIEW_H, VIEW_W } from './config';
import { Sky, mixHex, withAlpha } from './daylight';
import { hash, makeGrain, paper, paperEllipse, paperRect, wobble, trace, type Pt } from './paper';

const NEAR = 16;
const GROUND_CLAMP = 26;

export interface Cam {
  x: number;
  z: number;
  yaw: number;
  /** How high the lens rides above the paper floor. Defaults to the standing eye. */
  eye?: number;
  /** Look up (+) or down (-), in radians. The set slides instead of rotating. */
  pitch?: number;
}

const eyeOf = (cam: Cam): number => cam.eye ?? EYE;

/**
 * How far the horizon travels at full look up or down, in screen pixels. The
 * world is one flat cut-out sheet, so a tilt is a slide: everything drawn from
 * HORIZON moves together and nothing has to be reprojected.
 */
export const PITCH_SPAN = 200;
/** The angle that slides the set by exactly PITCH_SPAN pixels. */
export const PITCH_LIMIT = Math.atan(PITCH_SPAN / FOCAL);

/** Hold a look angle inside the sheet's travel. */
export function clampPitch(p: number): number {
  return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, p));
}

/** The sheet's travel for this camera: positive is looking up, horizon lower. */
export function pitchPx(cam: Cam): number {
  return Math.tan(clampPitch(cam.pitch ?? 0)) * FOCAL;
}

/**
 * Fill the whole frame, past both edges, so a slid set still covers every row.
 * Whole-picture tints and flashes use this instead of a VIEW_H rect.
 */
export function fillPitched(ctx: CanvasRenderingContext2D): void {
  ctx.fillRect(0, -PITCH_SPAN, VIEW_W, VIEW_H + PITCH_SPAN * 2);
}

/** Rotate a world point into camera space. Forward is +Z at yaw 0. */
export function toCam(cam: Cam, wx: number, wz: number): { dx: number; dz: number } {
  const dxw = wx - cam.x;
  const dzw = wz - cam.z;
  const c = Math.cos(cam.yaw);
  const s = Math.sin(cam.yaw);
  return { dx: c * dxw - s * dzw, dz: s * dxw + c * dzw };
}

export interface Projected {
  x: number;
  y: number;
  s: number;
  dz: number;
}

/**
 * Project a point standing `h` units above the paper floor. This is the whole
 * illusion: scale is FOCAL/dz, so walking forward grows the image and slides
 * it out from the vanishing point.
 */
export function projectAt(cam: Cam, wx: number, wz: number, h: number): Projected | null {
  const { dx, dz } = toCam(cam, wx, wz);
  if (dz < NEAR) return null;
  const sc = FOCAL / dz;
  return { x: VIEW_W * 0.5 + dx * sc, y: HORIZON + (eyeOf(cam) - h) * sc, s: sc, dz };
}

/** Same, but clamped at the floor singularity so quads under your feet still fill. */
export function projectGround(cam: Cam, wx: number, wz: number): Projected {
  const { dx, dz } = toCam(cam, wx, wz);
  const d = Math.max(dz, GROUND_CLAMP);
  const sc = FOCAL / d;
  return { x: VIEW_W * 0.5 + dx * sc, y: HORIZON + eyeOf(cam) * sc, s: sc, dz };
}

export type DrawFn = (ctx: CanvasRenderingContext2D) => void;

/** Painter's algorithm: everything is a flat card sorted back to front. */
export class Scene {
  items: { dz: number; draw: DrawFn }[] = [];

  reset(): void {
    this.items.length = 0;
  }

  add(dz: number, draw: DrawFn): void {
    this.items.push({ dz, draw });
  }

  render(ctx: CanvasRenderingContext2D): void {
    this.items.sort((a, b) => b.dz - a.dz);
    for (const it of this.items) it.draw(ctx);
  }
}

/**
 * Walk the copies of a repeating strip that can reach into the frame. `reach`
 * is how far a piece may stand outside its own tile and still show; every
 * caller here culls piece by piece, so the tiles either side of the view are
 * all it needs - no slack for pieces that can never be seen.
 */
function panTiles(
  yaw: number,
  drift: number,
  tile: number,
  reach: number,
  fn: (offset: number) => void,
): void {
  const shift = drift - (yaw * tile) / (Math.PI * 2);
  const first = Math.floor((-reach - shift) / tile);
  const last = Math.floor((VIEW_W + reach - shift) / tile);
  for (let k = first; k <= last; k++) fn(shift + k * tile);
}

/** The cut edge of a cloud; `paper` cannot shade an rgb() fill itself. */
const CLOUD_INK = '#2f261d';

/** One piece of card, cut in its own coordinates: base at y 0, centred on x 0. */
interface CloudShape {
  half: number;
  cut: Pt[];
  belly: Pt[];
  /** How high the cut stands at each of its points, above the base. */
  top: number[];
  /** Peak lift of the cut, so a caller can tell if it clears the hills. */
  height: number;
}

const SHAPES = new Map<number, CloudShape>();

/**
 * One cumulus cut from card: a flat base and a run of round lobes along the
 * top. The show's weather is flat paper, so a cloud is a single silhouette
 * rather than a pile of ellipses, and its grey belly is a second sheet pasted
 * underneath.
 *
 * The cut depends only on the piece's size and seed, and the bank's layout is
 * fixed, so the geometry is built once and cached; a frame only slides the card
 * across the sky and mixes its colours.
 */
function cloudShape(w: number, h: number, seed: number): CloudShape {
  const hit = SHAPES.get(seed);
  if (hit) return hit;

  const humps = 3 + Math.floor(hash(seed * 1.7) * 3);
  const half = w * 0.5;
  const steps = 32;
  const spread = 1 / humps;

  // The lobes: round bumps, wide enough to overlap. Their heights are summed
  // rather than maxed, so neighbours swell into one puff instead of meeting in
  // the sharp cusp that reads as a mountain peak.
  const lobes: { c: number; rx: number; ry: number }[] = [];
  for (let b = 0; b < humps; b++) {
    lobes.push({
      c: (b + 0.5) * spread + (hash(seed * 2.7 + b * 4.1) - 0.5) * spread * 0.3,
      rx: spread * (0.68 + hash(seed * 2.1 + b) * 0.4),
      ry: h * (0.66 + hash(seed * 3.7 + b * 1.9) * 0.34),
    });
  }
  const lifts: number[] = [];
  let peak = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let lift = 0;
    for (const l of lobes) {
      const d = (t - l.c) / l.rx;
      if (d > -1 && d < 1) lift += l.ry * Math.sqrt(1 - d * d);
    }
    lifts.push(lift);
    if (lift > peak) peak = lift;
  }

  // The underside is the same contour cut again, shorter, in shade and pasted
  // at the base: its edge scallops under every lobe and climbs into the troughs
  // instead of ruling a band across the piece.
  const shade = 0.38 + hash(seed * 4.7) * 0.1;
  const pts: Pt[] = [];
  const belly: Pt[] = [];
  const top: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Semicircular ends: the outer lobes run down into the base on a round
    // shoulder, so the shape never presents a straight-cut edge.
    const shoulder = Math.pow(2 * Math.sqrt(t * (1 - t)), 0.75);
    const lift = (lifts[i] / peak) * h * shoulder;
    const px = -half + w * t;
    pts.push([px, -lift]);
    top.push(lift);
    belly.push([px, -lift * shade]);
  }
  pts.push([half, 0], [-half, 0]);
  belly.push([half, 2], [-half, 2]);

  const shape: CloudShape = { half, cut: wobble(pts, 1.4, seed), belly, top, height: h };
  SHAPES.set(seed, shape);
  return shape;
}

/** One card on the bank: where it sits in the tile and the stock cut for it. */
interface DeckPiece {
  /** Offset within the tile, in px. */
  off: number;
  base: number;
  shape: CloudShape;
  fill: string;
  edge: string;
  under: string;
  underEdge: string;
  shadow: number;
}

/**
 * Pin one piece to the sheet. Card is opaque, so distance is in the stock, not
 * in an alpha: the caller hands in a fill already mixed toward the sky behind
 * it, and a shadow already eased off with the same distance.
 */
function cloud(ctx: CanvasRenderingContext2D, p: DeckPiece, x: number): void {
  const { cut, belly } = p.shape;
  ctx.save();
  ctx.translate(x, p.base);
  paper(ctx, cut, p.fill, { shadow: p.shadow, edge: 1.2, stroke: p.edge });
  trace(ctx, cut);
  ctx.clip();
  paper(ctx, belly, p.under, { shadow: 0, edge: 1, stroke: p.underEdge });
  ctx.restore();
}

/**
 * Clouds live on one repeating bank of sky, so the drift wraps without a seam.
 * The tile is only a little wider than the frame, so most of the bank is on
 * screen at once and the deck does not thin out as the sheet drifts.
 */
const CLOUD_TILE = 1500;
const CLOUD_COUNT = 5;
/** Extra low cloud that rolls in when the squall builds. */
const STORM_COUNT = 3;
/**
 * Where the squall's deck stops being laid. Its fade is 1 - cover, and past
 * this the card is within an 8-bit step of the sky behind it, so it has no ink
 * left to show. A settled clear sky eases toward zero cover without reaching
 * it, so this is what actually ends the low deck - and with it the ridge.
 */
const CLEAR_FADE = 0.995;

/**
 * Slack past a card's cut, either side of the frame: its own wobble and the
 * shadow it casts reach a little further than the silhouette. The bank is
 * panned by the same margin, so the pan can never miss a card the cull keeps.
 */
const EDGE = 8;

/** How fast the bank crosses the sky, px/s: a breeze up to a squall. */
export function cloudDriftSpeed(wind: number): number {
  return 6 + 30 * Math.min(1, wind);
}

/**
 * The deck: a bank of cumulus drifting with the wind, thickening with the
 * squall. The small clouds ride low and far, mixed into the sky; the big ones
 * ride high and are drawn last, so they pass in front of the rest.
 *
 * `drift` is the distance the sheet has travelled, in pixels, not a clock: the
 * caller integrates it, so a change of wind (or a fresh run) never rewinds it.
 */
function drawClouds(
  ctx: CanvasRenderingContext2D,
  yaw: number,
  sky: Sky,
  drift: number,
  cover: number,
): void {
  const deck = layDeck(sky, cover);
  // Only the squall's low deck rides far enough down for the hills to cover it,
  // so with no low deck on the sheet there is nothing to cut and no ridge worth
  // reading.
  const squall = deck.length > CLOUD_COUNT;
  if (squall) readRidge(yaw);

  // A card shows while its centre is within its own half-width of the frame,
  // so the bank needs no more than the widest piece either side of the view.
  let reach = 0;
  for (const p of deck) if (p.shape.half > reach) reach = p.shape.half;

  // They sit on the sheet, so the drift is the same wherever the camera faces.
  panTiles(yaw, drift, CLOUD_TILE, reach + EDGE, (o) => {
    for (const p of deck) {
      const x = o + p.off;
      // A tile is wider than the frame, so a share of these still fall outside
      // it; skipping them is most of the deck's cost.
      if (x + p.shape.half < -EDGE || x - p.shape.half > VIEW_W + EDGE) continue;
      // Behind the hills is not in the frame: a squall's deck spends its whole
      // roll-in there, and none of it is worth drawing.
      if (squall && behindRidge(p, x)) continue;
      cloud(ctx, p, x);
    }
  });
}

/** The bank for this frame. Reused, so a frame allocates nothing here. */
const DECK: DeckPiece[] = [];

/**
 * Lay this frame's cards: the same bank every frame, but cut to the current
 * sky. The bank's layout is fixed, which is why the shapes can be cached.
 */
function layDeck(sky: Sky, cover: number): DeckPiece[] {
  DECK.length = 0;
  // The sky a piece hangs against, read off the backdrop's own gradient.
  const behind = (base: number): string =>
    mixHex(sky.top, sky.bottom, Math.min(1, base / (HORIZON + 8)));

  // The belly of every piece this frame: the stock's ink under its own cloud.
  const under = mixHex(sky.cloud, CLOUD_INK, 0.22);

  const card = (seed: number, w: number, h: number, base: number, off: number, fade: number): void => {
    // Distance fades the whole card, shading and cut edge included. Mixing only
    // the fill out would leave the ink and belly at full strength, so a deck
    // rolling in behind a squall would arrive as a dark outline on clear sky
    // instead of as a piece that is not quite there yet.
    const at = behind(base);
    DECK.push({
      off,
      base,
      shape: cloudShape(w, h, seed),
      fill: mixHex(sky.cloud, at, fade),
      edge: mixHex(mixHex(sky.cloud, CLOUD_INK, 0.3), at, fade),
      under: mixHex(under, at, fade),
      underEdge: mixHex(mixHex(under, CLOUD_INK, 0.26), at, fade),
      shadow: 0.13 * (1 - fade),
    });
  };

  for (let i = 0; i < CLOUD_COUNT; i++) {
    const s = i * 13.7 + 4.3;
    const f = i / (CLOUD_COUNT - 1);
    card(
      s,
      170 + f * 250 + hash(s * 1.9) * 70,
      48 + f * 56 + hash(s * 3.3) * 18,
      250 - f * 110 + hash(s * 7.7) * 40 + cover * 22,
      hash(s * 5.1) * CLOUD_TILE,
      0.62 * (1 - f),
    );
  }

  // A squall brings its own deck in low, sitting on the hills. It rises up out
  // of the horizon as the squall builds, so each card joins the frame from
  // behind the ground line rather than switching on over a clear sky (mixed to
  // the sky's own colour a card is invisible against the sky, but would still
  // blot out the bright clouds it is drawn over). It also stays mixed into the
  // sky until the squall is fully built, so it arrives as weather, not paper.
  const fade = 1 - cover;
  if (fade > CLEAR_FADE) return DECK;
  for (let i = 0; i < STORM_COUNT; i++) {
    const s = i * 21.3 + 91.7;
    card(
      s,
      300 + hash(s * 1.9) * 260,
      70 + hash(s * 3.3) * 40,
      285 + hash(s * 7.7) * 40 + fade * 190,
      hash(s * 5.1) * CLOUD_TILE,
      fade,
    );
  }
  return DECK;
}

/** Pixels per radian on the sky sheet, so the sun pans with the camera. */
const SKY_PAN = 2400 / (Math.PI * 2);

function angDiff(a: number): number {
  let d = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  return d;
}

/** Where an azimuth sits on the painted sheet; weather hangs on the same one. */
export function skyX(yaw: number, az: number): number {
  return VIEW_W * 0.5 + angDiff(az - yaw) * SKY_PAN;
}

/** Where the painted star band starts, and how much sky one band covers. */
const STAR_TOP = HORIZON - 14;
const STAR_SPAN = 330;
const STAR_COUNT = 130;
/** The band's lowest star, its height, and so the altitude of its top edge. */
const STAR_LOW = 0.04;
const STAR_ALTS = 0.94;
const STAR_HIGH = STAR_LOW + STAR_ALTS;
/**
 * The field carries on above the band over the whole travel of a look, so
 * looking up lands on stars rather than bare paper. Same stars per pixel as the
 * band, which is what makes the two read as one sky.
 */
const ABOVE_ALTS = (STAR_TOP + PITCH_SPAN + 12) / STAR_SPAN - STAR_HIGH;
const ABOVE_COUNT = Math.round((STAR_COUNT * ABOVE_ALTS) / STAR_ALTS);

/** Paper stars, stuck to the same sheet the sun travels across. */
function drawStars(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky, t: number): void {
  if (sky.stars < 0.02) return;
  ctx.save();
  ctx.fillStyle = '#f7f2e6';
  const twinkle = Math.floor(t * 3);
  const star = (x: number, y: number, r: number, a: number): void => {
    ctx.globalAlpha = sky.stars * a;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // The band: fullest at its top edge, thinning toward the hills.
  for (let i = 0; i < STAR_COUNT; i++) {
    const x = skyX(yaw, hash(i * 1.7 + 2.1) * Math.PI * 2);
    if (x < -12 || x > VIEW_W + 12) continue;
    const alt = STAR_LOW + hash(i * 9.3 + 5.7) * STAR_ALTS;
    const tw = 0.4 + hash(i * 3.3 + twinkle) * 0.6;
    star(x, STAR_TOP - alt * STAR_SPAN, 1.1 + hash(i * 5.1 + 1.3) * 2.2, tw * (0.3 + alt * 0.7));
  }

  // The same field over the top of the frame, picking up exactly where the band
  // ends, which is what a full look up now shows instead of flat paper.
  for (let i = 0; i < ABOVE_COUNT; i++) {
    const x = skyX(yaw, hash(i * 1.7 + 6.3) * Math.PI * 2);
    if (x < -12 || x > VIEW_W + 12) continue;
    const alt = STAR_HIGH + hash(i * 9.3 + 8.9) * ABOVE_ALTS;
    const tw = 0.4 + hash(i * 3.3 + 7.7 + twinkle) * 0.6;
    star(x, STAR_TOP - alt * STAR_SPAN, 1.1 + hash(i * 5.1 + 3.7) * 2.2, tw);
  }
  ctx.restore();
}

let grainLayer: HTMLCanvasElement | null = null;

/**
 * Construction paper over the finished sheet: tone and tooth, eased off as
 * night falls so dusk is no grainier than noon. Full-screen panels sit on
 * bright stock where texture costs legibility, so they get a lighter pass.
 *
 * The grain is one sheet, not a swatch to re-wrap over every pixel of the
 * frame: it is laid out once into a frame-sized image and stamped, which the
 * canvas blends in a single pass.
 */
export function drawPaperTexture(ctx: CanvasRenderingContext2D, night: number, ui: boolean): void {
  if (!grainLayer) {
    const sheet = document.createElement('canvas');
    sheet.width = VIEW_W;
    sheet.height = VIEW_H;
    const g = sheet.getContext('2d');
    const pat = g?.createPattern(makeGrain(), 'repeat');
    if (!g || !pat) {
      // Keep the blank sheet: stamping it blends nothing, which is the same as
      // no grain, and a null cache would build a frame-sized canvas every frame.
      grainLayer = sheet;
      return;
    }
    g.fillStyle = pat;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    grainLayer = sheet;
  }
  // Overlay bites hardest in the middle of the tone range, so the texture is
  // eased off as night falls to keep dusk no grainier than noon.
  const a = Math.min(0.68, Math.max(0.18, 0.68 - 0.6 * night));
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = ui ? a * 0.65 : a;
  ctx.drawImage(grainLayer, 0, 0);
  ctx.restore();
}

/** How far the sun's arc lifts it off the horizon, in screen pixels. */
const SUN_LIFT = 18;
const SUN_ARC = 330;
/** Radius of the drawn disc, and the line the hills bite into. */
const SUN_R = 58;
const RIDGE_Y = HORIZON - 30;
/** How far the moon's disc lifts off the horizon, in screen pixels. */
const MOON_LIFT = 24;
const MOON_ARC = 300;

/** Where the sun disc sits on the sheet. */
export function sunScreenY(sky: Sky): number {
  return HORIZON - SUN_LIFT - sky.sunAlt * SUN_ARC;
}

/**
 * The sun's one true elevation. The backdrop squeezes the whole sky into the
 * band above the hills, so this is the angle whose projected height matches
 * where the disc is drawn. Shadows, flare occlusion and the disc itself all
 * read it from here, which is what keeps the light agreeing with the sky.
 */
export function sunAngle(sky: Sky): number {
  return Math.atan((SUN_LIFT + sky.sunAlt * SUN_ARC) / FOCAL);
}

/** Where the moon's disc is painted, so its light can come from the same place. */
export function moonScreenY(sky: Sky): number {
  return HORIZON - MOON_LIFT - sky.moonAlt * MOON_ARC;
}

/** The moon's elevation, read off its painted height for the shadow pass. */
export function moonAngle(sky: Sky): number {
  return Math.atan((MOON_LIFT + sky.moonAlt * MOON_ARC) / FOCAL);
}

/** How much of the disc is still above the hills, 0..1. */
export function sunRidge(sky: Sky): number {
  const y = sunScreenY(sky);
  return Math.min(1, Math.max(0, (RIDGE_Y - (y - SUN_R)) / (SUN_R * 2)));
}

/** Where the sun sits on the sheet and how hard it is flaring. */
function flareAt(yaw: number, sky: Sky): { x: number; y: number; strength: number } {
  const x = skyX(yaw, sky.sunAz);
  const y = sunScreenY(sky);
  const dist = Math.hypot(x - VIEW_W / 2, y - VIEW_H / 2);
  const strength = sky.sunAlpha * Math.max(0, 1 - dist / 820) * (0.5 + (1 - sky.sunAlt) * 0.75);
  return { x, y, strength };
}

/** The smear and streak the lens makes, hung on the sky behind the scenery. */
function drawFlareGlow(ctx: CanvasRenderingContext2D, sx: number, sy: number, strength: number): void {
  if (strength <= 0.01) return;
  const k = Math.min(1, strength);

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';

  // The glow the lens cannot help but smear across the sheet.
  const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 230);
  glow.addColorStop(0, `rgba(255,248,222,${0.5 * k})`);
  glow.addColorStop(0.3, `rgba(255,236,186,${0.17 * k})`);
  glow.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, 230, 0, Math.PI * 2);
  ctx.fill();

  // A flat streak through the sun, like a strip of tracing paper.
  const streak = ctx.createLinearGradient(sx - 320, sy, sx + 320, sy);
  streak.addColorStop(0, 'rgba(255,220,160,0)');
  streak.addColorStop(0.5, `rgba(255,236,192,${0.2 * k})`);
  streak.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(sx - 320, sy - 2, 640, 4);
  ctx.restore();
}

/**
 * The ghosts the lens stack throws back across the picture: circles and
 * hexagons strung along the axis through the middle of the frame.
 */
function drawFlareGhosts(ctx: CanvasRenderingContext2D, sx: number, sy: number, strength: number): void {
  const cx = VIEW_W * 0.5;
  const cy = VIEW_H * 0.5;
  const dx = sx - cx;
  const dy = sy - cy;
  const k = Math.min(1, strength);

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';

  // Ghosts: circles and hexagons, each one weaker than the last.
  const ghosts: [number, number, string, boolean, number][] = [
    [0.34, 24, '255,208,140', false, 0.2],
    [-0.22, 44, '170,215,230', true, 0.14],
    [0.62, 14, '255,176,120', false, 0.24],
    [0.94, 52, '190,230,215', true, 0.11],
    [1.32, 22, '255,200,150', false, 0.16],
    [1.72, 10, '255,235,200', false, 0.18],
  ];
  for (const [t, r, rgb, hex, a] of ghosts) {
    const gx = cx - dx * t;
    const gy = cy - dy * t;
    const rr = r * (0.7 + k * 0.6);
    ctx.fillStyle = `rgba(${rgb},${(a * k).toFixed(3)})`;
    ctx.beginPath();
    if (hex) {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const px = gx + Math.cos(ang) * rr;
        const py = gy + Math.sin(ang) * rr;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
    } else {
      ctx.arc(gx, gy, rr, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.fill();
  }

  // One thin ring, cut like a paper annulus.
  const ring = cx - dx * 0.75;
  const ringY = cy - dy * 0.75;
  ctx.strokeStyle = `rgba(255,226,180,${(0.16 * k).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ring, ringY, 62 * (0.7 + k * 0.5), 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Drawn over the finished picture, so the ghosts cross hills and houses too.
 * `seen` is how much of the sun is clear of the scenery; a sun behind a roof
 * has no flare to throw.
 */
export function drawFlareOverlay(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky, seen = 1): void {
  if (seen <= 0.02) return;
  const f = flareAt(yaw, sky);
  const strength = f.strength * seen;
  if (strength <= 0.01) return;
  drawFlareGhosts(ctx, f.x, f.y, strength);
}

/** The sun by day, the moon by night, both cut from paper and hung on the set. */
function drawSunMoon(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky, flare = 0): void {
  if (sky.sunAlpha > 0.01) {
    const x = skyX(yaw, sky.sunAz);
    if (x > -160 && x < VIEW_W + 160) {
      const y = sunScreenY(sky);
      ctx.save();
      ctx.fillStyle = sky.sun;
      ctx.globalAlpha = sky.sunAlpha * 0.1;
      for (let i = 3; i >= 1; i--) {
        ctx.beginPath();
        ctx.arc(x, y, SUN_R + i * 30, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = sky.sunAlpha;
      // low suns get paper rays, high ones are a plain disc
      if (sky.sunAlt < 0.55) {
        ctx.globalAlpha = sky.sunAlpha * 0.55;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          paper(
            ctx,
            [
              [x + Math.cos(a) * 70, y + Math.sin(a) * 70],
              [x + Math.cos(a + 0.075) * 86, y + Math.sin(a + 0.075) * 86],
              [x + Math.cos(a - 0.075) * 84, y + Math.sin(a - 0.075) * 84],
            ],
            sky.sun,
            { shadow: 0, stroke: null },
          );
        }
        ctx.globalAlpha = sky.sunAlpha;
      }
      paperEllipse(ctx, x, y, SUN_R, SUN_R, sky.sun, 71, 1.2, 26, { shadow: 0.12, stroke: null });
      if (flare) {
        // Strongest looking straight at a low sun, gone once it leaves the frame.
        drawFlareGlow(ctx, x, y, flareAt(yaw, sky).strength * flare);
      }
      ctx.restore();
    }
  }

  if (sky.moonAlpha > 0.01) {
    const x = skyX(yaw, sky.moonAz);
    if (x > -160 && x < VIEW_W + 160) {
      const y = moonScreenY(sky);
      // The moon is cut from card: the dark limb is scissored away, so the
      // painted sky shows through the bite. The lit shape is one closed path
      // of two arcs meeting at the horns, so the cut edge stays clean.
      const R = 42;
      const phase = Math.max(0, Math.min(1, sky.moonPhase));
      const lit = phase <= 0.5 ? phase * 2 : (1 - phase) * 2;
      const side = phase < 0.5 ? -1 : 1;
      const bite = side * R * 2 * lit;
      const newMoon = lit < 0.02;
      const a = Math.acos(Math.min(1, Math.abs(bite) / (2 * R)));
      const moonPath = (): void => {
        ctx.beginPath();
        if (bite === 0) {
          ctx.arc(x, y, R, 0, Math.PI * 2);
        } else if (bite > 0) {
          // The cut sits to the right, so the lit limb runs down the left.
          ctx.arc(x, y, R, a, Math.PI * 2 - a);
          ctx.arc(x + bite, y, R, Math.PI + a, Math.PI - a, true);
        } else {
          // The same shape, flipped for the other half of the month.
          ctx.arc(x, y, R, Math.PI + a, Math.PI - a);
          ctx.arc(x + bite, y, R, a, -a, true);
        }
        ctx.closePath();
      };

      ctx.save();
      ctx.globalAlpha = 1;
      if (!newMoon) {
        // A soft wash off the paper, rather than rings cut around it.
        const halo = ctx.createRadialGradient(x, y, R * 0.8, x, y, R + 74);
        halo.addColorStop(0, `rgba(246,240,226,${(0.15 * sky.moonAlpha).toFixed(3)})`);
        halo.addColorStop(0.55, `rgba(210,222,240,${(0.05 * sky.moonAlpha).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(210,222,240,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, R + 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = sky.moonAlpha;
        if (lit > 0.995) {
          paperEllipse(ctx, x, y, R, R, '#f4eee0', 81, 1.1, 24, { shadow: 0, stroke: null });
        } else {
          moonPath();
          ctx.fillStyle = '#f4eee0';
          ctx.fill();
        }
        ctx.save();
        moonPath();
        ctx.clip();
        ctx.strokeStyle = '#d9d2bf';
        ctx.lineWidth = 1.3;
        moonPath();
        ctx.stroke();
        ctx.globalAlpha = sky.moonAlpha * 0.32;
        paperEllipse(ctx, x - 12, y - 9, 10, 10, '#cfc9b6', 82, 1, 10, { shadow: 0, stroke: null });
        paperEllipse(ctx, x + 11, y + 10, 7, 7, '#cfc9b6', 83, 1, 10, { shadow: 0, stroke: null });
        paperEllipse(ctx, x + 15, y - 16, 5, 5, '#cfc9b6', 84, 1, 10, { shadow: 0, stroke: null });
        ctx.restore();
      }
      ctx.restore();
    }
  }
}

/** The far ridge: hills on a tile wider than the frame, drifting with the yaw. */
const HILL_TILE = 1560;
const HILL_COUNT = 3;
const HILL_SPACING = 520;
/**
 * How far a hill's cut reaches back before its own tile origin: the widest
 * hill is 360 across, centred 120 in from the origin. Tiles further out than
 * this cannot put a hill on the sheet.
 */
const HILL_REACH = 240 + EDGE;
/** The line the hills are cut from, just under the horizon. */
const HILL_BASE = HORIZON + 6;

/**
 * Every hill standing on the horizon this frame. The picture and the ridge the
 * deck is culled against come from this one list, so they cannot disagree
 * about where a hill is.
 */
function eachHill(
  yaw: number,
  fn: (cx: number, rx: number, ry: number, seed: number, far: boolean) => void,
): void {
  panTiles(yaw, 0, HILL_TILE, HILL_REACH, (o) => {
    for (let i = 0; i < HILL_COUNT; i++) {
      const cx = o + 120 + i * HILL_SPACING;
      const rx = 300 + hash(i + o) * 60;
      // A hill off the sheet is a cut path and a shadow built for nobody, and
      // the ridge has no use for it either.
      if (cx + rx < -EDGE || cx - rx > VIEW_W + EDGE) continue;
      fn(cx, rx, 96 + hash(i * 3 + o) * 26, i * 7 + 3, i % 2 === 1);
    }
  });
}

/**
 * The ridge across the frame in cells of RIDGE_STEP px: how low the hills' cut
 * runs in each, which is as far down as a cloud has to sit to be covered. Each
 * cell holds its lowest point, so a piece under a whole cell is behind the
 * hills everywhere in it. `ridgeTop` is the highest point anywhere on the ridge.
 */
const RIDGE_STEP = 8;
const RIDGE_CELLS = Math.ceil(VIEW_W / RIDGE_STEP);
const RIDGE = new Float32Array(RIDGE_CELLS);
/**
 * Slack: both cuts wobble by up to 1.6 px, and the hills are drawn as chords
 * under their arc, so a piece has to sit a few pixels under the ridge before it
 * counts as covered. Erring this way only costs draws, never a visible piece.
 */
const RIDGE_SLACK = 4;
let ridgeTop = HORIZON;

/** Read this frame's ridge, for a deck about to be cut against it. */
function readRidge(yaw: number): void {
  // A cell no hill stands on is read off the ground line, which the floor
  // covers in any case.
  RIDGE.fill(HORIZON);
  ridgeTop = HORIZON;
  eachHill(yaw, (cx, rx, ry) => {
    const first = Math.max(0, Math.floor((cx - rx) / RIDGE_STEP));
    const last = Math.min(RIDGE_CELLS - 1, Math.floor((cx + rx) / RIDGE_STEP));
    for (let c = first; c <= last; c++) {
      // The cut is convex, so over one cell its lowest point is at an edge.
      const x0 = c * RIDGE_STEP;
      const d0 = (x0 - cx) / rx;
      const d1 = (x0 + RIDGE_STEP - cx) / rx;
      const e0 = Math.abs(d0) < 1 ? HILL_BASE - ry * Math.sqrt(1 - d0 * d0) : HORIZON;
      const e1 = Math.abs(d1) < 1 ? HILL_BASE - ry * Math.sqrt(1 - d1 * d1) : HORIZON;
      const lowest = Math.max(e0, e1);
      if (lowest < RIDGE[c]) {
        RIDGE[c] = lowest;
        if (lowest < ridgeTop) ridgeTop = lowest;
      }
    }
  });
}

/**
 * Whether the deck piece at `x` is behind the hills. The cut is a polyline, so
 * a pair of its points bounds one span exactly; the piece is dropped only when
 * every span across its width is under the ridge, so anything the frame shows
 * at any x keeps it.
 */
function behindRidge(p: DeckPiece, x: number): boolean {
  // Clear of the highest the ridge gets: it is in the sky all the way across.
  if (p.base - p.shape.height < ridgeTop) return false;
  const { top, half } = p.shape;
  const step = (half * 2) / (top.length - 1);
  for (let i = 0; i < top.length - 1; i++) {
    // The taller end of the pair tops this span of the cut.
    const inkY = p.base - Math.max(top[i], top[i + 1]);
    const x0 = x - half + i * step;
    if (x0 + step < 0 || x0 > VIEW_W) continue;
    const c0 = Math.max(0, Math.floor(x0 / RIDGE_STEP));
    const c1 = Math.min(RIDGE_CELLS - 1, Math.floor((x0 + step) / RIDGE_STEP));
    for (let c = c0; c <= c1; c++) if (inkY < RIDGE[c] + RIDGE_SLACK) return false;
  }
  return true;
}

function drawHills(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky): void {
  eachHill(yaw, (cx, rx, ry, seed, far) => {
    // far ridge
    const pts: [number, number][] = [];
    for (let k = 0; k < 26; k++) {
      const a = Math.PI + (k / 25) * Math.PI;
      pts.push([cx + Math.cos(a) * rx, HILL_BASE + Math.sin(a) * ry]);
    }
    pts.push([cx + rx, HORIZON + 8], [cx - rx, HORIZON + 8]);
    paper(ctx, wobble(pts, 1.6, seed), far ? sky.hillFar : sky.hill, { shadow: 0.1 });
  });
}

function house(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  h: number,
  seed: number,
  win: string,
): void {
  const base = HORIZON + 6;
  const body = [PAL.house1, PAL.house2, PAL.house3][seed % 3];
  paperRect(ctx, x, base - h, w, h, body, seed, 1.4, { shadow: 0.14 });
  // roof
  const roof: [number, number][] = [
    [x - ROOF_OVER, base - h],
    [x + w * 0.5, base - h - h * 0.5],
    [x + w + ROOF_OVER, base - h],
  ];
  paper(ctx, wobble(roof, 1.5, seed + 4), seed % 2 ? PAL.roof : PAL.roof2, { shadow: 0.16 });
  // windows
  const n = w > 150 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const wx = x + w * (0.28 + i * 0.42) - 9;
    paperRect(ctx, wx, base - h * 0.72, 18, 20, win, seed + i * 5, 0.8, {
      shadow: 0.1,
      edge: 1.2,
    });
  }
  paperRect(ctx, x + w * 0.5 - 9, base - 28, 18, 28, PAL.kraftDark, seed + 11, 0.8, { shadow: 0.1 });
}

/** How far the roof overhangs the body, on each side. */
const ROOF_OVER = 10;
/** The far town: a strip of houses on a tile wider than the frame. */
const TOWN_TILE = 1180;
/** Where each house stands on the strip: offset, width, height and seed. */
const TOWN_HOUSES: readonly [number, number, number, number][] = [
  [40, 150, 74, 3],
  [250, 118, 56, 6],
  [420, 168, 82, 9],
  [640, 128, 62, 12],
  [810, 150, 70, 15],
  [1010, 120, 52, 18],
];

function drawTown(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky): void {
  // Every window in the far town is lit once the lamps come on.
  const win = mixHex(PAL.window, '#ffd98c', sky.lights);
  // No house stands before its tile's origin, so the pad is only the shadow.
  panTiles(yaw, 0, TOWN_TILE, EDGE, (o) => {
    for (const [dx, w, h, seed] of TOWN_HOUSES) {
      const x = o + dx;
      // Body, roof, windows and a door, each with a shadow: a house that is
      // off the sheet is a dozen pieces of card nobody sees.
      if (x + w + ROOF_OVER < -EDGE || x - ROOF_OVER > VIEW_W + EDGE) continue;
      house(ctx, x, w, h, seed, win);
    }
  });
}

/** The paper set: a painted sky, the sun and moon on their arcs, hills and town. */
export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  yaw: number,
  sky: Sky,
  t: number,
  flare = 0,
  /** Deep sky behind the sun and moon: aurora, meteors, a comet. */
  deep?: (c: CanvasRenderingContext2D) => void,
  /** Weather that belongs on the sheet itself, behind clouds and hills. */
  underlay?: (c: CanvasRenderingContext2D) => void,
  /** What the air is doing: how far the cloud sheet has drifted, and how thick the deck is. */
  air: { drift: number; cover: number } = { drift: 0, cover: 0 },
): void {
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 8);
  g.addColorStop(0, sky.top);
  g.addColorStop(0.66, mixHex(sky.top, sky.bottom, 0.58));
  g.addColorStop(1, sky.bottom);
  ctx.fillStyle = g;
  // The sheet runs up past the frame, so looking up never shows its cut edge:
  // above row 0 the gradient clamps to its own top colour.
  ctx.fillRect(0, -PITCH_SPAN, VIEW_W, HORIZON + 2 + PITCH_SPAN);

  drawStars(ctx, yaw, sky, t);
  deep?.(ctx);
  drawSunMoon(ctx, yaw, sky, flare);
  underlay?.(ctx);

  drawClouds(ctx, yaw, sky, air.drift, air.cover);

  drawHills(ctx, yaw, sky);
  drawTown(ctx, yaw, sky);
}

/** World units one repeat of the floor sheet covers, and its pixel size. */
const SHEET_UNITS = 48;
const SHEET_PX = 128;
let floorSheet: HTMLCanvasElement | null = null;

/** The tiled construction-paper sheet the strip floor samples. */
function floorSheetTile(): HTMLCanvasElement {
  if (floorSheet) return floorSheet;
  const c = document.createElement('canvas');
  c.width = SHEET_PX;
  c.height = SHEET_PX;
  const g = c.getContext('2d');
  if (g) {
    // Pressed-paper blooms, wrapped so the tile repeats without a seam.
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * SHEET_PX;
      const y = Math.random() * SHEET_PX;
      const r = 5 + Math.random() * 16;
      const up = Math.random() > 0.5;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const grd = g.createRadialGradient(x + ox * SHEET_PX, y + oy * SHEET_PX, 0, x + ox * SHEET_PX, y + oy * SHEET_PX, r);
          grd.addColorStop(0, up ? 'rgba(255,248,226,0.1)' : 'rgba(43,39,36,0.08)');
          grd.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = grd;
          g.fillRect(x + ox * SHEET_PX - r, y + oy * SHEET_PX - r, r * 2, r * 2);
        }
      }
    }
    // Loose fibres lying on the sheet.
    g.strokeStyle = 'rgba(43,39,36,0.07)';
    g.lineWidth = 0.8;
    for (let i = 0; i < 110; i++) {
      const x = Math.random() * SHEET_PX;
      const y = Math.random() * SHEET_PX;
      const a = Math.random() * Math.PI * 2;
      const len = 2 + Math.random() * 9;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
  }
  floorSheet = c;
  return c;
}

/**
 * The floor, built from 110 horizontal strips. Each strip sits at one depth, so
 * the banding is anchored in world space and scrolls toward you as you walk.
 */
export function drawFloor(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  haze = PAL.sky,
  base = PAL.grass,
  alt = PAL.grassAlt,
): void {
  const top = HORIZON;
  const height = VIEW_H - top;
  ctx.fillStyle = base;
  // Same overscan below the frame, for the pitch that looks down.
  ctx.fillRect(0, top, VIEW_W, height + PITCH_SPAN);

  const eye = eyeOf(cam);
  const fwdX = Math.sin(cam.yaw);
  const fwdZ = Math.cos(cam.yaw);
  const along = cam.x * fwdX + cam.z * fwdZ;

  const sheet = ctx.createPattern(floorSheetTile(), 'repeat');
  const strips = 110;
  let near = base;
  for (let i = 0; i < strips; i++) {
    const t0 = i / strips;
    const t1 = (i + 1) / strips;
    const y0 = top + height * Math.pow(t0, 2.1);
    const y1 = top + height * Math.pow(t1, 2.1);
    const hh = Math.max(1, y1 - y0);
    const dy = (y0 + y1) * 0.5 - top;
    if (dy < 0.6) continue;
    const dz = (eye * FOCAL) / dy;
    const band = Math.floor((dz + along) / 150);
    near = band & 1 ? alt : base;
    ctx.fillStyle = near;
    ctx.fillRect(0, y0, VIEW_W, hh + 1);

    // One affine sample of the tiled sheet per strip: the scale and offset come
    // straight from this strip's depth, so the texture is pinned to world units
    // and slides under the camera with the bands.
    if (sheet) {
      const a = (dz * SHEET_PX) / (FOCAL * SHEET_UNITS);
      const sc = 1 / a;
      const right = cam.x * Math.cos(cam.yaw) - cam.z * Math.sin(cam.yaw);
      const ex = VIEW_W / 2 - (right * SHEET_PX) / (SHEET_UNITS * a);
      const v = (((along + dz) / SHEET_UNITS) * SHEET_PX) % SHEET_PX;
      ctx.save();
      ctx.translate(ex, y0 - v);
      ctx.scale(sc, 1);
      ctx.fillStyle = sheet;
      ctx.fillRect((0 - ex) / sc, v, VIEW_W / sc, hh + 1);
      ctx.restore();
    }
  }

  // Carry the nearest band on under the frame, so the floor still fills the
  // bottom of the page when the camera looks down.
  ctx.fillStyle = near;
  ctx.fillRect(0, top + height - 1, VIEW_W, PITCH_SPAN + 1);

  // A little far-distance haze so the floor dissolves into the backdrop.
  const g = ctx.createLinearGradient(0, top, 0, top + 130);
  g.addColorStop(0, withAlpha(haze, 0.9));
  g.addColorStop(1, withAlpha(haze, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, top, VIEW_W, 130);
}

/**
 * Grass and scuff flecks on the floor. Each fleck is pinned to a world square
 * and projected through the same pinhole as everything else, so walking pulls
 * it out of the vanishing point and past the camera: the sheet slides under the
 * lens instead of sitting still behind the props. Flat fills, nudged five-point
 * contours — scraps, not texture.
 */
export function drawFloorFlecks(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  skip?: (x: number, z: number) => boolean,
): void {
  const CELL = 92;
  const R = 640;
  const eye = eyeOf(cam);
  const ix0 = Math.floor((cam.x - R) / CELL);
  const ix1 = Math.floor((cam.x + R) / CELL);
  const iz0 = Math.floor((cam.z - R) / CELL);
  const iz1 = Math.floor((cam.z + R) / CELL);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      const seed = ix * 37.13 + iz * 71.71;
      if (hash(seed) > 0.62) continue;
      const wx = ix * CELL + hash(seed + 1.3) * CELL;
      const wz = iz * CELL + hash(seed + 4.7) * CELL;
      if (skip && skip(wx, wz)) continue;
      const p = projectGround(cam, wx, wz);
      if (p.dz < 26 || p.dz > 880) continue;
      if (p.x < -20 || p.x > VIEW_W + 20) continue;
      const n = hash(seed + 8.1);
      const rx = Math.min(10, (1.5 + n * 3.4) * p.s);
      const ry = Math.max(0.5, rx * (eye / p.dz) * 0.7);
      const tone = hash(seed + 2.9);
      ctx.fillStyle =
        tone > 0.7
          ? 'rgba(43,39,36,0.22)'
          : tone > 0.34
            ? 'rgba(63,115,60,0.32)'
            : 'rgba(216,198,164,0.28)';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + n * 2;
        const k = 0.7 + hash(seed + i * 3.3) * 0.6;
        const x = p.x + Math.cos(a) * rx * k;
        const y = p.y + Math.sin(a) * ry * k;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * A ground polygon in screen space, clipped against the near plane in camera
 * space first, so a sheet you are standing on still fills the bottom of the
 * screen instead of folding inside out. `depth` is the clipped average, which
 * is what the fill callers sort by.
 */
function clipGround(
  cam: Cam,
  points: [number, number][],
): { pts: [number, number][]; depth: number } | null {
  const pts = points.map(([wx, wz]) => toCam(cam, wx, wz));
  const clipped: { dx: number; dz: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const aIn = a.dz >= NEAR;
    const bIn = b.dz >= NEAR;
    if (aIn) clipped.push(a);
    if (aIn !== bIn) {
      const t = (NEAR - a.dz) / (b.dz - a.dz);
      clipped.push({ dx: a.dx + (b.dx - a.dx) * t, dz: NEAR });
    }
  }
  if (clipped.length < 3) return null;

  const eye = eyeOf(cam);
  let sum = 0;
  const screen: [number, number][] = clipped.map((p) => {
    sum += p.dz;
    const sc = FOCAL / p.dz;
    return [VIEW_W * 0.5 + p.dx * sc, HORIZON + eye * sc] as [number, number];
  });
  return { pts: screen, depth: sum / clipped.length };
}

/**
 * The same clip, for a caller that wants to fill several polygons as one shape
 * (the cast shadows) without folding a sheet under the camera inside out.
 */
export function groundPolyScreen(cam: Cam, points: [number, number][]): [number, number][] | null {
  const ground = clipGround(cam, points);
  return ground ? ground.pts : null;
}

/**
 * Fill a ground polygon in perspective, near plane and all.
 */
export function fillGroundPoly(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  points: [number, number][],
  fill: string,
): number {
  const ground = clipGround(cam, points);
  if (!ground) return 1e9;
  trace(ctx, ground.pts);
  ctx.fillStyle = fill;
  ctx.fill();
  return ground.depth;
}

export function fillGroundQuad(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  fill: string,
): number {
  return fillGroundPoly(
    ctx,
    cam,
    [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ],
    fill,
  );
}

export { NEAR };
