// Everything that makes a flat fill look like a piece of construction paper
// glued onto a sheet: wobbly hand-cut contours, a hard offset shadow, a
// slightly darker cut edge, and a grain overlay.

export type Pt = [number, number];

/** Deterministic 0..1 noise, so a piece keeps the same cut on every frame. */
export function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Darken (amt < 0) or lighten (amt > 0) a #rrggbb colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amt < 0) {
    const k = 1 + amt;
    r *= k;
    g *= k;
    b *= k;
  } else {
    r += (255 - r) * amt;
    g += (255 - g) * amt;
    b += (255 - b) * amt;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function trace(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** Nudge every vertex so no edge is ruler-straight. */
export function wobble(pts: Pt[], amp: number, seed: number): Pt[] {
  const out: Pt[] = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const a = hash(seed * 3.13 + i * 7.31) * Math.PI * 2;
    const m = amp * (0.3 + hash(seed * 1.77 + i * 3.77) * 0.7);
    out[i] = [pts[i][0] + Math.cos(a) * m, pts[i][1] + Math.sin(a) * m];
  }
  return out;
}

export function rectPts(x: number, y: number, w: number, h: number, seg = 4): Pt[] {
  const pts: Pt[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 0; i < seg; i++) {
      const t = i / seg;
      pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
  };
  edge(x, y, x + w, y);
  edge(x + w, y, x + w, y + h);
  edge(x + w, y + h, x, y + h);
  edge(x, y + h, x, y);
  return pts;
}

export function ellipsePts(cx: number, cy: number, rx: number, ry: number, seg = 20): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

export function starPts(
  cx: number,
  cy: number,
  r: number,
  spikes: number,
  seed: number,
  inner = 0.42,
): Pt[] {
  const pts: Pt[] = [];
  const n = spikes * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = i % 2 === 0 ? r * (0.72 + hash(seed + i) * 0.55) : r * inner * (0.8 + hash(seed + i * 2) * 0.4);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

/** Global switch for the hard offset shadow every cutout carries. */
let useShadows = true;

export function setShadows(on: boolean): void {
  useShadows = on;
}

const LUMA = new Map<string, number>();

/** Rough 0..1 brightness of a css fill, so the pale cut edge can follow it. */
function luma(col: string): number {
  let v = LUMA.get(col);
  if (v !== undefined) return v;
  v = 0.55;
  if (col[0] === '#') {
    const hex = col.length === 4 ? col[1] + col[1] + col[2] + col[2] + col[3] + col[3] : col.slice(1);
    const n = parseInt(hex, 16);
    if (!Number.isNaN(n)) {
      v = (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
    }
  } else if (col.startsWith('rgb')) {
    const m = col.match(/\d+\.?\d*/g);
    if (m && m.length >= 3) {
      v = (Number(m[0]) * 0.299 + Number(m[1]) * 0.587 + Number(m[2]) * 0.114) / 255;
    }
  }
  LUMA.set(col, v);
  return v;
}

export interface PaperOpts {
  /** Shadow strength, 0 disables it. */
  shadow?: number;
  /** Cut-edge stroke width. */
  edge?: number;
  /** Stroke colour, or null for no edge at all. */
  stroke?: string | null;
}

export function paper(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  fill: string,
  opts: PaperOpts = {},
): void {
  // One contour, four passes: the shadow, the fill, the ink edge and the two
  // cut edges are all this same outline. Built once as a Path2D it is walked by
  // the canvas one time instead of once per pass, which is where a cut-out's
  // cost goes.
  const path = new Path2D();
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
  path.closePath();

  const shadow = useShadows ? (opts.shadow ?? 0.2) : 0;
  if (shadow > 0) {
    ctx.save();
    ctx.translate(3, 4);
    ctx.fillStyle = `rgba(40,33,26,${shadow})`;
    ctx.fill(path);
    ctx.restore();
  }
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (opts.stroke !== null) {
    ctx.strokeStyle = opts.stroke ?? shade(fill, -0.28);
    ctx.lineWidth = opts.edge ?? 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke(path);

    // A cut piece of card has thickness: a pale edge where the light strikes it
    // and a darker one where it turns away. Skipped on tiny pieces, where the
    // two edges would only muddy the silhouette.
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of pts) {
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
    if (x1 - x0 > 12 && y1 - y0 > 12) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.translate(-0.9, -1.2);
      ctx.strokeStyle = `rgba(255,250,238,${0.13 + 0.2 * luma(fill)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke(path);
      ctx.translate(1.9, 2.4);
      ctx.strokeStyle = 'rgba(42,32,24,0.15)';
      ctx.lineWidth = 2;
      ctx.stroke(path);
      ctx.restore();
    }
  }
}

export function paperRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  seed = 1,
  amp = 1.1,
  opts: PaperOpts = {},
): void {
  paper(ctx, wobble(rectPts(x, y, w, h, 4), amp, seed), fill, opts);
}

export function paperEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  seed = 1,
  amp = 0.9,
  seg = 20,
  opts: PaperOpts = {},
): void {
  paper(ctx, wobble(ellipsePts(cx, cy, rx, ry, seg), amp, seed), fill, opts);
}

/**
 * Tileable construction-paper texture: the uneven tone of a pressed sheet, the
 * tooth of the surface, and a few loose fibres. It is built around neutral grey
 * so that composited with 'overlay' it adds texture without shifting colour.
 */
export function makeGrain(): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;

  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);

  // Slow blooms of tone, wrapped in a 3x3 grid so the tile repeats seamlessly.
  for (let i = 0; i < 190; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = size * (0.05 + Math.random() * 0.2);
    const up = Math.random() > 0.45;
    const strength = 0.06 + Math.random() * 0.13;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = x + ox * size;
        const cy = y + oy * size;
        const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        grd.addColorStop(0, up ? `rgba(255,255,255,${strength})` : `rgba(0,0,0,${strength})`);
        grd.addColorStop(1, 'rgba(128,128,128,0)');
        g.fillStyle = grd;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }

  // The tooth: fine per-pixel grain, kept low so it reads as paper on a sheet
  // rather than static crawling over the sky.
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 6;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);

  // Loose fibres lying on the surface.
  for (let i = 0; i < 640; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = Math.random() * Math.PI * 2;
    const len = 4 + Math.random() * 26;
    const bend = (Math.random() - 0.5) * 6;
    g.strokeStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
    g.lineWidth = Math.random() > 0.8 ? 1.1 : 0.7;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(a) * len * 0.5 + bend,
      y + Math.sin(a) * len * 0.5 - bend,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
    );
    g.stroke();
  }

  return c;
}

export interface TextOpts {
  align?: CanvasTextAlign;
  rot?: number;
  stroke?: string | null;
  shadow?: number;
  weight?: number;
}

/** Cut-out lettering: offset shadow, flat fill, dark cut edge. */
export function paperText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  opts: TextOpts = {},
): void {
  ctx.save();
  ctx.translate(x, y);
  if (opts.rot) ctx.rotate(opts.rot);
  ctx.font = `${opts.weight ?? 900} ${size}px "Arial Black", "Arial Bold", Impact, sans-serif`;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  const shadow = useShadows ? (opts.shadow ?? 0.3) : 0;
  if (shadow > 0) {
    ctx.fillStyle = `rgba(40,33,26,${shadow})`;
    ctx.fillText(text, 3, 4);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  if (opts.stroke !== null) {
    ctx.strokeStyle = opts.stroke ?? shade(fill, -0.42);
    ctx.lineWidth = Math.max(1.5, size * 0.045);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, 0, 0);
  }
  ctx.restore();
}
