import { drawEnemy } from './art';
import { PAL, VIEW_H, VIEW_W } from './config';
import { SETTINGS } from './settings';
import type { Look } from './entities';
import { hash, makeGrain, paperRect, paperText, shade } from './paper';

/**
 * The opening reel: studio cards, the night at Cuckstar HQ, the bust, the back
 * of the cruiser, then the credits. Everything is drawn from the same paper
 * vocabulary as the game so the film and the play look like one product.
 */

const BAR = 62;
const TOP = BAR;
const BOT = VIEW_H - BAR;
const MID = (TOP + BOT) / 2;
const CX = VIEW_W / 2;

const JASON: Look = {
  skin: '#c98d63',
  skinDark: '#ab7350',
  hair: '#2b2724',
  shirt: '#41506b',
  pants: '#2f3444',
  hairStyle: 2,
};

const LUCIA: Look = {
  skin: '#e2b48f',
  skinDark: '#c99772',
  hair: '#e3c07f',
  shirt: '#c4557a',
  pants: '#6c4b66',
  hairStyle: 4,
};

const COP: Look = {
  skin: '#d8a276',
  skinDark: '#b8835a',
  hair: '#1d2733',
  shirt: '#2b3a4d',
  pants: '#33415a',
  hairStyle: 1,
};

/** When each scene cuts in, in seconds. Every scene runs until the next one. */
export const CUT = {
  studio: 0,
  street: 3.9,
  couple: 8.1,
  bust: 12.9,
  cruiser: 17.3,
  later: 22.5,
  title: 24.9,
  credits: 28.9,
};
/** Where the reel lets go of the screen. */
export const END = 39;

/**
 * When the stamp lands in the bust shot, in seconds from that cut. The picture
 * and the sound both read it from here, so the thump can't drift off the stamp.
 */
export const STAMP_AT = 0.55;

/**
 * When PAPER RIOT lands in the title shot, in seconds from that cut. The type
 * and the title sting both read it from here, so the picture and the sound
 * can't drift apart.
 */
export const TITLE_AT = 0.55;

/**
 * The couple's lines in the couple shot, in seconds from that cut: when a line
 * starts, how long it holds, how long its fade is, how many syllables it is
 * worth, and what it says. `coupleCaption()` reads them for the picture and the
 * soundtrack mumbles them, so the voice cannot drift off its subtitle.
 */
export const COUPLE_LINES = [
  { at: 0, len: 2.4, out: 0.5, syllables: 3, who: 'JASON', line: 'This the place?' },
  { at: 2.5, len: 1.8, out: 0.4, syllables: 8, who: 'LUCIA', line: 'Cuckstar HQ. Whole town owes them.' },
];

/**
 * The caption the couple shot is showing `t` seconds in, if any. The picture and
 * the lines page both read it, so a label can never disagree with the reel.
 */
export function coupleCaption(
  t: number,
): { speaker: string; line: string; alpha: number } | null {
  let cap: { speaker: string; line: string; alpha: number } | null = null;
  // Where two lines overlap the later one wins, which is how the shot reads.
  for (const l of COUPLE_LINES) {
    const alpha = smooth((t - l.at) / 0.4) * (1 - smooth((t - l.at - l.len) / l.out));
    if (alpha > 0.02) cap = { speaker: l.who, line: l.line, alpha };
  }
  return cap;
}

/** The crawl, in order. `gap` is the space to the next card. */
const CREDITS = [
  { text: 'DIGITAL KILLER ENTERTAINMENT', size: 30, fill: PAL.paper, gap: 44 },
  { text: 'P R E S E N T S', size: 13, fill: PAL.kraft, gap: 104 },
  { text: 'D E V E L O P E D   B Y', size: 13, fill: PAL.kraft, gap: 38 },
  { text: 'DIGITAL KILLER ENTERTAINMENT', size: 24, fill: PAL.paper, gap: 100 },
  { text: 'L E A D   P R O G R A M M E R', size: 13, fill: PAL.kraft, gap: 38 },
  { text: 'DIGITAL KILLER', size: 26, fill: PAL.paper, gap: 100 },
  { text: 'L E A D   A R T   D E S I G N E R', size: 13, fill: PAL.kraft, gap: 38 },
  { text: 'A MENACE', size: 26, fill: PAL.paper, gap: 120 },
  { text: 'A  DIGITAL  KILLER  ENTERTAINMENT  PRODUCTION', size: 14, fill: PAL.cream, gap: 96 },
  { text: 'PAPER RIOT', size: 44, fill: PAL.mustard, gap: 52 },
];
const CRAWL_SPEED = 78;
const CRAWL_LEN = CREDITS.reduce((sum, r) => sum + r.gap, 0);

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number): number => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const easeOut = (x: number): number => 1 - Math.pow(1 - clamp01(x), 3);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

function band(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.rect(0, TOP, VIEW_W, BOT - TOP);
  ctx.clip();
}

function letterbox(ctx: CanvasRenderingContext2D): void {
  // The same black the reel sits on, so the bars read as a mask, not a matte.
  ctx.fillStyle = '#0b0a09';
  ctx.fillRect(0, 0, VIEW_W, BAR);
  ctx.fillRect(0, VIEW_H - BAR, VIEW_W, BAR);
}

function camera(ctx: CanvasRenderingContext2D, z: number, px: number, py: number): void {
  ctx.translate(CX, MID);
  ctx.scale(z, z);
  ctx.translate(-CX - px, -MID - py);
}

/** Camera jitter, which the game's SCREEN SHAKE setting owns here as well. */
const jitter = (amount: number): number => (SETTINGS.shake ? amount : 0);

/** Night grade: cool the scene down, then put the warm light back where it belongs. */
function nightGrade(ctx: CanvasRenderingContext2D, strength: number): void {
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(46,60,96,${strength})`;
  ctx.fillRect(0, TOP, VIEW_W, BOT - TOP);
  ctx.globalCompositeOperation = 'source-over';
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  colour: string,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Subtitles live in the lower black bar, so a caption never covers the shot. */
function caption(
  ctx: CanvasRenderingContext2D,
  speaker: string,
  line: string,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  paperText(ctx, speaker, CX, BOT + 22, 11, PAL.mustard, {
    align: 'center',
    stroke: null,
    shadow: 0,
  });
  paperText(ctx, line, CX, BOT + 46, 19, PAL.paper, {
    align: 'center',
    stroke: null,
    shadow: 0.3,
  });
  ctx.restore();
}

/** Windows in a grid, some lit, some dead, so a block reads as inhabited. */
function windows(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cols: number,
  rows: number,
  lit: number,
  seed: number,
  colour: string,
): void {
  const gw = w / cols;
  const gh = h / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const on = hash(seed + i * 13.7 + j * 7.3) < lit;
      const wx = x + i * gw + gw * 0.22;
      const wy = y + j * gh + gh * 0.22;
      paperRect(
        ctx,
        wx,
        wy,
        gw * 0.56,
        gh * 0.56,
        on ? colour : shade(colour, -0.72),
        seed + i * 3 + j * 5,
        0.5,
        { shadow: 0, edge: 0.6 },
      );
    }
  }
}

function figure(
  ctx: CanvasRenderingContext2D,
  look: Look,
  x: number,
  feet: number,
  scale: number,
  headAng: number,
  back = false,
  walk = 0,
): void {
  ctx.save();
  ctx.translate(x, feet);
  ctx.scale(scale, scale);
  drawEnemy(
    ctx,
    { look, walk, legs: walk, headAng, state: 'chase', hpFrac: 1, size: 1, gait: 0 },
    null,
    back,
  );
  ctx.restore();
}

function cop(ctx: CanvasRenderingContext2D, x: number, feet: number, scale: number, back: boolean): void {
  figure(ctx, COP, x, feet, scale, 0, back);
  // the visor cap sits on the top of the head
  paperRect(ctx, x - 11 * scale, feet - 131 * scale, 22 * scale, 7 * scale, '#18212c', 91, 0.4, {
    shadow: 0,
    edge: 1,
  });
}

export class Intro {
  t = 0;
  done = false;
  /** True once a click has unlocked audio, so the next click just skips. */
  armed = false;
  /** Set by a scene, drawn once the letterbox is down. */
  private cap: { speaker: string; line: string; alpha: number } | null = null;
  private grain: HTMLCanvasElement | null = null;
  /** Real time the reel started, so it runs 39 s on any machine. */
  private started = performance.now();

  skip(): void {
    this.t = END;
    this.done = true;
  }

  /** Back to the first frame, so the reel can be played again. */
  reset(): void {
    this.t = 0;
    this.done = false;
    this.cap = null;
    // The replay starts its own clock.
    this.started = performance.now();
  }

  /**
   * `now` is the frame's wall clock. The reel is timed off it rather than off a
   * frame delta: the game may slow down with the frame rate, a film may not.
   */
  update(now: number): void {
    // Once it is over it stays over: t is read off the clock, so recomputing it
    // after a skip would rewind the reel to wherever the clock is.
    if (this.done) return;
    this.t = Math.min(END, (now - this.started) / 1000);
    this.done = this.t >= END;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const t = this.t;
    ctx.save();
    ctx.fillStyle = '#0b0a09';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // hard cuts: whichever window t falls in owns the frame
    if (t < CUT.street) this.studio(ctx, t);
    else if (t < CUT.couple) this.street(ctx, t - CUT.street);
    else if (t < CUT.bust) this.couple(ctx, t - CUT.couple);
    else if (t < CUT.cruiser) this.bust(ctx, t - CUT.bust);
    else if (t < CUT.later) this.cruiser(ctx, t - CUT.cruiser);
    else if (t < CUT.title) this.later(ctx, t - CUT.later);
    else if (t < CUT.credits) this.title(ctx, t - CUT.title);
    else this.credits(ctx, t - CUT.credits);

    if (SETTINGS.grain) this.filmGrain(ctx);
    letterbox(ctx);
    // scenes queued a subtitle while they ran; it goes in the lower bar
    const cap = this.cap;
    if (cap) caption(ctx, cap.speaker, cap.line, cap.alpha);
    this.cap = null;
    this.hint(ctx, t);
    ctx.restore();

    // the reel lets go with a fade, not a cut
    const out = smooth((t - (END - 1.6)) / 1.4);
    if (out > 0) {
      ctx.fillStyle = `rgba(0,0,0,${out})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  // ---------------------------------------------------------------------------
  // Studio cards
  // ---------------------------------------------------------------------------

  private studio(ctx: CanvasRenderingContext2D, t: number): void {
    const inA = smooth(t / 0.9);
    const outA = 1 - smooth((t - 2.9) / 0.9);
    const a = inA * outA;
    ctx.save();
    camera(ctx, 1 + 0.03 * smooth(t / 6), 0, 0);
    band(ctx);

    // a single warm lamp behind the words, like a projector throw
    glow(ctx, CX, MID - 20, 420, 'rgba(227,178,60,0.10)', a);
    ctx.save();
    ctx.globalAlpha = a;
    paperText(ctx, 'DIGITAL KILLER', CX, MID - 14, 54, PAL.paper, {
      align: 'center',
      stroke: null,
      shadow: 0.5,
    });
    paperText(ctx, 'ENTERTAINMENT', CX, MID + 34, 26, PAL.kraft, {
      align: 'center',
      stroke: null,
      shadow: 0.35,
    });
    ctx.restore();

    // hairline rules top and bottom of the block
    ctx.save();
    ctx.globalAlpha = a * 0.5;
    paperRect(ctx, CX - 190, MID - 62, 380, 2, PAL.kraft, 7, 0.6, { shadow: 0, edge: 0 });
    paperRect(ctx, CX - 190, MID + 56, 380, 2, PAL.kraft, 8, 0.6, { shadow: 0, edge: 0 });
    ctx.restore();

    const p = smooth((t - 1.9) / 0.8) * outA;
    ctx.save();
    ctx.globalAlpha = p;
    paperText(ctx, 'P R E S E N T S', CX, MID + 108, 14, PAL.kraft, {
      align: 'center',
      stroke: null,
      shadow: 0,
    });
    ctx.restore();
    // Close the camera and the band clip, or they leak into the bars and the hint.
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // The street outside Cuckstar
  // ---------------------------------------------------------------------------

  private street(ctx: CanvasRenderingContext2D, t: number): void {
    const u = t / (CUT.couple - CUT.street);
    const push = 1.04 + 0.05 * smooth(u);
    ctx.save();
    camera(ctx, push, lerp(26, -18, smooth(u)), 0);
    band(ctx);

    // sky: night above, sodium glow on the horizon
    const sky = ctx.createLinearGradient(0, TOP, 0, 430);
    sky.addColorStop(0, '#141c30');
    sky.addColorStop(0.62, '#2b3149');
    sky.addColorStop(1, '#6a5a63');
    ctx.fillStyle = sky;
    ctx.fillRect(-80, TOP - 10, VIEW_W + 160, 440);

    // far skyline
    for (let i = 0; i < 9; i++) {
      const w = 90 + hash(i * 3.1) * 90;
      const h = 60 + hash(i * 7.7) * 120;
      paperRect(ctx, -60 + i * 150, 430 - h, w, h + 20, '#20263a', 40 + i, 0.7, {
        shadow: 0,
        edge: 0.6,
      });
    }

    // the headquarters, with its sign mounted above the roofline
    paperRect(ctx, 470, 150, 400, 290, '#2b3047', 61, 0.8, { shadow: 0.35, edge: 1.2 });
    paperRect(ctx, 470, 150, 400, 14, '#3a4159', 62, 0.6, { shadow: 0, edge: 1 });
    windows(ctx, 500, 190, 340, 210, 5, 4, 0.45, 9, '#f0c674');

    // the sign: two braced posts and a board, so it reads as mounted
    paperRect(ctx, 545, 138, 8, 22, '#1b1f2f', 66, 0.4, { shadow: 0, edge: 1 });
    paperRect(ctx, 790, 138, 8, 22, '#1b1f2f', 67, 0.4, { shadow: 0, edge: 1 });
    paperRect(ctx, 505, 84, 330, 58, '#1b1f2f', 71, 0.7, { shadow: 0.5, edge: 1.2 });
    paperText(ctx, 'CUCKSTAR', 670, 124, 34, '#f2d9a6', {
      align: 'center',
      stroke: '#0d1018',
      shadow: 0.4,
    });
    paperText(ctx, 'H E A D Q U A R T E R S', 670, 138, 9, '#c8a97a', {
      align: 'center',
      stroke: null,
      shadow: 0,
    });

    // pavement, kerb, and the wet sheen of a street at night
    paperRect(ctx, -80, 430, VIEW_W + 160, 300, '#3a3a44', 80, 0.7, { shadow: 0, edge: 0.8 });
    paperRect(ctx, -80, 430, VIEW_W + 160, 12, '#4a4a55', 81, 0.5, { shadow: 0, edge: 0 });
    paperRect(ctx, -80, 520, VIEW_W + 160, 8, 'rgba(120,132,160,0.20)', 82, 0.5, {
      shadow: 0,
      edge: 0,
    });

    // lamp post on the kerb, throwing a cone down onto the pavement
    paperRect(ctx, 1046, 300, 9, 240, '#3c4252', 83, 0.5, { shadow: 0.2, edge: 1 });
    paperRect(ctx, 1012, 292, 76, 10, '#3c4252', 84, 0.5, { shadow: 0.2, edge: 1 });
    paperRect(ctx, 1038, 300, 26, 8, '#f6d79a', 85, 0.4, { shadow: 0, edge: 0 });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cone = ctx.createLinearGradient(0, 306, 0, 560);
    cone.addColorStop(0, 'rgba(246,215,154,0.22)');
    cone.addColorStop(1, 'rgba(246,215,154,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(1044, 306);
    ctx.lineTo(1078, 306);
    ctx.lineTo(1140, 560);
    ctx.lineTo(938, 560);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // chain-link fence in front of the lot
    ctx.save();
    ctx.strokeStyle = 'rgba(190,198,214,0.30)';
    ctx.lineWidth = 1.4;
    for (let x = -100; x < VIEW_W + 100; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 430);
      ctx.lineTo(x + 90, 610);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, 610);
      ctx.lineTo(x + 90, 430);
      ctx.stroke();
    }
    ctx.restore();
    for (let x = 120; x < VIEW_W; x += 250) {
      paperRect(ctx, x, 420, 7, 196, '#565d70', 90 + x, 0.5, { shadow: 0, edge: 1 });
    }

    // the two of them at the gate, small and backlit
    figure(ctx, LUCIA, 606, 604, 1.08, -0.2, true);
    figure(ctx, JASON, 672, 610, 1.12, 0.22, true);

    // a cruiser idling far down the block, lights barely turning
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
    paperRect(ctx, 150, 560, 150, 46, '#1a1e2a', 33, 0.6, { shadow: 0.3, edge: 1 });
    paperRect(ctx, 150, 548, 96, 18, '#222839', 34, 0.5, { shadow: 0, edge: 1 });
    glow(ctx, 196, 548, 40 + 18 * pulse, 'rgba(230,80,60,0.9)', 0.25 + 0.25 * pulse);
    glow(ctx, 268, 548, 40 + 18 * (1 - pulse), 'rgba(80,140,230,0.9)', 0.25 + 0.25 * (1 - pulse));

    nightGrade(ctx, 0.34);
    glow(ctx, 670, 430, 520, 'rgba(240,190,120,0.16)', 1);
    glow(ctx, 226, 586, 190, 'rgba(230,110,80,0.16)', 1);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // The two of them at the fence
  // ---------------------------------------------------------------------------

  private couple(ctx: CanvasRenderingContext2D, t: number): void {
    const u = t / (CUT.bust - CUT.couple);
    const shake = 1.6;
    ctx.save();
    camera(
      ctx,
      1.02 + 0.05 * smooth(u),
      lerp(8, -8, smooth(u)) + jitter(Math.sin(t * 1.3) * shake),
      jitter(Math.sin(t * 0.9) * 0.6),
    );
    band(ctx);

    // night wall behind them, lit from above by a streetlight
    paperRect(ctx, -200, TOP - 40, VIEW_W + 400, 460, '#242a3d', 21, 1, { shadow: 0, edge: 0 });
    windows(ctx, 20, -80, 1240, 380, 7, 3, 0.22, 55, '#e9c07a');
    paperRect(ctx, -200, 430, VIEW_W + 400, 340, '#33343e', 22, 0.9, { shadow: 0, edge: 0 });

    // the sign, cropped by the frame the way a wide lens would
    paperText(ctx, 'CUCKSTAR', 940, 300, 120, 'rgba(242,217,166,0.16)', {
      align: 'center',
      stroke: null,
      shadow: 0,
    });

    figure(ctx, LUCIA, 470, 646, 2.0, 0.16, false);
    figure(ctx, JASON, 830, 650, 2.1, -0.12, false);

    // bolt cutters hanging from his hand
    ctx.save();
    ctx.translate(852, 556);
    ctx.rotate(-0.55);
    paperRect(ctx, -10, -5, 132, 9, '#8f97a8', 301, 0.4, { shadow: 0.3, edge: 1 });
    paperRect(ctx, -10, 5, 132, 9, '#8f97a8', 302, 0.4, { shadow: 0.3, edge: 1 });
    paperRect(ctx, 118, -8, 22, 26, '#b9c0cd', 303, 0.4, { shadow: 0.2, edge: 1 });
    ctx.restore();

    nightGrade(ctx, 0.55);
    glow(ctx, 380, 120, 420, 'rgba(240,196,128,0.14)', 1);

    // The caption the shot is showing, from the table the mumble reads too.
    const cap = coupleCaption(t);
    if (cap) this.cap = cap;
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // The bust
  // ---------------------------------------------------------------------------

  private bust(ctx: CanvasRenderingContext2D, t: number): void {
    const flash = 0.5 + 0.5 * Math.sin(t * 9.4);
    ctx.save();
    camera(ctx, 1.04, jitter(Math.sin(t * 26) * 2.4), jitter(Math.cos(t * 31) * 1.6));
    band(ctx);

    paperRect(ctx, -200, TOP - 40, VIEW_W + 400, 460, '#22283a', 23, 1, { shadow: 0, edge: 0 });
    paperRect(ctx, -200, 430, VIEW_W + 400, 340, '#31323c', 24, 0.9, { shadow: 0, edge: 0 });

    // headlights wash the wall from the right
    const cone = ctx.createLinearGradient(VIEW_W, 260, 460, 560);
    cone.addColorStop(0, 'rgba(255,244,214,0.55)');
    cone.addColorStop(1, 'rgba(255,244,214,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(VIEW_W + 40, 180);
    ctx.lineTo(VIEW_W + 40, 620);
    ctx.lineTo(420, 640);
    ctx.lineTo(420, 200);
    ctx.closePath();
    ctx.fill();

    figure(ctx, LUCIA, 470, 644, 2.0, 0.5, false);
    figure(ctx, JASON, 830, 648, 2.1, 0.42, false);
    cop(ctx, 1108, 644, 1.4, true);
    cop(ctx, 1216, 650, 1.52, true);

    nightGrade(ctx, 0.45);

    // the cherries, and the hard strobe across the whole frame
    glow(ctx, 1180, 210, 320, 'rgba(232,74,64,0.95)', 0.30 + 0.30 * flash);
    glow(ctx, 1180, 210, 320, 'rgba(74,132,232,0.95)', 0.30 + 0.30 * (1 - flash));
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = flash > 0.5 ? 'rgba(220,70,60,0.20)' : 'rgba(70,120,220,0.20)';
    ctx.fillRect(0, TOP, VIEW_W, BOT - TOP);
    ctx.restore();

    // the stamp lands a beat after the light hits
    const stampT = clamp01((t - STAMP_AT) / 0.45);
    if (stampT > 0) {
      ctx.save();
      const sc = 1.25 - 0.25 * easeOut(stampT);
      ctx.translate(CX, MID - 24);
      ctx.rotate(-0.09);
      ctx.scale(sc, sc);
      ctx.globalAlpha = 0.92 * smooth(stampT);
      paperText(ctx, 'BUSTED', 0, 0, 96, 'rgba(226,64,54,0.92)', {
        align: 'center',
        stroke: 'rgba(30,10,8,0.9)',
        shadow: 0.35,
      });
      ctx.restore();
    }

    const pa = smooth((t - 0.9) / 0.4) * (1 - smooth((t - 3.7) / 0.5));
    if (pa > 0.02) this.cap = { speaker: 'PATROL', line: 'Hands where I can see them!', alpha: pa };
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // The back of the cruiser
  // ---------------------------------------------------------------------------

  private cruiser(ctx: CanvasRenderingContext2D, t: number): void {
    const u = t / (CUT.later - CUT.cruiser);
    ctx.save();
    camera(ctx, 1.02 + 0.05 * smooth(u), 0, 0);
    band(ctx);

    // the cabin: a dark shelf with the pair sitting on it
    ctx.fillStyle = '#171a24';
    ctx.fillRect(-200, TOP - 40, VIEW_W + 400, BOT - TOP + 80);
    paperRect(ctx, -200, 520, VIEW_W + 400, 180, '#232735', 12, 0.9, { shadow: 0, edge: 0 });

    // a streetlight sweeping past, the only light in there
    const sweep = ((t * 0.55) % 1.6) - 0.3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(sweep * VIEW_W, 0, sweep * VIEW_W + 420, 0);
    beam.addColorStop(0, 'rgba(240,200,130,0)');
    beam.addColorStop(0.5, 'rgba(240,200,130,0.46)');
    beam.addColorStop(1, 'rgba(240,200,130,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(-200, TOP - 40, VIEW_W + 400, BOT - TOP + 80);
    ctx.restore();

    // the pair, turned to each other
    const turn = smooth((t - 1.2) / 1.1);
    glow(ctx, 640, 470, 380, 'rgba(240,200,130,0.16)', 1);
    figure(ctx, LUCIA, 520, 644, 1.75, -0.34 * turn, false);
    figure(ctx, JASON, 760, 648, 1.8, 0.34 * turn, false);

    // the divider mesh, close to the lens and out of focus
    ctx.save();
    ctx.globalAlpha = 0.55;
    for (let x = -40; x < VIEW_W + 40; x += 34) {
      ctx.fillStyle = '#0e1119';
      ctx.fillRect(x, TOP - 40, 9, BOT - TOP + 80);
    }
    ctx.fillStyle = 'rgba(14,17,25,0.5)';
    ctx.fillRect(-200, TOP - 40, VIEW_W + 400, 34);
    ctx.fillRect(-200, BOT - 40, VIEW_W + 400, 60);
    ctx.restore();

    nightGrade(ctx, 0.62);

    const a1 = smooth((t - 1.5) / 0.4) * (1 - smooth((t - 3.4) / 0.4));
    const a2 = smooth((t - 3.5) / 0.4) * (1 - smooth((t - 5.0) / 0.3));
    if (a1 > 0.02) this.cap = { speaker: 'JASON', line: "So you're the one who was gonna rob them.", alpha: a1 };
    if (a2 > 0.02) this.cap = { speaker: 'LUCIA', line: 'And you are the one who got me caught.', alpha: a2 };
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Six months later
  // ---------------------------------------------------------------------------

  private later(ctx: CanvasRenderingContext2D, t: number): void {
    ctx.save();
    band(ctx);
    const a = smooth(t / 0.7) * (1 - smooth((t - 1.8) / 0.5));
    ctx.globalAlpha = a;
    paperText(ctx, 'S I X   M O N T H S   L A T E R', CX, MID - 6, 30, PAL.paper, {
      align: 'center',
      stroke: null,
      shadow: 0.4,
    });
    const b = smooth((t - 0.9) / 0.7) * (1 - smooth((t - 1.8) / 0.5));
    ctx.globalAlpha = b;
    paperText(ctx, 'S W E A T P O R T   ·   F L O R I D A - I S H', CX, MID + 46, 13, PAL.kraft, {
      align: 'center',
      stroke: null,
      shadow: 0,
    });
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Title
  // ---------------------------------------------------------------------------

  private title(ctx: CanvasRenderingContext2D, t: number): void {
    const u = t / (CUT.credits - CUT.title);
    ctx.save();
    camera(ctx, 1.05 + 0.06 * smooth(u), 0, 0);
    band(ctx);

    // the poster paper: a warm wash with the grain of the sheet showing
    const g = ctx.createLinearGradient(0, TOP, 0, BOT);
    g.addColorStop(0, '#2a2622');
    g.addColorStop(0.55, '#3b332c');
    g.addColorStop(1, '#241f1b');
    ctx.fillStyle = g;
    ctx.fillRect(-100, TOP - 20, VIEW_W + 200, BOT - TOP + 40);
    glow(ctx, CX, MID - 40, 460, 'rgba(227,178,60,0.16)', 1);

    // The type lands with the sting, so the title arrives out of the silence.
    const inT = smooth(t / TITLE_AT);
    ctx.save();
    ctx.globalAlpha = inT;
    ctx.translate(CX, MID - 26);
    ctx.rotate(-0.018);
    // the studio rides on the poster itself, above the title
    paperText(ctx, 'D I G I T A L   K I L L E R   E N T E R T A I N M E N T', 0, -132, 15, PAL.kraft, {
      align: 'center',
      stroke: null,
      shadow: 0.25,
    });
    paperRect(ctx, -178, -116, 356, 2, 'rgba(216,198,164,0.55)', 77, 0.6, {
      shadow: 0,
      edge: 0,
    });
    paperText(ctx, 'PAPER', 0, -6, 124, PAL.paper, {
      align: 'center',
      stroke: '#171310',
      shadow: 0.55,
    });
    paperText(ctx, 'RIOT', 0, 96, 124, PAL.mustard, {
      align: 'center',
      stroke: '#171310',
      shadow: 0.55,
    });
    ctx.restore();

    const sub = smooth((t - 1.2) / 0.8);
    ctx.save();
    ctx.globalAlpha = sub * 0.95;
    paperText(ctx, 'S W E A T P O R T   ·   F L O R I D A - I S H', CX, MID + 148, 12, PAL.kraft, {
      align: 'center',
      stroke: null,
      shadow: 0.3,
    });
    ctx.restore();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Credits
  // ---------------------------------------------------------------------------

  private credits(ctx: CanvasRenderingContext2D, t: number): void {
    let y = BOT + 40 - t * CRAWL_SPEED;
    ctx.save();
    band(ctx);
    for (const r of CREDITS) {
      if (y > TOP - 80 && y < BOT + 80) {
        // fades at the edges of the band, the way a crawl does on film
        const edge = Math.min(smooth((y - TOP) / 70), smooth((BOT - y) / 70));
        ctx.globalAlpha = edge;
        paperText(ctx, r.text, CX, y, r.size, r.fill, {
          align: 'center',
          stroke: null,
          shadow: 0.25,
        });
      }
      y += r.gap;
    }
    ctx.restore();

    // once the last card has gone by, hold the black for a beat
    const fade = smooth((t - (CRAWL_LEN / CRAWL_SPEED + 0.6)) / 0.9);
    if (fade > 0) {
      ctx.fillStyle = `rgba(0,0,0,${fade})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  // ---------------------------------------------------------------------------

  private filmGrain(ctx: CanvasRenderingContext2D): void {
    this.grain ??= makeGrain();
    const size = this.grain.width;
    const ox = -Math.floor(hash(this.t * 91.3) * size);
    const oy = -Math.floor(hash(this.t * 57.7 + 3) * size);
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.14;
    for (let x = ox; x < VIEW_W; x += size) {
      for (let y = oy + TOP; y < BOT; y += size) {
        ctx.drawImage(this.grain, x, y);
      }
    }
    ctx.restore();
  }

  private hint(ctx: CanvasRenderingContext2D, t: number): void {
    const a = smooth(t / 0.6) * (1 - smooth((t - 3.0) / 1.0)) * 0.55;
    if (a <= 0.01) return;
    // The first click buys the sound, so say so rather than pretend it skips.
    const line =
      !this.armed && SETTINGS.sound
        ? 'CLICK FOR SOUND   ·   ANY KEY TO SKIP'
        : 'CLICK OR PRESS ANY KEY TO SKIP';
    ctx.save();
    ctx.globalAlpha = a;
    paperText(ctx, line, VIEW_W - 26, VIEW_H - 24, 11, PAL.kraft, {
      align: 'right',
      stroke: null,
      shadow: 0,
    });
    ctx.restore();
  }
}
