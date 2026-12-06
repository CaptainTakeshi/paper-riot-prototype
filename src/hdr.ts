// HDR, without a float buffer. A 2D canvas has no headroom above white, so this
// pass fakes the range: it keeps whatever sits above the frame's bright coat,
// adds it back with `lighter` so the sun and the muzzle flash bloom past their
// own value, then shoulders the top end. It runs on the finished world, never on
// the HUD taped over it.
//
// The highlight level follows the paper clock instead of reading the canvas
// back. A synchronous getImageData, even on a tiny meter, waits for the GPU and
// lands as a ~40 ms hole in the frame; the day curve below was measured from the
// raw frame at each hour and is eased just like the old samples were.

/** How far v has risen through the range from..to, held to 0..1. */
const ramp = (v: number, from: number, to: number): number =>
  Math.min(1, Math.max(0, (v - from) / (to - from)));

/** Time constant the level is eased over, so a moving sun cannot pulse. */
const EASE = 0.4;

/** Raw-frame bright coat (top 5%) and median, sampled through the paper day. */
const HOUR_LEVELS: { h: number; top: number; middle: number }[] = [
  { h: 0, top: 0.537, middle: 0.173 },
  { h: 6, top: 0.816, middle: 0.314 },
  { h: 9, top: 0.902, middle: 0.369 },
  { h: 12, top: 0.886, middle: 0.396 },
  { h: 15, top: 0.875, middle: 0.396 },
  { h: 18, top: 0.847, middle: 0.357 },
  { h: 20, top: 0.639, middle: 0.247 },
  { h: 22, top: 0.533, middle: 0.18 },
  { h: 24, top: 0.537, middle: 0.173 },
];

function levelAt(hour: number): { top: number; middle: number } {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < HOUR_LEVELS.length; i++) {
    const b = HOUR_LEVELS[i];
    if (h <= b.h) {
      const a = HOUR_LEVELS[i - 1];
      const t = (h - a.h) / (b.h - a.h);
      return {
        top: a.top + (b.top - a.top) * t,
        middle: a.middle + (b.middle - a.middle) * t,
      };
    }
  }
  return HOUR_LEVELS[HOUR_LEVELS.length - 1];
}
/**
 * Nothing below this is a highlight, however dim the frame is. Without a floor,
 * a night scene's pivot settles under its own sky and the bloom lifts the whole
 * street instead of the streetlights.
 */
const FLOOR = 0.5;
/** How hard the kept highlights are added back: wide halo, then tight burn. */
const GLOW = 0.5;
const BURN = 0.9;

export class Hdr {
  private buf: HTMLCanvasElement | null = null;
  private glow: CanvasRenderingContext2D | null = null;
  /** Pre-blurred half-size copies of the glow, composited without a filter. */
  private halo: HTMLCanvasElement | null = null;
  private haloCtx: CanvasRenderingContext2D | null = null;
  private burn: HTMLCanvasElement | null = null;
  private burnCtx: CanvasRenderingContext2D | null = null;
  /** Eased luminance of the frame's bright coat, the top 5%. */
  private peak = -1;
  /** Eased luminance of the middle of the frame, which a flash cannot move. */
  private mid = 0.5;

  apply(target: CanvasRenderingContext2D, dt = 1 / 60, hour = 17.4): void {
    const canvas = target.canvas;
    const w = canvas.width;
    const h = canvas.height;
    if (w < 32 || h < 32) return;

    // Half size, not a quarter: a lit window or a muzzle flash is a handful of
    // pixels, and a 4x downscale averages them into the dark around them, so the
    // threshold loses the lights it is meant to bloom.
    const bw = Math.max(1, Math.round(w / 2));
    const bh = Math.max(1, Math.round(h / 2));
    let buf = this.buf;
    if (!buf) {
      buf = this.buf = document.createElement('canvas');
      buf.width = bw;
      buf.height = bh;
      this.glow = buf.getContext('2d');

      this.halo = document.createElement('canvas');
      this.halo.width = bw;
      this.halo.height = bh;
      this.haloCtx = this.halo.getContext('2d');

      this.burn = document.createElement('canvas');
      this.burn.width = bw;
      this.burn.height = bh;
      this.burnCtx = this.burn.getContext('2d');
    }
    const bc = this.glow;
    const halo = this.halo;
    const haloCtx = this.haloCtx;
    const burn = this.burn;
    const burnCtx = this.burnCtx;
    if (!bc || !halo || !haloCtx || !burn || !burnCtx) return;
    if (buf.width !== bw || buf.height !== bh) {
      buf.width = bw;
      buf.height = bh;
      halo.width = bw;
      halo.height = bh;
      burn.width = bw;
      burn.height = bh;
    }

    const level = levelAt(hour);
    if (this.peak < 0) {
      this.peak = level.top;
      this.mid = level.middle;
    } else {
      const k = 1 - Math.exp(-dt / EASE);
      this.peak += (level.top - this.peak) * k;
      this.mid += (level.middle - this.mid) * k;
    }

    // The glow is what is left above the bright coat of the frame. The grade
    // follows the middle instead, so a flash cannot darken the world it lights.
    const pivot = Math.min(0.97, Math.max(FLOOR, this.peak));
    const grade = ramp(this.mid, 0.38, 0.55);

    // A true threshold. `contrast` ramps from black, not from its pivot, so the
    // two numbers are solved together to put the black point exactly on the
    // pivot and white on white — nothing dimmer than the pivot reaches the glow.
    const steep = (1 + pivot) / (1 - pivot);
    const lift = 0.5 / steep + 0.5;
    bc.globalCompositeOperation = 'copy';
    bc.filter = `brightness(${lift.toFixed(3)}) contrast(${steep.toFixed(2)}) blur(1px)`;
    bc.drawImage(canvas, 0, 0, bw, bh);
    bc.filter = 'none';
    bc.globalCompositeOperation = 'source-over';

    // Blur the same bright pixels into the two glow scales here, on the small
    // buffers. Running those blurs on the full frame every time was the hitch:
    // the destination was 4x the pixels and the filter re-ran on every present.
    haloCtx.globalCompositeOperation = 'copy';
    haloCtx.filter = 'blur(3px)';
    haloCtx.drawImage(buf, 0, 0);
    haloCtx.filter = 'none';
    haloCtx.globalCompositeOperation = 'source-over';

    burnCtx.globalCompositeOperation = 'copy';
    burnCtx.filter = 'blur(1px)';
    burnCtx.drawImage(buf, 0, 0);
    burnCtx.filter = 'none';
    burnCtx.globalCompositeOperation = 'source-over';

    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);

    // The whole trick: add the highlights back, so what was bright goes past
    // white. That is what the eye reads as range. Two scales, a wide halo under
    // a tight burn: one soft pass just makes a window look like paler paper,
    // while the pair makes it look lit — and both only touch the buffer's own
    // bright pixels, so nothing dim is lifted.
    target.globalCompositeOperation = 'lighter';
    target.globalAlpha = GLOW;
    target.drawImage(halo, 0, 0, w, h);
    target.globalAlpha = BURN;
    target.drawImage(burn, 0, 0, w, h);

    // Shoulder the top end and put a little contrast back, so the frame lands
    // with deeper blacks instead of a uniform lift — but light enough that it
    // deepens the shadows without eating the glow it was just given.
    if (grade > 0.02) {
      target.globalCompositeOperation = 'source-over';
      target.globalAlpha = 1;
      target.filter = `contrast(${(1 + 0.04 * grade).toFixed(3)}) saturate(${(1 + 0.08 * grade).toFixed(3)})`;
      target.drawImage(canvas, 0, 0);
    }

    target.restore();
  }

}
