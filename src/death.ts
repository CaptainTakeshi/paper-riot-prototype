// The death screen. Like a modern open-world game: the world drains of colour,
// the frame goes cinematic, and the wordmark lands over a red torn band before
// the score and the hospital bill fade in.
import { PAL, VIEW_H, VIEW_W } from './config';
import { hash, paper, paperText, paperRect } from './paper';

export interface DeathState {
  /** Seconds since the player went down. */
  t: number;
  score: number;
  bodies: number;
  /** What the hospital charges for putting you back together. */
  bill: number;
  place: string;
  /** Best-of across every run, so the sheet still has a mark on it. */
  career: { bestScore: number; bestWave: number };
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (v: number): number => 1 - Math.pow(1 - clamp01(v), 3);

const TITLE = 'TORN APART';
const TITLE_SIZE = 104;
const BAND_Y = 246;
const BAND_H = 132;

export function drawDeath(ctx: CanvasRenderingContext2D, s: DeathState): void {
  const kill = clamp01(s.t / 0.7);

  // Half the picture is drained out of the paper before anything is written.
  ctx.save();
  ctx.globalCompositeOperation = 'saturation';
  ctx.globalAlpha = kill;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.28 * kill;
  ctx.fillStyle = '#120d0a';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();

  // The edges crush in, and a little blood sits in the bottom of the frame.
  const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H * 0.52, VIEW_H * 0.24, VIEW_W / 2, VIEW_H * 0.52, VIEW_H * 0.98);
  g.addColorStop(0, 'rgba(10,7,6,0)');
  g.addColorStop(1, `rgba(10,7,6,${0.84 * kill})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const blood = ctx.createLinearGradient(0, VIEW_H * 0.55, 0, VIEW_H);
  blood.addColorStop(0, 'rgba(120,20,16,0)');
  blood.addColorStop(1, `rgba(110,18,14,${0.22 * kill})`);
  ctx.fillStyle = blood;
  ctx.fillRect(0, VIEW_H * 0.55, VIEW_W, VIEW_H * 0.45);

  // Cinematic bars slide in from above and below.
  const bar = 92 * ease(clamp01((s.t - 0.3) / 0.5));
  if (bar > 0.5) {
    ctx.fillStyle = '#0f0b09';
    ctx.fillRect(0, 0, VIEW_W, bar);
    ctx.fillRect(0, VIEW_H - bar, VIEW_W, bar);
  }

  // The red band, torn across the sheet.
  const bandIn = ease(clamp01((s.t - 0.5) / 0.45));
  if (bandIn > 0.01) {
    const h = BAND_H * bandIn;
    const y = BAND_Y + (BAND_H - h) * 0.5;
    const top: [number, number][] = [];
    const bottom: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      top.push([-20 + (i / 10) * (VIEW_W + 40), y + (hash(i * 3.1 + 7) - 0.5) * 9]);
    }
    for (let i = 10; i >= 0; i--) {
      bottom.push([-20 + (i / 10) * (VIEW_W + 40), y + h + (hash(i * 5.3 + 2) - 0.5) * 9]);
    }
    paper(ctx, top.concat(bottom), PAL.red, { shadow: 0, stroke: null });
    paperRect(ctx, -20, y - 4, VIEW_W + 40, 5, PAL.cream, 4301, 0.4, { shadow: 0, stroke: null });
    paperRect(ctx, -20, y + h - 1, VIEW_W + 40, 5, PAL.cream, 4302, 0.4, { shadow: 0, stroke: null });

    // Big cut-out letters, each one dropped in a beat after the last.
    ctx.font = `900 ${TITLE_SIZE}px "Arial Black", "Arial Bold", Impact, sans-serif`;
    const widths = [...TITLE].map((ch) => ctx.measureText(ch).width * 0.94);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = VIEW_W / 2 - total / 2;
    const baseY = y + h * 0.72;
    for (let i = 0; i < TITLE.length; i++) {
      const w = widths[i];
      const land = ease(clamp01((s.t - 0.62 - i * 0.03) / 0.32));
      const drop = (1 - land) * -70;
      ctx.save();
      ctx.globalAlpha = 0.15 + 0.85 * land;
      paperText(ctx, TITLE[i], x + w / 2, baseY + drop, TITLE_SIZE, i % 4 === 2 ? PAL.mustard : PAL.cream, {
        align: 'center',
        rot: (hash(i * 5.7 + 1.3) - 0.5) * 0.14,
        shadow: 0.5,
        stroke: PAL.black,
      });
      ctx.restore();
      x += w;
    }
  }

  // Score, the bill, and where it happened.
  const info = ease(clamp01((s.t - 1.15) / 0.5));
  if (info > 0.01) {
    ctx.save();
    ctx.globalAlpha = info;
    paperText(ctx, `${s.place}`, VIEW_W / 2, 432, 14, PAL.kraftDark, {
      align: 'center',
      shadow: 0.4,
      stroke: null,
    });
    paperText(ctx, `SCORE  ${s.score}     ·     BODIES  ${s.bodies}`, VIEW_W / 2, 486, 26, PAL.cream, {
      align: 'center',
      shadow: 0.5,
      stroke: PAL.black,
    });
    paperText(ctx, `MEDICAL BILLS  -$${s.bill}`, VIEW_W / 2, 526, 19, PAL.mustard, {
      align: 'center',
      shadow: 0.45,
      stroke: PAL.black,
    });
    paperText(
      ctx,
      `BEST  ${s.career.bestScore}  ·  WAVE ${s.career.bestWave}`,
      VIEW_W / 2,
      558,
      13,
      PAL.kraftDark,
      { align: 'center', shadow: 0.3, stroke: null },
    );
    ctx.restore();
  }

  // Prompt, once the beat has landed.
  const prompt = clamp01((s.t - 1.5) / 0.4);
  if (prompt > 0.01) {
    const pulse = 0.6 + 0.4 * Math.sin(s.t * 4.4);
    ctx.save();
    ctx.globalAlpha = prompt * pulse;
    paperText(ctx, 'ENTER   RESPAWN', VIEW_W / 2, VIEW_H - 128, 32, PAL.cream, {
      align: 'center',
      shadow: 0.5,
      stroke: PAL.black,
    });
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = prompt * 0.7;
    paperText(ctx, 'OR CLICK ANYWHERE', VIEW_W / 2, VIEW_H - 98, 12, PAL.kraftDark, {
      align: 'center',
      shadow: 0.3,
      stroke: null,
    });
    ctx.restore();
  }
}
