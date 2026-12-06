// Florida weather: muggy mornings, then in the afternoon the sky piles up in
// minutes, a squall leans across the county, dumps for a minute and blows
// through, leaving the sun and a rainbow. Night storms are rarer and quieter.
//
// Intensities are eased, never switched, so the set changes like a painted
// backdrop being cross-faded: cloud comes first, rain follows, the wind leans
// the drops over, and lightning is a hard flash with a bolt over the scenery.

import { HORIZON, VIEW_W } from './config';
import { Sky, mixHex } from './daylight';
import { hash } from './paper';
import { Cam, fillPitched, projectAt, projectGround, skyX } from './renderer';

const TAU = Math.PI * 2;
const DROPS = 760;
/** Drops only exist this far around the player, so the count buys real density. */
const DROP_FIELD = 760;
/** Beyond this the drops are drawn but not simulated. */
const VIEW_RANGE = 520;
const SPLASH_LIFE = 0.42;
/** How far from the camera a landing drop still leaves a ring. */
const SPLASH_RANGE = 260;

/** Storm colour the sky is mixed toward as the cloud thickens. */
const STORM_TOP = '#5c6474';
/**
 * The horizon under a squall is a pale band, not a dark one: a dark deck needs
 * something to be dark against, and at night the base palette's clouds already
 * ride above the sky, so a dark horizon would swallow them whole.
 */
const STORM_BOTTOM = '#6d7887';
/** The deck's own stock in a squall. Dark enough to read against that band. */
const STORM_CLOUD = '#3f4650';

interface Drop {
  x: number;
  z: number;
  y: number;
  /** Fall speed in units per second. */
  v: number;
  /** Length of the streak, in world units. */
  len: number;
}

interface Splash {
  x: number;
  z: number;
  age: number;
}

type Phase = 'clear' | 'clouding' | 'downpour' | 'easing';

/** Eased approach, framerate independent: `k` is how fast it chases, per second. */
const ease = (v: number, target: number, k: number, dt: number): number =>
  v + (target - v) * Math.min(1, dt * k);

export class Weather {
  /** 0..1 rain strength; the game also closes its draw distance with it. */
  rain = 0;
  /** True for the one frame a bolt lands, so the world can shake. */
  struck = false;

  private phase: Phase = 'clear';
  private cloud = 0;
  private wind = 0;
  private flash = 0;
  private phaseT = 0;
  private nextIn = this.wait();
  private windAng = 0;
  private strikeIn = 0;
  private boltLife = 0;
  private boltAz = 0;
  private boltSeed = 0;
  private camX = 0;
  private camZ = 300;
  private drops: Drop[] = [];
  private splashes: Splash[] = [];

  reset(): void {
    this.phase = 'clear';
    this.rain = 0;
    this.cloud = 0;
    this.wind = 0;
    this.flash = 0;
    this.struck = false;
    this.phaseT = 0;
    this.nextIn = this.wait();
    this.strikeIn = 0;
    this.boltLife = 0;
    this.drops = [];
    this.splashes = [];
  }

  update(dt: number, hour: number, cam: Cam): void {
    this.struck = false;
    // The drop field is seeded and followed here, in the simulation: render only
    // ever reads it.
    this.follow(cam);
    this.phaseT -= dt;
    this.cycle(dt, hour, cam.yaw);
    this.decay(dt);
    this.fall(dt);
  }

  /**
   * Weather switched off in the graphics settings: let whatever is falling blow
   * itself out, then sit quiet until it is turned back on.
   */
  calm(dt: number): void {
    this.struck = false;
    this.rain = ease(this.rain, 0, 2, dt);
    this.cloud = ease(this.cloud, 0, 1.5, dt);
    this.wind = ease(this.wind, 0, 1.5, dt);
    this.decay(dt);
    this.fall(dt);
    this.phase = 'clear';
    this.phaseT = 0;
    this.nextIn = this.wait();
  }

  /**
   * How hard the wind would lean a tree across the view, -1..1 toward screen
   * right, so palms can bend the way the rain is falling.
   */
  lean(yaw: number): number {
    return this.wind * Math.cos(this.windAng + yaw);
  }

  /** How hard the squall blows, 0..1: what the cloud bank drifts on. */
  get blow(): number {
    return Math.min(1, this.wind);
  }

  /** How thick the cloud deck is, 0..1. */
  get cover(): number {
    return Math.min(1, this.cloud);
  }

  /** The sky with the squall mixed into it: slate overhead, sun put out. */
  tint(sky: Sky): Sky {
    const c = Math.min(1, this.cloud);
    if (c < 0.01 && this.flash < 0.01) return sky;
    const out: Sky = { ...sky };
    out.top = mixHex(sky.top, STORM_TOP, 0.66 * c);
    out.bottom = mixHex(sky.bottom, STORM_BOTTOM, 0.55 * c);
    out.haze = mixHex(sky.bottom, STORM_TOP, 0.5 * c);
    out.cloud = mixHex(sky.cloud, STORM_CLOUD, 0.72 * c);
    out.hillFar = mixHex(sky.hillFar, '#4c5462', 0.45 * c);
    out.hill = mixHex(sky.hill, '#3e4653', 0.5 * c);
    out.gel = mixHex(sky.gel, '#39414f', 0.6 * this.rain);
    out.gelA = Math.min(0.72, sky.gelA + 0.2 * this.rain);
    out.sunAlpha = sky.sunAlpha * (1 - 0.88 * c);
    out.moonAlpha = sky.moonAlpha * (1 - 0.9 * c);
    out.stars = sky.stars * (1 - 0.85 * c);
    if (this.flash > 0.01) {
      // A strike lights the sheet from behind.
      out.top = mixHex(out.top, '#eef4ff', this.flash * 0.75);
      out.bottom = mixHex(out.bottom, '#e7eefb', this.flash * 0.7);
      out.cloud = mixHex(out.cloud, '#f5f8ff', this.flash * 0.85);
      out.hillFar = mixHex(out.hillFar, '#dbe5f2', this.flash * 0.45);
      out.hill = mixHex(out.hill, '#d2dcea', this.flash * 0.4);
    }
    return out;
  }

  /**
   * The arch of a sun shower: rain still falling while the sun is back out, so
   * it stands opposite the sun. Painted with the backdrop, behind the scenery.
   */
  drawRainbow(ctx: CanvasRenderingContext2D, yaw: number, sky: Sky): void {
    if (this.rain <= 0.06 || this.rain >= 0.75 || sky.sunAlpha <= 0.15) return;
    const x = skyX(yaw, sky.sunAz + Math.PI);
    if (x < -420 || x > VIEW_W + 420) return;
    const bands = ['#cf5049', '#dd9450', '#e5cd6a', '#86b06a', '#5f95ba', '#7b6fa4'];
    ctx.save();
    ctx.globalAlpha = Math.min(0.34, this.rain * 0.8) * sky.sunAlpha;
    ctx.lineWidth = 8;
    for (let i = 0; i < bands.length; i++) {
      ctx.strokeStyle = bands[i];
      ctx.beginPath();
      ctx.arc(x, HORIZON + 34, 268 - i * 8, Math.PI * 1.03, Math.PI * 1.97);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The strike itself, over the scenery so it reads across the county. */
  drawBolt(ctx: CanvasRenderingContext2D, yaw: number): void {
    if (this.boltLife <= 0) return;
    const x = skyX(yaw, this.boltAz);
    if (x < -200 || x > VIEW_W + 200) return;
    const top = HORIZON - 300;
    const bot = HORIZON + 30;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      const jag = (hash(this.boltSeed + i * 3.1) - 0.5) * 110 * Math.sin(Math.PI * t);
      pts.push([x + jag, top + (bot - top) * t]);
    }
    const line = (color: string, width: number): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
    };
    ctx.save();
    ctx.globalAlpha = Math.min(1, this.boltLife * 7);
    ctx.lineCap = 'round';
    line('rgba(210,226,255,0.55)', 9);
    line('#f7faff', 3);
    ctx.restore();
  }

  /** Everything the squall puts in front of the camera: gloom, drops, flashes. */
  draw(ctx: CanvasRenderingContext2D, cam: Cam): void {
    const rain = this.rain;
    if (rain > 0.02) {
      // Rain takes the sun out of the paper without washing the drawing out.
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(148,156,168,${(0.22 * rain).toFixed(3)})`;
      fillPitched(ctx);
      ctx.restore();

      const n = Math.min(this.drops.length, Math.round(DROPS * rain));
      const slant = this.wind * 0.4;
      const sx = Math.cos(this.windAng) * slant;
      const sz = Math.sin(this.windAng) * slant;
      const alpha = Math.min(0.8, rain);
      ctx.save();
      ctx.strokeStyle = '#dfe7f0';
      ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const d = this.drops[i];
        const a = projectAt(cam, d.x, d.z, d.y);
        if (!a || a.dz > VIEW_RANGE) continue;
        if (a.x < -30 || a.x > VIEW_W + 30) continue;
        const b = projectAt(cam, d.x - sx * d.len, d.z - sz * d.len, d.y + d.len);
        if (!b) continue;
        // Near drops would stretch into scratches: the paper squall keeps its
        // strokes short and lets the count carry the weight.
        const run = Math.hypot(b.x - a.x, b.y - a.y);
        const k = run > 110 ? 110 / run : 1;
        ctx.globalAlpha = alpha * Math.max(0.22, 1 - a.dz / VIEW_RANGE);
        ctx.lineWidth = 1 + Math.min(1.6, 200 / a.dz);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
        ctx.stroke();
      }
      ctx.restore();

      // Where the drops meet the road.
      ctx.save();
      ctx.strokeStyle = '#e6edf5';
      ctx.lineWidth = 1.2;
      const ringAlpha = 0.5 * Math.min(1, rain);
      for (const s of this.splashes) {
        const p = projectGround(cam, s.x, s.z);
        if (p.dz > 420) continue;
        const k = s.age / SPLASH_LIFE;
        const r = (1.2 + k * 4.2) * p.s;
        ctx.globalAlpha = (1 - k) * ringAlpha;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.flash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(216,230,255,${(this.flash * 0.3).toFixed(3)})`;
      fillPitched(ctx);
      ctx.restore();
    }
  }

  /** Afternoon storms, the Florida way; a quiet night only now and then. */
  private chance(hour: number): number {
    if (hour >= 13 && hour < 20) return 0.9;
    if (hour >= 20 && hour < 23) return 0.45;
    if (hour >= 9) return 0.3;
    return 0.12;
  }

  /** Seconds of clear sky between storms. */
  private wait(): number {
    return 18 + Math.random() * 30;
  }

  /** The storm cycle: build, pour, blow through, wait again. */
  private cycle(dt: number, hour: number, yaw: number): void {
    switch (this.phase) {
      case 'clear':
        this.nextIn -= dt;
        this.cloud = ease(this.cloud, 0, 0.8, dt);
        this.rain = ease(this.rain, 0, 1.5, dt);
        this.wind = ease(this.wind, 0, 1, dt);
        if (this.nextIn > 0) break;
        if (Math.random() < this.chance(hour)) {
          this.phase = 'clouding';
          this.phaseT = 5 + Math.random() * 7;
          this.windAng = Math.random() * TAU;
        } else {
          this.nextIn = this.wait();
        }
        break;
      case 'clouding':
        this.cloud = ease(this.cloud, 1, 0.9, dt);
        this.rain = ease(this.rain, 0.2, 1.2, dt);
        this.wind = ease(this.wind, 0.6, 0.7, dt);
        if (this.phaseT <= 0) {
          this.phase = 'downpour';
          this.phaseT = 40 + Math.random() * 50;
          this.strikeIn = 0.6;
        }
        break;
      case 'downpour':
        this.cloud = ease(this.cloud, 1, 2, dt);
        this.rain = ease(this.rain, 1, 1.4, dt);
        this.wind = ease(this.wind, 1, 1, dt);
        this.strikeIn -= dt;
        if (this.strikeIn <= 0) {
          this.strike(yaw);
          this.strikeIn = 2.2 + Math.random() * 5.5;
        }
        if (this.phaseT <= 0) {
          this.phase = 'easing';
          this.phaseT = 6 + Math.random() * 8;
        }
        break;
      case 'easing':
        this.cloud = ease(this.cloud, 0.35, 0.7, dt);
        this.rain = ease(this.rain, 0.12, 1.1, dt);
        this.wind = ease(this.wind, 0.25, 0.8, dt);
        if (this.phaseT <= 0) {
          this.phase = 'clear';
          this.nextIn = this.wait();
        }
        break;
    }
  }

  /** Lightning fades in a blink; the bolt itself barely outlives the flash. */
  private decay(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 6.5);
    this.boltLife = Math.max(0, this.boltLife - dt);
  }

  /** Drops fall, land as rings near the camera, and respawn overhead. */
  private fall(dt: number): void {
    if (this.rain < 0.02) {
      this.drops = [];
      this.splashes = [];
      return;
    }
    if (this.drops.length === 0) {
      for (let i = 0; i < DROPS; i++) this.drops.push(this.seed(true));
    }
    const drift = this.wind * 110 * dt;
    const dx = Math.cos(this.windAng) * drift;
    const dz = Math.sin(this.windAng) * drift;
    for (const d of this.drops) {
      d.y -= d.v * dt;
      d.x += dx;
      d.z += dz;
      if (d.y > 0) continue;
      // Only drops landing within sight of the camera leave a ring.
      if (
        this.splashes.length < 60 &&
        Math.hypot(d.x - this.camX, d.z - this.camZ) < SPLASH_RANGE
      ) {
        this.splashes.push({ x: d.x, z: d.z, age: 0 });
      }
      this.place(d, false);
    }
    for (const s of this.splashes) s.age += dt;
    this.splashes = this.splashes.filter((s) => s.age < SPLASH_LIFE);
  }

  /** A new drop; `anywhere` spreads the first field through the whole sky. */
  private seed(anywhere: boolean): Drop {
    const d: Drop = { x: 0, z: 0, y: 0, v: 0, len: 0 };
    this.place(d, anywhere);
    return d;
  }

  /** Drops live around the player, so they are placed off the camera. */
  private place(d: Drop, anywhere: boolean): void {
    d.x = this.camX + (Math.random() - 0.5) * DROP_FIELD;
    d.z = this.camZ + (Math.random() - 0.5) * DROP_FIELD;
    d.y = anywhere ? Math.random() * 620 : 420 + Math.random() * 300;
    d.v = 760 + Math.random() * 460;
    d.len = 24 + Math.random() * 30;
  }

  /** Point the drop field at wherever the player is now. */
  private follow(cam: Cam): void {
    const moved = Math.hypot(cam.x - this.camX, cam.z - this.camZ);
    this.camX = cam.x;
    this.camZ = cam.z;
    if (moved <= 400) return;
    const edge = DROP_FIELD * 0.7;
    for (const d of this.drops) {
      if (Math.abs(d.x - cam.x) > edge || Math.abs(d.z - cam.z) > edge) this.place(d, false);
    }
  }

  private strike(yaw: number): void {
    // Mostly close enough to be seen, sometimes a county away.
    this.boltAz = yaw + (Math.random() - 0.5) * 1.9;
    this.boltSeed = Math.floor(Math.random() * 997);
    this.boltLife = 0.24;
    this.flash = 1;
    this.struck = true;
  }
}
