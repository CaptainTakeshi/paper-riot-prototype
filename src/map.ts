// The map screen: the whole of Sweatport & Leonida on the table, drawn the way
// the GTA VI mapping projects read — a green state on blue water, county blocks,
// a road grid, a legend column and a title block — but cut out of construction
// paper like everything else here. Opened with M; the world holds still.
import { DISTRICTS, PAL, ROADS, ROAD_SPAN, VIEW_H, VIEW_W, WORLD } from './config';
import { ISLANDS, LAND, SEA_LABELS, WATERS } from './geo';
import { plate } from './art';
import { hash, paper, paperEllipse, paperRect, paperText, shade } from './paper';

/** Where the map is looking: a world point in the middle, and how close in. */
export interface MapCam {
  x: number;
  z: number;
  zoom: number;
}

export interface MapView {
  x: number;
  z: number;
  yaw: number;
  hour: number;
  cash: number;
  heat: number;
  district: string;
  cam: MapCam;
  mission: { title: string; x: number; z: number; dist: number; left: number; reward: number } | null;
  cops: { x: number; z: number }[];
  ponds: { x: number; z: number; rx: number; rz: number }[];
}

const SEA = '#a9d6da';
const SEA_INK = 'rgba(43,39,36,0.26)';
const ROUTE = '#1fb2c4';
const MISSION = '#d63a86';

// The sheet sits in the middle of the screen, leaving the left edge for the
// legend and the right edge for the objective.
const L = 592;
const LX = 296;
const LY = 86;

export const MAP_VIEW = { x: LX, y: LY, size: L };
export const MAP_ZOOM_MIN = 1;
export const MAP_ZOOM_MAX = 3.6;

/** World point to screen point, for the camera's current zoom and centre. */
export function mapProject(cam: MapCam, wx: number, wz: number): { x: number; y: number } {
  const half = WORLD / cam.zoom;
  const k = L / (half * 2);
  return { x: LX + (wx - cam.x + half) * k, y: LY + (wz - cam.z + half) * k };
}

/** Screen point back to a world point, so a wheel zoom can hold the cursor. */
export function mapUnproject(cam: MapCam, sx: number, sy: number): { x: number; z: number } {
  const half = WORLD / cam.zoom;
  const k = L / (half * 2);
  return { x: cam.x - half + (sx - LX) / k, z: cam.z - half + (sy - LY) / k };
}

/**
 * How close the map opens. At the minimum zoom the clamp pins the camera to the
 * centre of the state, so opening on the player needs a zoom that can pan.
 */
export const MAP_OPEN_ZOOM = 2;

/**
 * How far the camera may sit from the middle of the world at a given zoom: none
 * at the full zoom-out, where the sheet has to cover the whole state, growing to
 * the edge of the world at the closest zoom so a player on the coast can still
 * be put in the middle. Past the coast there is only paper sea.
 */
export function mapReach(zoom: number): number {
  return (WORLD * (zoom - MAP_ZOOM_MIN)) / (MAP_ZOOM_MAX - MAP_ZOOM_MIN);
}

/**
 * How close the map opens on a player at a given spot: the zoom whose reach
 * holds them in the middle, which is the line above read the other way.
 */
export function mapOpenZoom(x: number, z: number): number {
  const far = Math.max(Math.abs(x), Math.abs(z));
  const zoom = MAP_ZOOM_MIN + (far * (MAP_ZOOM_MAX - MAP_ZOOM_MIN)) / WORLD;
  return Math.min(MAP_ZOOM_MAX, Math.max(MAP_OPEN_ZOOM, zoom));
}

/** Keep the camera inside the state, and the zoom inside its range. */
export function mapClamp(cam: MapCam): void {
  cam.zoom = Math.max(MAP_ZOOM_MIN, Math.min(MAP_ZOOM_MAX, cam.zoom));
  const reach = mapReach(cam.zoom);
  cam.x = Math.max(-reach, Math.min(reach, cam.x));
  cam.z = Math.max(-reach, Math.min(reach, cam.z));
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function clockText(hour: number): string {
  const hh = Math.floor(hour) % 24;
  const mm = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** The little cut-paper arrow used for the player, here and on the radar. */
function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number, size: number, fill: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-yaw);
  ctx.scale(size, size);
  ctx.fillStyle = fill;
  ctx.strokeStyle = PAL.black;
  ctx.lineWidth = 1.4 / size;
  ctx.beginPath();
  ctx.moveTo(0, 1);
  ctx.lineTo(0.55, -0.75);
  ctx.lineTo(0, -0.2);
  ctx.lineTo(-0.55, -0.75);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** One row of the key: a small cut swatch and its label. */
function keyRow(
  ctx: CanvasRenderingContext2D,
  y: number,
  label: string,
  swatch: (x: number, y: number) => void,
): void {
  swatch(48, y - 4);
  paperText(ctx, label, 68, y, 9.5, PAL.black, { shadow: 0, stroke: null });
}

export function drawMapScreen(ctx: CanvasRenderingContext2D, v: MapView): void {
  const cam = v.cam;
  const k = L / ((WORLD / cam.zoom) * 2);

  // Open water, with a few paper curls so the sea is not a flat rectangle.
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.36)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const x = 12 + hash(i * 7.31) * (VIEW_W - 24);
    const y = 10 + hash(i * 3.17 + 4) * (VIEW_H - 20);
    if (x > LX - 40 && x < LX + L + 40 && y > LY - 40 && y < LY + L + 40) continue;
    ctx.beginPath();
    ctx.arc(x, y, 6 + hash(i * 5.13) * 5, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
  }
  ctx.restore();

  // Everything on the sheet is clipped to the map's window, so a zoomed-in
  // sheet runs off the edge instead of over the legend.
  ctx.save();
  ctx.beginPath();
  ctx.rect(LX, LY, L, L);
  ctx.clip();

  // The sea inside the window: one blue sheet, with long swells cut into it.
  paperRect(ctx, LX - 80, LY - 80, L + 160, L + 160, '#a2cfd6', 78, 1, {
    shadow: 0,
    stroke: null,
  });
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 40; i++) {
    const q = mapProject(
      cam,
      -WORLD + hash(i * 2.7 + 1) * WORLD * 2,
      -WORLD + hash(i * 5.9 + 3) * WORLD * 2,
    );
    if (q.x < LX - 24 || q.x > LX + L + 24 || q.y < LY - 24 || q.y > LY + L + 24) continue;
    ctx.beginPath();
    ctx.arc(q.x, q.y, 5 + hash(i * 3.3) * 6, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
  }
  ctx.restore();

  const landPath = () => {
    ctx.beginPath();
    for (const poly of LAND) {
      for (let i = 0; i < poly.length; i++) {
        const q = mapProject(cam, poly[i][0], poly[i][1]);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      }
      ctx.closePath();
    }
  };

  // Sand under the whole state first, so every shore has a beach behind it.
  landPath();
  ctx.fillStyle = PAL.sand;
  ctx.fill();

  ctx.save();
  landPath();
  ctx.clip();

  // Counties: the district paper, lifted for the pale map palette.
  DISTRICTS.forEach((d, i) => {
    const a = mapProject(cam, d.x0, d.z0);
    const b = mapProject(cam, d.x1, d.z1);
    const w = b.x - a.x;
    const h = b.y - a.y;
    ctx.fillStyle = shade(d.ground, 0.36);
    ctx.fillRect(a.x, a.y, w, h);
    ctx.fillStyle = `rgba(250,246,236,${i % 2 ? 0.07 : 0.12})`;
    ctx.fillRect(a.x, a.y, w, h);
  });

  // City lots: rows of little blocks, the way the mapping sheet scribbles
  // downtown. Only inside the city and beach counties, and only once the zoom
  // is close enough for them to be readable.
  {
    for (const d of DISTRICTS) {
      if (d.kind === 'county') continue;
      const step = 300;
      for (let wx = d.x0 + 150; wx < d.x1 - 80; wx += step) {
        for (let wz = d.z0 + 150; wz < d.z1 - 80; wz += step) {
          if (hash(wx * 0.0131 + wz * 0.0217) < 0.4) continue;
          const q = mapProject(cam, wx, wz);
          if (q.x < LX - 10 || q.x > LX + L + 10 || q.y < LY - 10 || q.y > LY + L + 10) continue;
          const sz = Math.max(1.8, 86 * k);
          ctx.fillStyle = 'rgba(78,72,64,0.4)';
          ctx.fillRect(q.x, q.y, sz, sz);
        }
      }
    }
  }

  // Inland water: the lake, Vice Bay and the bayou, then the little ponds.
  for (const w of WATERS) {
    ctx.beginPath();
    w.poly.forEach((p, i) => {
      const q = mapProject(cam, p[0], p[1]);
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#a4d2d8';
    ctx.fill();
    ctx.strokeStyle = SEA_INK;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  for (const p of v.ponds) {
    const c = mapProject(cam, p.x, p.z);
    paperEllipse(
      ctx,
      c.x,
      c.y,
      Math.max(2.5, p.rx * k),
      Math.max(2.5, p.rz * k),
      '#a4d2d8',
      540,
      0.7,
      14,
      { shadow: 0, stroke: SEA_INK, edge: 1 },
    );
  }

  // Roads: the grid you actually drive, cut to the length the asphalt runs.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#f8f1e0';
  ctx.lineWidth = Math.max(1.6, 160 * k);
  for (const r of ROADS) {
    const a = mapProject(cam, r, -ROAD_SPAN);
    const b = mapProject(cam, r, ROAD_SPAN);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    const c = mapProject(cam, -ROAD_SPAN, r);
    const d = mapProject(cam, ROAD_SPAN, r);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(226,104,58,0.85)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 8]);
  for (const r of ROADS) {
    const a = mapProject(cam, r, -ROAD_SPAN);
    const b = mapProject(cam, r, ROAD_SPAN);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    const c = mapProject(cam, -ROAD_SPAN, r);
    const d = mapProject(cam, ROAD_SPAN, r);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }
  ctx.restore();

  // County borders, dashed the way a survey sheet draws them.
  ctx.save();
  ctx.strokeStyle = 'rgba(90,74,52,0.35)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([7, 6]);
  for (const d of DISTRICTS) {
    const a = mapProject(cam, d.x0, d.z0);
    const b = mapProject(cam, d.x1, d.z1);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }
  ctx.restore();

  // The beach: a thick sand stroke inside the coastline.
  ctx.strokeStyle = PAL.sand;
  ctx.lineWidth = Math.max(2.4, 110 * k);
  landPath();
  ctx.stroke();

  ctx.restore();

  // The coastline itself, in ink, so the state reads as a cut-out on the sea.
  ctx.save();
  ctx.strokeStyle = 'rgba(43,39,36,0.5)';
  ctx.lineWidth = 1.3;
  landPath();
  ctx.stroke();
  ctx.restore();

  // County and city labels. They grow a little with the zoom, and step out
  // rather than sit half cut off at the edge of the window.
  for (const d of DISTRICTS) {
    const p = mapProject(cam, (d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2 - (d.z1 - d.z0) * 0.14);
    if (p.x < LX + 8 || p.x > LX + L - 8 || p.y < LY + 20 || p.y > LY + L - 8) continue;
    const size = (d.kind === 'county' ? 10 : 12) * (1 + (cam.zoom - 1) * 0.26);
    paperText(ctx, d.name, p.x, p.y, size + 1.2, 'rgba(244,238,224,0.85)', {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, d.name, p.x, p.y, size, d.kind === 'city' ? '#2b2724' : '#3c3a2c', {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }

  // Water and island names, small and pale like the sheet's annotations.
  for (const w of WATERS) {
    if (!w.name) continue;
    const cx = w.poly.reduce((a, p) => a + p[0], 0) / w.poly.length;
    const cz = w.poly.reduce((a, p) => a + p[1], 0) / w.poly.length;
    const p = mapProject(cam, cx, cz);
    if (p.x < LX + 8 || p.x > LX + L - 8 || p.y < LY + 14 || p.y > LY + L - 8) continue;
    paperText(ctx, w.name, p.x, p.y, 8, 'rgba(250,246,236,0.9)', {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }
  for (const is of ISLANDS) {
    const p = mapProject(cam, is.cx, is.cz);
    if (p.x < LX + 8 || p.x > LX + L - 8 || p.y < LY + 14 || p.y > LY + L - 8) continue;
    if (cam.zoom < 1.15) continue;
    paperText(ctx, is.name, p.x, p.y - 8, 7.5, 'rgba(60,58,44,0.85)', {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }
  for (const s of SEA_LABELS) {
    const p = mapProject(cam, s.x, s.z);
    if (p.x < LX + 8 || p.x > LX + L - 8 || p.y < LY + 14 || p.y > LY + L - 8) continue;
    paperText(ctx, s.name, p.x, p.y, 8.5, 'rgba(250,246,236,0.72)', {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }

  const me = mapProject(cam, v.x, v.z);
  const goal = v.mission ? mapProject(cam, v.mission.x, v.mission.z) : null;

  // The route first, so every pin sits on top of it.
  if (goal) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(244,238,224,0.8)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(me.x, me.y);
    ctx.lineTo(goal.x, goal.y);
    ctx.stroke();
    ctx.strokeStyle = ROUTE;
    ctx.lineWidth = 5;
    ctx.setLineDash([13, 9]);
    ctx.beginPath();
    ctx.moveTo(me.x, me.y);
    ctx.lineTo(goal.x, goal.y);
    ctx.stroke();
    ctx.restore();
  }

  for (const c of v.cops) {
    const p = mapProject(cam, c.x, c.z);
    paperEllipse(ctx, p.x, p.y, 4.6, 4.6, PAL.red, 510, 0.3, 10, {
      shadow: 0.2,
      stroke: PAL.paper,
      edge: 1.2,
    });
  }

  if (goal) {
    paper(
      ctx,
      [
        [goal.x, goal.y - 12],
        [goal.x + 11, goal.y],
        [goal.x, goal.y + 12],
        [goal.x - 11, goal.y],
      ],
      MISSION,
      { shadow: 0.32, edge: 1.4 },
    );
    paperText(ctx, '!', goal.x, goal.y + 5, 12, PAL.paper, { align: 'center', shadow: 0, stroke: null });
  }

  paperEllipse(ctx, me.x, me.y, 11, 11, PAL.paper, 501, 0.4, 16, {
    shadow: 0.24,
    stroke: 'rgba(43,39,36,0.5)',
    edge: 1.4,
  });
  arrow(ctx, me.x, me.y, v.yaw, 8.5, ROUTE);

  // Compass and scale bar, tucked into the corner of the sheet.
  ctx.save();
  ctx.translate(LX + L - 26, LY + 30);
  paper(
    ctx,
    [
      [0, -13],
      [5, 4],
      [0, 1],
      [-5, 4],
    ],
    PAL.paper,
    { shadow: 0.16, edge: 1 },
  );
  paperText(ctx, 'N', 0, 16, 8, 'rgba(43,39,36,0.7)', { align: 'center', shadow: 0, stroke: null });
  ctx.restore();

  const barW = 86;
  ctx.save();
  ctx.strokeStyle = 'rgba(43,39,36,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(LX + 14, LY + L - 16);
  ctx.lineTo(LX + 14 + barW, LY + L - 16);
  ctx.moveTo(LX + 14, LY + L - 21);
  ctx.lineTo(LX + 14, LY + L - 11);
  ctx.moveTo(LX + 14 + barW, LY + L - 21);
  ctx.lineTo(LX + 14 + barW, LY + L - 11);
  ctx.stroke();
  ctx.restore();
  paperText(ctx, '1 KM', LX + 14 + barW / 2, LY + L - 22, 8, 'rgba(43,39,36,0.7)', {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  ctx.restore();

  // A frame once you are inside the state, so the sheet reads as a window.
  if (cam.zoom > 1.01) {
    ctx.save();
    ctx.strokeStyle = 'rgba(43,39,36,0.4)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(LX, LY, L, L);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Head-up furniture, the way the pause map frames the sheet.
  // -------------------------------------------------------------------------
  paperText(ctx, 'SWEATPORT & LEONIDA', 24, 44, 19, PAL.black, { shadow: 0, stroke: null });
  paperText(ctx, 'STATE MAPPING PROJECT v1.0   ·   LEONIDA STATE, FLORIDA-ISH', 24, 62, 9, PAL.kraftDark, {
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, `${clockText(v.hour)}   ·   MAP`, VIEW_W - 24, 44, 16, PAL.black, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, money(v.cash), VIEW_W - 24, 62, 12, PAL.ink, {
    align: 'right',
    shadow: 0,
    stroke: null,
  });

  // The key, in the left rail, the way the mapping sheet lists its symbols.
  plate(ctx, 24, 88, 214, 300, 530, 0.95);
  paperText(ctx, 'KEY', 44, 116, 10, PAL.kraftDark, { shadow: 0, stroke: null });
  let row = 142;
  keyRow(ctx, row, 'LANDMASS', (x, y) => paperRect(ctx, x, y - 3, 12, 9, '#8fbf72', 541, 0.3, { shadow: 0, stroke: PAL.black, edge: 0.9 }));
  keyRow(ctx, (row += 21), 'BODY OF WATER', (x, y) => paperRect(ctx, x, y - 3, 12, 9, '#a4d2d8', 542, 0.3, { shadow: 0, stroke: PAL.black, edge: 0.9 }));
  keyRow(ctx, (row += 21), 'BEACH', (x, y) => paperRect(ctx, x, y - 3, 12, 9, PAL.sand, 543, 0.3, { shadow: 0, stroke: PAL.black, edge: 0.9 }));
  keyRow(ctx, (row += 21), 'COUNTY BORDER', (x, y) => {
    ctx.save();
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 12, y);
    ctx.stroke();
    ctx.restore();
  });
  keyRow(ctx, (row += 21), 'ROAD', (x, y) => paperRect(ctx, x, y - 3, 12, 7, '#f8f1e0', 544, 0.2, { shadow: 0, stroke: PAL.black, edge: 0.9 }));
  keyRow(ctx, (row += 21), 'URBAN BLOCK', (x, y) => paperRect(ctx, x, y - 3, 12, 9, '#8d857a', 545, 0.2, { shadow: 0, stroke: PAL.black, edge: 0.9 }));
  keyRow(ctx, (row += 21), 'YOU', (x, y) => arrow(ctx, x + 6, y, 0, 6, ROUTE));
  keyRow(ctx, (row += 21), 'JOB', (x, y) => paper(ctx, [[x + 6, y - 7], [x + 13, y], [x + 6, y + 7], [x - 1, y]], MISSION, { shadow: 0.14, edge: 1 }));
  keyRow(ctx, (row += 21), 'POLICE', (x, y) => paperEllipse(ctx, x + 6, y, 4.4, 4.4, PAL.red, 546, 0.2, 10, { shadow: 0, stroke: PAL.paper, edge: 1 }));
  paperText(ctx, 'NINE COUNTIES, ONE STATE.', 44, 372, 8, PAL.kraftDark, { shadow: 0, stroke: null });

  // Objective, right rail.
  plate(ctx, 932, 88, 324, 196, 534, 0.95);
  paperText(ctx, 'OBJECTIVE', 952, 114, 9, PAL.kraftDark, { shadow: 0, stroke: null });
  if (v.mission) {
    paperText(ctx, v.mission.title, 952, 144, 17, PAL.black, { shadow: 0, stroke: null });
    paperText(ctx, `PAY  ${money(v.mission.reward)}`, 952, 170, 14, '#3f6b34', {
      shadow: 0,
      stroke: null,
    });
    paperText(
      ctx,
      `${Math.round(v.mission.dist)}M   ·   ${Math.max(0, Math.ceil(v.mission.left))}S LEFT`,
      952,
      190,
      11,
      PAL.ink,
      { shadow: 0, stroke: null },
    );
    paperText(ctx, 'THE CYAN LINE IS THE ROUTE.', 952, 214, 9, PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
  } else {
    paperText(ctx, 'NO CONTRACT', 952, 144, 16, PAL.black, { shadow: 0, stroke: null });
    paperText(ctx, 'Call a contact from the phone.', 952, 170, 11, PAL.ink, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, 'P   PHONE   ›   JOBS', 952, 192, 10, PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
  }
  paperText(ctx, `WANTED  ${v.heat}/5`, 952, 260, 10, v.heat > 0 ? PAL.red : PAL.kraftDark, {
    shadow: 0,
    stroke: null,
  });

  // Bottom bar: where you are standing, in the green the pause map uses for
  // place names. It names the player's district rather than the one under the
  // middle of the view, which is the middle of the state whenever the map is
  // zoomed out.
  paperRect(ctx, 24, 676, 268, 30, '#3f733c', 537, 0.5, { shadow: 0.2, stroke: null });
  paperText(ctx, v.district, 40, 697, 11, PAL.paper, {
    shadow: 0,
    stroke: null,
  });

  // Beside it, quieter, whatever the middle of the view is over, so panning the
  // map still says what you have landed on. Nothing is printed over open water.
  const looking = DISTRICTS.find(
    (d) => cam.x >= d.x0 && cam.x < d.x1 && cam.z >= d.z0 && cam.z < d.z1,
  );
  if (looking) {
    paperRect(ctx, 300, 680, 212, 22, PAL.kraft, 538, 0.5, { shadow: 0.16, stroke: null });
    paperText(ctx, 'VIEW', 314, 695, 8, PAL.kraftDark, {
      weight: 600,
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, looking.name, 352, 696, 9, PAL.ink, { shadow: 0, stroke: null });
  }
  paperText(
    ctx,
    `${cam.zoom.toFixed(1)}×     SCROLL  ZOOM     DRAG  PAN     M  CLOSE     ESC  BACK`,
    VIEW_W - 24,
    697,
    9,
    'rgba(43,39,36,0.8)',
    { align: 'right', shadow: 0, stroke: null },
  );
}
