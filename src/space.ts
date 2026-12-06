// Space weather over Leonida. The county sits far enough south that the sky is
// worth looking up from, and the paper set gets a different show every night:
// the moon keeps its own calendar, some nights an aurora is pinned up behind the
// hills, meteors are torn slivers of foil, and once in a while a comet parks over
// the bay. Everything is seeded off the night number, so a night is a single
// painting that lasts until morning, and the next one is cut from new stock.
//
// Midnight changes the painting without cutting to it. The curtains and the
// comet are permanent rigging that only changes colour and light, which cross-
// fades; the moon keeps the phase it rose with and is re-cut while it is below
// the hills, so no disc ever snaps shape in the middle of the sky.

import { HORIZON, VIEW_W } from './config';
import { Sky, mixHex, skyAt } from './daylight';
import { hash, paper, paperEllipse } from './paper';
import { skyX } from './renderer';

/** Where the paper sky sheet starts, and how tall the band of it is. */
const SKY_TOP = HORIZON - 14;
const SKY_SPAN = 330;

const MINT = '#7fe0b0';
const ROSE = '#f0a8c6';
const VIOLET = '#b8a6f2';
/** Fixed seed for the aurora's cut, so the curtains don't change shape nightly. */
const STRIP_SEED = 37.1;

interface Night {
  /** 0..1 how far the curtain of light leans over the county. */
  aurora: number;
  /** Colour of the aurora strips. */
  hue: string;
  /** The colour that leaks into the night sky behind them. */
  cast: string;
  /** Meteors per second; shower nights are the ones worth a text message. */
  meteors: number;
  /** Moon: 0 new, 0.5 full, 1 new again. */
  phase: number;
  /** 0..1 brightness of the comet camped over the bay, 0 most nights. */
  comet: number;
}

interface Ribbon {
  az: number;
  w: number;
}

interface Shot {
  az: number;
  alt: number;
  /** Direction across the sheet: radians, downward. */
  ang: number;
  /** How far the head has travelled, in sheet pixels. */
  dist: number;
  speed: number;
  len: number;
  age: number;
  max: number;
}
export class Space {
  private night: Night = { aurora: 0, hue: MINT, cast: '#3f9a8c', meteors: 0, phase: 0.5, comet: 0 };
  /** What is actually on the sheet; eased toward the night so midnight fades. */
  private look = { aurora: 0, hue: MINT, cast: '#3f9a8c', comet: 0 };
  /** The phase the moon rose with; only re-cut while it is below the hills. */
  private phaseShown = 0.5;
  /** Permanent rigging: a new night changes the light, never the positions. */
  private ribbons: Ribbon[] = [0, 1, 2, 3].map((i) => ({
    az: i * (Math.PI / 2) + hash(i * 2.3 + 4.7) * 0.8 - 0.3,
    w: 300 + hash(i * 5.1 + 9.3) * 220,
  }));
  private cometAz = -1.6 + hash(7.7) * 2.4;
  private shots: Shot[] = [];
  private index = 1;
  private prevHour = -1;

  constructor() {
    this.setNight(1);
    this.settle();
  }

  reset(): void {
    this.shots.length = 0;
    this.prevHour = -1;
    this.setNight(1);
    this.settle();
  }

  update(dt: number, hour: number): void {
    // Midnight rolls the sky over to a new night's stock.
    if (this.prevHour > 18 && hour < 6) this.setNight(this.index + 1);
    this.prevHour = hour;

    // Ease into it: the aurora and comet cross-fade instead of cutting.
    const k = Math.min(1, dt / 4);
    this.look.aurora += (this.night.aurora - this.look.aurora) * k;
    this.look.comet += (this.night.comet - this.look.comet) * k;
    this.look.hue = mixHex(this.look.hue, this.night.hue, k);
    this.look.cast = mixHex(this.look.cast, this.night.cast, k);

    // The moon is re-cut while it is down, so the disc never snaps in the sky.
    const sky = skyAt(hour);
    if (sky.moonAlt < 0.04) this.phaseShown = this.night.phase;

    // Meteors already in flight finish their arc; only new ones use the new rate.
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.age += dt;
      s.dist += s.speed * dt;
      if (s.age >= s.max) this.shots.splice(i, 1);
    }

    if (sky.stars < 0.25) return;
    const rate = this.night.meteors * sky.stars;
    if (Math.random() < rate * dt) this.shots.push(this.makeShot());
  }

  /**
   * The night's colour cast, plus its moon, folded into the painted sky. The
   * day stays the day; this only nudges the dark end of it.
   */
  tint(sky: Sky): Sky {
    const out: Sky = { ...sky, moonPhase: this.phaseShown };
    const stars = Math.max(0, sky.stars);
    const aurora = this.look.aurora * stars;
    if (aurora > 0.02) {
      const glow = mixHex(this.look.cast, '#6fb7a8', 0.35);
      out.top = mixHex(sky.top, this.look.cast, 0.2 * aurora);
      out.bottom = mixHex(sky.bottom, glow, 0.12 * aurora);
      out.haze = mixHex(sky.haze, glow, 0.1 * aurora);
      out.hillFar = mixHex(sky.hillFar, '#42615e', 0.14 * aurora);
      out.hill = mixHex(sky.hill, '#3a5654', 0.14 * aurora);
    }

    return out;
  }

  /** Everything pinned to the deep sky, behind the sun, moon and clouds. */
  drawDeep(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky, t: number): void {
    this.drawAurora(ctx, yaw, sky, t);
    this.drawComet(ctx, yaw, sky, t);
    this.drawMeteors(ctx, yaw, sky);
  }

  private setNight(n: number): void {
    this.index = n;
    this.night = this.makeNight(n);
  }

  /** Jump straight to the night's look, for a fresh spawn rather than a fade. */
  private settle(): void {
    this.look.aurora = this.night.aurora;
    this.look.comet = this.night.comet;
    this.look.hue = this.night.hue;
    this.look.cast = this.night.cast;
    this.phaseShown = this.night.phase;
  }

  private makeNight(n: number): Night {
    // The first night is the one the radio has been going on about.
    if (n <= 1) {
      return {
        aurora: 0.85,
        hue: MINT,
        cast: '#3f9a8c',
        meteors: 0.5,
        phase: 0.22,
        comet: 0.8,
      };
    }
    const s = n * 9.73;
    const r = hash(s + 0.37);
    const aurora = r > 0.58 ? 0 : r > 0.3 ? 0.22 + hash(s + 1.7) * 0.22 : 0.55 + hash(s + 2.9) * 0.45;
    const tone = Math.floor(hash(s + 4.1) * 3) % 3;
    const hue = [MINT, ROSE, VIOLET][tone];
    const cast = ['#3f9a8c', '#a45d7e', '#6f5fa8'][tone];
    const shower = hash(s + 5.3) > 0.78;
    return {
      aurora,
      hue,
      cast,
      meteors: shower ? 0.5 + hash(s + 5.9) * 0.7 : 0.03 + hash(s + 6.1) * 0.12,
      phase: (0.22 + n * 0.135) % 1,
      comet: hash(s + 6.7) > 0.82 ? 0.4 + hash(s + 7.1) * 0.6 : 0,
    };
  }

  /** Paper curtains hung over the hills, backlit and breathing. */
  private drawAurora(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky, t: number): void {
    const strength = this.look.aurora * Math.min(1, sky.stars * 1.25);
    if (strength < 0.04) return;
    const hue = this.look.hue;
    const pale = mixHex(hue, '#f6fff8', 0.58);
    const seed = STRIP_SEED;

    ctx.save();
    for (let i = 0; i < this.ribbons.length; i++) {
      const { az, w } = this.ribbons[i];
      const x0 = skyX(yaw, az);
      if (x0 < -w || x0 > VIEW_W + w) continue;
      const a = strength * (0.7 + 0.3 * Math.sin(t * 0.33 + i * 2.1));
      const uN = 12;
      const edgeX = (u: number): number =>
        x0 + (u - 0.5) * w + Math.sin(t * 0.55 + u * 5 + i) * 12;
      const topY = (u: number): number =>
        HORIZON - 268 - Math.sin(u * 3.4 + t * 0.42 + i * 1.3) * 46 - Math.sin(u * 8 + t * 0.8) * 10;
      const botY = (u: number): number => HORIZON - 60 - Math.sin(u * 2.6 + t * 0.5 + i) * 30;

      // The sheet the rays are hung on.
      const body: [number, number][] = [];
      for (let k = 0; k <= uN; k++) body.push([edgeX(k / uN), topY(k / uN)]);
      for (let k = uN; k >= 0; k--) body.push([edgeX(k / uN), botY(k / uN)]);
      ctx.globalAlpha = a * 0.18;
      paper(ctx, body, pale, { shadow: 0, stroke: null });

      // Rays: torn strips, each cut to its own length and wider at the hem.
      for (let k = 0; k < 11; k++) {
        const u = (k + 0.55) / 11;
        const px = edgeX(u);
        const bw = w * 0.06 * (0.55 + hash(seed + k * 3.1 + i) * 0.9);
        const yBot = botY(u) + (hash(seed + k * 7.3 + i) - 0.5) * 22;
        const yTop = topY(u) + hash(seed + k * 5.9 + i) * 34 - 8;
        const lean = Math.sin(t * 0.7 + k + i) * 4;
        ctx.globalAlpha = a * (k % 3 === 0 ? 0.34 : 0.24);
        paper(
          ctx,
          [
            [px - bw + lean, yBot],
            [px - bw * 0.28 + lean, yTop],
            [px + bw * 0.28 + lean, yTop - 4],
            [px + bw + lean, yBot],
          ],
          k % 2 ? pale : hue,
          { shadow: 0, stroke: null },
        );
      }
    }
    ctx.restore();
  }

  private drawComet(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky, t: number): void {
    const glow = this.look.comet * Math.min(1, sky.stars * 1.3);
    if (glow < 0.05) return;
    const x = skyX(yaw, this.cometAz + Math.sin(t * 0.015) * 0.05);
    if (x < -260 || x > VIEW_W + 260) return;
    const y = HORIZON - 236 - Math.sin(t * 0.011) * 16;
    const cx = Math.cos(-0.62);
    const cy = Math.sin(-0.62);
    const nx = -cy;
    const ny = cx;
    const len = 150;

    ctx.save();
    ctx.globalAlpha = glow * 0.24;
    paper(
      ctx,
      [
        [x + nx * 22, y + ny * 22],
        [x + cx * len + nx * 34, y + cy * len + ny * 34],
        [x + cx * len - nx * 10, y + cy * len - ny * 10],
        [x - nx * 22, y - ny * 22],
      ],
      '#cfe4ef',
      { shadow: 0, stroke: null },
    );
    ctx.globalAlpha = glow * 0.36;
    paper(
      ctx,
      [
        [x + nx * 9, y + ny * 9],
        [x + cx * len * 0.7 + nx * 8, y + cy * len * 0.7 + ny * 8],
        [x - nx * 9, y - ny * 9],
      ],
      '#eaf6ff',
      { shadow: 0, stroke: null },
    );
    ctx.globalAlpha = glow * 0.4;
    paperEllipse(ctx, x, y, 10, 9, '#dff0f8', 6, 0.9, 12, { shadow: 0, stroke: null });
    ctx.globalAlpha = glow * 0.8;
    paperEllipse(ctx, x, y, 4.5, 4.5, '#f7fbff', 5, 0.5, 12, { shadow: 0, stroke: null });
    ctx.restore();
  }

  private drawMeteors(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky): void {
    if (this.shots.length === 0) return;
    const vis = Math.min(1, sky.stars * 1.4);
    if (vis < 0.05) return;

    ctx.save();
    for (const s of this.shots) {
      const p = Math.min(1, s.age / s.max);
      const fade = Math.sin(Math.PI * p);
      if (fade <= 0.01) continue;
      const x = skyX(yaw, s.az) + Math.cos(s.ang) * s.dist;
      const y = SKY_TOP - s.alt * SKY_SPAN + Math.sin(s.ang) * s.dist;
      const tx = Math.cos(s.ang) * s.len;
      const ty = Math.sin(s.ang) * s.len;
      const nx = -Math.sin(s.ang) * 2.4;
      const ny = Math.cos(s.ang) * 2.4;

      if (x < -220 || x > VIEW_W + 220 || y < -160 || y > HORIZON + 40) continue;
      ctx.globalAlpha = fade * vis;
      paper(
        ctx,
        [
          [x + nx, y + ny],
          [x - tx, y - ty],
          [x - nx, y - ny],
        ],
        '#fff3cf',
        { shadow: 0, stroke: null },
      );
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private makeShot(): Shot {
    const ang = Math.PI / 2 + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.7);
    return {
      az: Math.random() * Math.PI * 2,
      alt: 0.45 + Math.random() * 0.5,
      ang,
      dist: 0,
      speed: 380 + Math.random() * 460,
      len: 50 + Math.random() * 110,
      age: 0,
      max: 0.45 + Math.random() * 0.45,
    };
  }
}
