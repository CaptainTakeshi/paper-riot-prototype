// A paper smartphone. Drag it out with P: home screen, apps, an app store, and
// the calls that hand out the paying work. Everything here is flat cut paper,
// same as the rest of Sweatport.

import { PAL, VIEW_H, VIEW_W } from './config';
import { drawMinimap } from './art';
import { Pt, paper, paperEllipse, paperRect, paperText, shade, wobble } from './paper';

export interface AppDef {
  id: string;
  name: string;
  glyph: string;
  tint: string;
  /** 0 for the apps that come with the phone. */
  price: number;
  blurb: string;
}

export const APPS: AppDef[] = [
  { id: 'contacts', name: 'CONTACTS', glyph: 'TEL', tint: '#3f80b2', price: 0, blurb: 'Everybody worth knowing.' },
  { id: 'messages', name: 'MESSAGES', glyph: 'MSG', tint: '#4e8b4a', price: 0, blurb: 'Job briefs and bad news.' },
  { id: 'jobs', name: 'JOBS', glyph: 'JOB', tint: '#e3b23c', price: 0, blurb: 'Work, and what it pays.' },
  { id: 'wallet', name: 'WALLET', glyph: '$', tint: '#8a5b3a', price: 0, blurb: 'Cash and the paper trail.' },
  { id: 'store', name: 'APP STORE', glyph: 'APP', tint: '#b8332c', price: 0, blurb: 'Put more in the phone.' },
  { id: 'flashlight', name: 'FLASHLIGHT', glyph: 'LAMP', tint: '#2f5d86', price: 120, blurb: 'A torch for the dark side of town.' },
  { id: 'map', name: 'CITY MAP', glyph: 'MAP', tint: '#4e8a4a', price: 200, blurb: 'Where you are, and where the job is.' },
  { id: 'mechanic', name: 'MECHANIC', glyph: 'FIX', tint: '#a8845f', price: 450, blurb: 'Panel beaters on call.' },
  { id: 'bail', name: 'BAIL BONDS', glyph: 'BAIL', tint: '#6b4b8a', price: 650, blurb: 'Make the cops lose interest.' },
];

export function appDef(id: string): AppDef | undefined {
  return APPS.find((a) => a.id === id);
}

export interface PhoneTask {
  title: string;
  body: string;
  place: string;
  reward: number;
  left: number;
  limit: number;
  dist: number;
  caller: string;
  role: string;
}

export interface PhoneMsg {
  from: string;
  title: string;
  body: string;
}

export interface PhoneView {
  screen: string;
  hour: number;
  cash: number;
  installed: string[];
  incoming: PhoneTask | null;
  mission: PhoneTask | null;
  transactions: { label: string; amount: number }[];
  messages: PhoneMsg[];
  contacts: { name: string; role: string; line: string }[];
  sel: number;
  flashlight: boolean;
  heat: number;
  canRepair: boolean;
  carHp: number;
  district: string;
  /** The doll's skin and shirt, so the hand holding the phone matches. */
  skin: string;
  shirt: string;
  x: number;
  z: number;
  yaw: number;
  objective: { x: number; z: number } | null;
  unread: number;
  tasks: number;
  /** A one-line message for the app that is open, e.g. NOT ENOUGH CASH. */
  note: string;
}

export type PhoneHit =
  | { kind: 'app'; id: string }
  | { kind: 'answer' }
  | { kind: 'decline' }
  | { kind: 'back' }
  | { kind: 'home' }
  | { kind: 'primary' }
  | { kind: 'store'; id: string }
  | { kind: 'contact'; index: number }
  | { kind: 'message'; index: number };

const W = 400;
const H = 650;

export const PHONE = {
  x: VIEW_W - W - 56,
  y: 34,
  w: W,
  h: H,
  sx: VIEW_W - W - 56 + 14,
  sy: 34 + 46,
  sw: W - 28,
  sh: H - 46 - 56,
};

const FOOT_Y = PHONE.sy + PHONE.sh - 46;
const CELL_W = 93;
const CELL_H = 100;
const GRID_TOP = PHONE.sy + 40;

const BACK = { x: PHONE.sx + PHONE.sw - 96, y: PHONE.sy + 32, w: 80, h: 28 };
const HOME = { x: PHONE.sx + 16, y: FOOT_Y, w: 92, h: 30 };
const CLOSE = { x: PHONE.sx + PHONE.sw - 118, y: FOOT_Y, w: 102, h: 30 };
const PRIMARY = { x: PHONE.sx + 22, y: PHONE.sy + PHONE.sh - 116, w: PHONE.sw - 44, h: 54 };
const ANSWER = { x: PHONE.sx + 24, y: PHONE.sy + PHONE.sh - 150, w: 148, h: 62 };
const DECLINE = { x: PHONE.sx + PHONE.sw - 172, y: PHONE.sy + PHONE.sh - 150, w: 148, h: 62 };

function cell(i: number): { x: number; y: number } {
  return { x: PHONE.sx + (i % 4) * CELL_W, y: GRID_TOP + Math.floor(i / 4) * CELL_H };
}

function rowRect(i: number): { x: number; y: number; w: number; h: number } {
  return { x: PHONE.sx + 18, y: PHONE.sy + 84 + i * 54, w: PHONE.sw - 36, h: 48 };
}

function contactRect(i: number): { x: number; y: number; w: number; h: number } {
  return {
    x: PHONE.sx + 16 + (i % 2) * 174,
    y: PHONE.sy + 88 + Math.floor(i / 2) * 58,
    w: 168,
    h: 52,
  };
}

function storeRect(i: number): { x: number; y: number; w: number; h: number } {
  return {
    x: PHONE.sx + 20 + (i % 2) * 172,
    y: PHONE.sy + 92 + Math.floor(i / 2) * 150,
    w: 160,
    h: 138,
  };
}

function hit(r: { x: number; y: number; w: number; h: number }, mx: number, my: number): boolean {
  return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
}

/** Where a tap lands, given the screen that is up. */
export function phonePick(mx: number, my: number, screen: string, installed: string[]): PhoneHit | null {
  if (screen === 'call') {
    if (hit(ANSWER, mx, my)) return { kind: 'answer' };
    if (hit(DECLINE, mx, my)) return { kind: 'decline' };
    return null;
  }
  if (hit(CLOSE, mx, my)) return { kind: 'home' };
  if (hit(HOME, mx, my)) return { kind: 'home' };
  if (screen !== 'home' && hit(BACK, mx, my)) return { kind: 'back' };

  if (screen === 'home') {
    for (let i = 0; i < installed.length; i++) {
      const c = cell(i);
      if (mx >= c.x && mx <= c.x + CELL_W - 6 && my >= c.y && my <= c.y + 88) {
        return { kind: 'app', id: installed[i] };
      }
    }
    return null;
  }

  if (hit(PRIMARY, mx, my)) return { kind: 'primary' };

  if (screen === 'store') {
    const store = APPS.filter((a) => a.price > 0);
    for (let i = 0; i < store.length; i++) {
      if (hit(storeRect(i), mx, my)) return { kind: 'store', id: store[i].id };
    }
    return null;
  }
  if (screen === 'contacts') {
    for (let i = 0; i < 10; i++) {
      if (hit(contactRect(i), mx, my)) return { kind: 'contact', index: i };
    }
    return null;
  }
  if (screen === 'messages') {
    for (let i = 0; i < 6; i++) {
      if (hit(rowRect(i), mx, my)) return { kind: 'message', index: i };
    }
    return null;
  }
  return null;
}

function roundPts(x: number, y: number, w: number, h: number, r: number, seg = 4): Pt[] {
  const pts: Pt[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  return pts;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
}

function clockText(hour: number): string {
  const hh = Math.floor(hour) % 24;
  const mm = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function drawStatus(ctx: CanvasRenderingContext2D, v: PhoneView, dark: boolean): void {
  const y = PHONE.sy + 28;
  const col = dark ? PAL.cream : PAL.black;
  paperText(ctx, clockText(v.hour), PHONE.sx + 18, y, 13, col, { shadow: 0, stroke: null });
  paperText(ctx, 'SWEATPORT 5G', PHONE.sx + PHONE.sw / 2, y, 10, dark ? '#cfc6b4' : PAL.kraftDark, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
  // battery
  paperRect(ctx, PHONE.sx + PHONE.sw - 46, y - 10, 26, 12, col, 4010, 0.3, { shadow: 0, stroke: null });
  paperRect(ctx, PHONE.sx + PHONE.sw - 48, y - 8, 30, 8, col, 4011, 0.2, { shadow: 0, stroke: null });
  paperRect(ctx, PHONE.sx + PHONE.sw - 16, y - 6, 4, 4, col, 4012, 0.2, { shadow: 0, stroke: null });
}

function chip(
  ctx: CanvasRenderingContext2D,
  r: { x: number; y: number; w: number; h: number },
  label: string,
  fill: string,
  ink: string,
  seed: number,
): void {
  paperRect(ctx, r.x, r.y, r.w, r.h, fill, seed, 0.7, { shadow: 0.18, edge: 1.1 });
  const size = r.h > 44 ? 16 : 11;
  paperText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, size, ink, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

function drawFooter(ctx: CanvasRenderingContext2D, v: PhoneView): void {
  if (v.screen === 'call') return;
  chip(ctx, HOME, 'HOME', PAL.kraft, PAL.black, 4020);
  chip(ctx, CLOSE, 'P  CLOSE', PAL.kraft, PAL.black, 4021);
}

function badge(ctx: CanvasRenderingContext2D, x: number, y: number, n: number): void {
  paperEllipse(ctx, x, y, 11, 11, PAL.red, 4030 + n, 0.5, 12, { shadow: 0.2, edge: 1 });
  paperText(ctx, String(Math.min(9, n)), x, y + 4, 11, PAL.paper, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

function drawHome(ctx: CanvasRenderingContext2D, v: PhoneView): void {
  v.installed.forEach((id, i) => {
    const app = appDef(id);
    if (!app) return;
    const c = cell(i);
    paperRect(ctx, c.x, c.y, 58, 58, app.tint, 4040 + i, 1.1, { shadow: 0.26, edge: 1.2 });
    paperText(ctx, app.glyph, c.x + 29, c.y + 39, app.glyph.length > 2 ? 12 : 20, PAL.paper, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, app.name, c.x + 29, c.y + 76, 9, PAL.black, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    if (id === 'jobs' && v.mission) badge(ctx, c.x + 54, c.y + 4, 1);
    if (id === 'messages' && v.unread > 0) badge(ctx, c.x + 54, c.y + 4, v.unread);
  });

  // today card
  const cy = PHONE.sy + 350;
  paperRect(ctx, PHONE.sx + 16, cy, PHONE.sw - 32, 148, '#faf6ec', 4060, 1, {
    shadow: 0.16,
    edge: 1.1,
  });
  paperText(ctx, 'TODAY', PHONE.sx + 32, cy + 28, 12, PAL.kraftDark, { shadow: 0, stroke: null });
  paperText(ctx, `${money(v.cash)}`, PHONE.sx + 32, cy + 62, 30, PAL.black, {
    shadow: 0,
    stroke: null,
  });
  const line = v.mission
    ? `${v.mission.title.toUpperCase()}  ${Math.round(v.mission.dist)}M  ${Math.max(0, Math.ceil(v.mission.left))}S`
    : v.incoming
      ? 'SOMEONE IS CALLING'
      : 'NO JOB. TRY THE JOBS APP.';
  paperText(ctx, line, PHONE.sx + 32, cy + 92, 12, v.mission ? PAL.red : PAL.ink, {
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, `DONE: ${v.tasks}   WANTED: ${v.heat}/5`, PHONE.sx + 32, cy + 120, 12, PAL.ink, {
    shadow: 0,
    stroke: null,
  });
}

function drawCall(ctx: CanvasRenderingContext2D, v: PhoneView, t: number): void {
  const c = v.incoming;
  if (!c) return;
  const P = PHONE;
  paperRect(ctx, P.sx + 2, P.sy + 2, P.sw - 4, P.sh - 4, '#2e2a26', 4070, 0.6, {
    shadow: 0,
    edge: 1,
  });
  drawStatus(ctx, v, true);
  paperText(ctx, 'INCOMING CALL', P.sx + P.sw / 2, P.sy + 80, 13, '#cfc6b4', {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  const avx = P.sx + P.sw / 2;
  const avy = P.sy + 160;
  const pulse = 1 + Math.sin(t * 7) * 0.04;
  paperEllipse(ctx, avx, avy, 62 * pulse, 62 * pulse, '#4a423a', 4071, 1.2, 20, {
    shadow: 0.3,
    stroke: null,
  });
  paperEllipse(ctx, avx, avy, 50 * pulse, 50 * pulse, PAL.kraft, 4072, 1, 20, {
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, c.caller.slice(0, 2), avx, avy + 12, 30, PAL.black, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  paperText(ctx, c.caller, avx, avy + 106, 24, PAL.cream, { align: 'center', shadow: 0, stroke: null });
  paperText(ctx, c.role, avx, avy + 128, 11, '#cfc6b4', { align: 'center', shadow: 0, stroke: null });

  paperText(ctx, c.title, avx, avy + 172, 16, PAL.mustard, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
  paperText(ctx, `${money(c.reward)}  ·  ${Math.round(c.dist)}M  ·  ${Math.round(c.limit)}S`, avx, avy + 196, 12, '#e6ded0', {
    align: 'center',
    shadow: 0,
    stroke: null,
  });

  chip(ctx, ANSWER, 'ANSWER', '#4e8b4a', PAL.paper, 4073);
  chip(ctx, DECLINE, 'DECLINE', '#b8332c', PAL.paper, 4074);
  paperText(ctx, 'ENTER ANSWERS', avx, P.sy + P.sh - 62, 10, '#8f8678', {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
}

function drawApp(ctx: CanvasRenderingContext2D, v: PhoneView): void {
  const P = PHONE;
  const app = appDef(v.screen);
  const title = v.screen === 'contact' ? 'CONTACT' : v.screen === 'message' ? 'MESSAGE' : app?.name ?? 'PHONE';
  paperText(ctx, title, P.sx + 22, P.sy + 58, 21, PAL.black, { shadow: 0, stroke: null });
  if (v.screen !== 'contact' && v.screen !== 'message') {
    chip(ctx, BACK, '‹ BACK', PAL.kraft, PAL.black, 4080);
  }

  if (v.screen === 'jobs') {
    const m = v.mission;
    if (m) {
      paperRect(ctx, P.sx + 18, P.sy + 88, P.sw - 36, 216, '#faf6ec', 4090, 1, {
        shadow: 0.16,
        edge: 1.1,
      });
      paperText(ctx, m.title.toUpperCase(), P.sx + 34, P.sy + 122, 17, PAL.black, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, `${m.caller}  ·  ${m.place}`, P.sx + 34, P.sy + 146, 11, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, `PAY  ${money(m.reward)}`, P.sx + 34, P.sy + 180, 15, '#4e8b4a', {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, `DIST ${Math.round(m.dist)}M`, P.sx + 34, P.sy + 206, 13, PAL.ink, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, `TIME ${Math.max(0, Math.ceil(m.left))}S`, P.sx + 34, P.sy + 230, 13, m.left < 20 ? PAL.red : PAL.ink, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, 'FOLLOW THE GOLD MARKER.', P.sx + 34, P.sy + 268, 11, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
    } else {
      paperText(ctx, 'NO JOB ON THE BOOKS.', P.sx + 22, P.sy + 120, 15, PAL.black, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, 'Call a contact, or ask for work.', P.sx + 22, P.sy + 146, 12, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, `JOBS DONE: ${v.tasks}`, P.sx + 22, P.sy + 182, 12, PAL.ink, {
        shadow: 0,
        stroke: null,
      });
    }
  } else if (v.screen === 'contacts') {
    v.contacts.slice(0, 10).forEach((c, i) => {
      const r = contactRect(i);
      paperRect(ctx, r.x, r.y, r.w, r.h, '#faf6ec', 4100 + i, 0.7, { shadow: 0.14, edge: 1 });
      paperText(ctx, c.name, r.x + 12, r.y + 22, 12, PAL.black, { shadow: 0, stroke: null });
      paperText(ctx, c.role, r.x + 12, r.y + 39, 8, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
    });
  } else if (v.screen === 'contact') {
    const c = v.contacts[v.sel];
    if (!c) return;
    paperRect(ctx, P.sx + 18, P.sy + 88, P.sw - 36, 196, '#faf6ec', 4120, 1, {
      shadow: 0.16,
      edge: 1.1,
    });
    paperText(ctx, c.name, P.sx + 34, P.sy + 126, 20, PAL.black, { shadow: 0, stroke: null });
    paperText(ctx, c.role, P.sx + 34, P.sy + 146, 10, PAL.red, { shadow: 0, stroke: null });
    const words = c.line.match(/.{1,34}(\s|$)/g) ?? [c.line];
    words.slice(0, 4).forEach((w, i) => {
      paperText(ctx, w.trim(), P.sx + 34, P.sy + 180 + i * 20, 11, PAL.ink, {
        shadow: 0,
        stroke: null,
      });
    });
  } else if (v.screen === 'messages') {
    if (v.messages.length === 0) {
      paperText(ctx, 'INBOX EMPTY.', P.sx + 22, P.sy + 120, 15, PAL.black, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, 'Answer a call and the brief lands here.', P.sx + 22, P.sy + 146, 11, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
    }
    v.messages.slice(0, 6).forEach((m, i) => {
      const r = rowRect(i);
      paperRect(ctx, r.x, r.y, r.w, r.h, '#faf6ec', 4130 + i, 0.7, { shadow: 0.14, edge: 1 });
      paperText(ctx, m.from, r.x + 12, r.y + 19, 12, PAL.black, { shadow: 0, stroke: null });
      paperText(ctx, m.title, r.x + 12, r.y + 36, 10, PAL.kraftDark, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, '›', r.x + r.w - 18, r.y + 32, 18, PAL.kraftDark, {
        align: 'center',
        shadow: 0,
        stroke: null,
      });
    });
  } else if (v.screen === 'message') {
    const m = v.messages[v.sel];
    if (!m) return;
    paperRect(ctx, P.sx + 18, P.sy + 88, P.sw - 36, 240, '#faf6ec', 4140, 1, {
      shadow: 0.16,
      edge: 1.1,
    });
    paperText(ctx, m.from, P.sx + 34, P.sy + 122, 12, PAL.red, { shadow: 0, stroke: null });
    paperText(ctx, m.title, P.sx + 34, P.sy + 148, 16, PAL.black, { shadow: 0, stroke: null });
    const words = m.body.match(/.{1,38}(\s|$)/g) ?? [m.body];
    words.slice(0, 7).forEach((w, i) => {
      paperText(ctx, w.trim(), P.sx + 34, P.sy + 180 + i * 19, 11, PAL.ink, {
        shadow: 0,
        stroke: null,
      });
    });
  } else if (v.screen === 'wallet') {
    paperRect(ctx, P.sx + 18, P.sy + 88, P.sw - 36, 108, '#faf6ec', 4150, 1, {
      shadow: 0.16,
      edge: 1.1,
    });
    paperText(ctx, 'CASH ON HAND', P.sx + 34, P.sy + 114, 10, PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, money(v.cash), P.sx + 34, P.sy + 158, 34, PAL.black, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, 'RECENT', P.sx + 22, P.sy + 224, 10, PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
    v.transactions.slice(0, 6).forEach((tx, i) => {
      const y = P.sy + 248 + i * 26;
      paperText(ctx, tx.label.toUpperCase().slice(0, 24), P.sx + 22, y, 11, PAL.ink, {
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, money(tx.amount), P.sx + P.sw - 22, y, 11, tx.amount >= 0 ? '#4e8b4a' : PAL.red, {
        align: 'right',
        shadow: 0,
        stroke: null,
      });
    });
  } else if (v.screen === 'store') {
    const store = APPS.filter((a) => a.price > 0);
    store.forEach((a, i) => {
      const r = storeRect(i);
      const owned = v.installed.includes(a.id);
      paperRect(ctx, r.x, r.y, r.w, r.h, '#faf6ec', 4160 + i, 0.9, { shadow: 0.16, edge: 1.1 });
      paperRect(ctx, r.x + 10, r.y + 10, 34, 34, a.tint, 4170 + i, 0.7, { shadow: 0.14, edge: 1 });
      paperText(ctx, a.glyph, r.x + 27, r.y + 33, 9, PAL.paper, {
        align: 'center',
        shadow: 0,
        stroke: null,
      });
      paperText(ctx, a.name, r.x + 52, r.y + 26, 11, PAL.black, { shadow: 0, stroke: null });
      const blurb = a.blurb.match(/.{1,22}(\s|$)/g) ?? [a.blurb];
      blurb.slice(0, 2).forEach((ln, k) => {
        paperText(ctx, ln.trim(), r.x + 12, r.y + 62 + k * 12, 9, PAL.kraftDark, {
          shadow: 0,
          stroke: null,
        });
      });
      paperRect(ctx, r.x + 10, r.y + 104, r.w - 20, 24, owned ? '#d9d3c5' : a.tint, 4180 + i, 0.6, {
        shadow: 0.12,
        edge: 1,
      });
      paperText(ctx, owned ? 'INSTALLED  ·  TAP TO OPEN' : `INSTALL  ${money(a.price)}`, r.x + r.w / 2, r.y + 121, 9, owned ? PAL.black : PAL.paper, {
        align: 'center',
        shadow: 0,
        stroke: null,
      });
    });
  } else if (v.screen === 'flashlight') {
    paperText(ctx, 'TORCH', P.sx + 22, P.sy + 110, 13, PAL.kraftDark, { shadow: 0, stroke: null });
    paperText(ctx, v.flashlight ? 'ON' : 'OFF', P.sx + 22, P.sy + 148, 34, v.flashlight ? PAL.mustard : PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, 'Brightens the street after dark.', P.sx + 22, P.sy + 178, 11, PAL.ink, {
      shadow: 0,
      stroke: null,
    });
  } else if (v.screen === 'map') {
    drawMinimap(ctx, P.sx + 41, P.sy + 92, 290, { x: v.x, z: v.z, yaw: v.yaw }, v.objective ? [{ ...v.objective, cop: false, gold: true }] : []);
    paperText(ctx, v.district, P.sx + P.sw / 2, P.sy + 418, 15, PAL.black, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, v.objective ? `JOB ${Math.round(Math.hypot(v.objective.x - v.x, v.objective.z - v.z))}M AWAY` : 'NO JOB MARKED', P.sx + P.sw / 2, P.sy + 442, 11, v.objective ? PAL.red : PAL.kraftDark, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  } else if (v.screen === 'mechanic') {
    paperText(ctx, v.canRepair ? 'A CAR IS IN REACH.' : 'NO CAR NEARBY.', P.sx + 22, P.sy + 110, 15, v.canRepair ? PAL.black : PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, `BODY  ${Math.round(v.carHp)}%`, P.sx + 22, P.sy + 144, 20, PAL.black, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, 'Full repair, dents and all.', P.sx + 22, P.sy + 174, 11, PAL.ink, {
      shadow: 0,
      stroke: null,
    });
  } else if (v.screen === 'bail') {
    paperText(ctx, `WANTED  ${v.heat}/5`, P.sx + 22, P.sy + 110, 15, PAL.black, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, v.heat === 0 ? 'Nobody is looking for you.' : 'A friend at the courthouse.', P.sx + 22, P.sy + 140, 11, PAL.ink, {
      shadow: 0,
      stroke: null,
    });
  }

  if (v.note) {
    paperText(ctx, v.note, P.sx + P.sw / 2, P.sy + P.sh - 132, 11, PAL.red, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }

  // one action per screen
  const action = primaryLabel(v);
  if (action) {
    const live = primaryLive(v);
    paperRect(ctx, PRIMARY.x, PRIMARY.y, PRIMARY.w, PRIMARY.h, live ? PAL.mustard : '#cfc7b5', 4190, 1, {
      shadow: 0.24,
      edge: 1.2,
    });
    paperText(ctx, action, PRIMARY.x + PRIMARY.w / 2, PRIMARY.y + 34, 15, live ? PAL.black : PAL.kraftDark, {
      align: 'center',
      shadow: 0,
      stroke: null,
    });
  }
}

export function primaryLabel(v: PhoneView): string {
  switch (v.screen) {
    case 'jobs':
      return v.mission ? 'CLOSE AND GO' : 'CALL FOR WORK';
    case 'contact':
      return 'ASK FOR WORK';
    case 'store':
    case 'messages':
    case 'message':
    case 'wallet':
    case 'map':
      return '';
    case 'flashlight':
      return v.flashlight ? 'TURN OFF' : 'TURN ON';
    case 'mechanic':
      return `REPAIR   ${money(150)}`;
    case 'bail':
      return `PAY   ${money(500)}`;
    default:
      return '';
  }
}

export function primaryLive(v: PhoneView): boolean {
  if (v.screen === 'jobs') return true;
  if (v.screen === 'mechanic') return v.canRepair && v.cash >= 150;
  if (v.screen === 'bail') return v.heat > 0 && v.cash >= 500;
  return true;
}

export function drawPhone(ctx: CanvasRenderingContext2D, v: PhoneView, t: number): void {
  const P = PHONE;
  ctx.fillStyle = 'rgba(18,14,10,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Held out in front of the camera and tipped a little, so it reads as a phone
  // in a hand rather than a panel stuck to the lens.
  ctx.save();
  ctx.translate(P.x + P.w / 2, P.y + P.h / 2);
  ctx.rotate(-0.045);
  ctx.translate(-(P.x + P.w / 2), -(P.y + P.h / 2) + 4);

  // Arm and fingers first: they sit behind the handset, curling round it.
  drawPhoneArm(ctx, v.skin, v.shirt);

  paper(ctx, wobble(roundPts(P.x, P.y, P.w, P.h, 46), 1.1, 4000), '#2e2a26', { shadow: 0.5 });
  paper(ctx, roundPts(P.x + 7, P.y + 7, P.w - 14, P.h - 14, 40), '#3a342e', { shadow: 0, stroke: null });
  paperRect(ctx, P.sx, P.sy, P.sw, P.sh, '#f3ecdb', 4002, 0.8, { shadow: 0.18, edge: 1.2 });
  // A camera notch on the top edge: shallow enough that the status row below
  // it is never crossed by the cutout.
  paper(ctx, roundPts(P.sx + P.sw / 2 - 52, P.sy - 12, 104, 20, 10), '#2e2a26', {
    shadow: 0,
    stroke: null,
  });
  paperRect(ctx, P.sx + P.sw / 2 - 46, P.sy + P.sh + 16, 92, 7, '#5a5248', 4003, 0.4, {
    shadow: 0,
    stroke: null,
  });

  if (v.screen === 'call') drawCall(ctx, v, t);
  else {
    drawStatus(ctx, v, false);
    if (v.screen === 'home') drawHome(ctx, v);
    else drawApp(ctx, v);
    drawFooter(ctx, v);
  }

  // The thumb lies over the screen edge, so the phone is clearly in front of
  // the hand rather than floating next to it.
  drawPhoneThumb(ctx, v.skin);

  paperText(ctx, 'P  CLOSE', P.x + P.w / 2, P.y + P.h + 18, 10, PAL.cream, {
    align: 'center',
    shadow: 0,
    stroke: null,
  });
  ctx.restore();
}

/** The arm and hand behind the handset, coming up out of the bottom of frame. */
function drawPhoneArm(ctx: CanvasRenderingContext2D, skin: string, shirt: string): void {
  const P = PHONE;
  paper(
    ctx,
    wobble(
      [
        [P.x + 210, VIEW_H + 160],
        [P.x + 480, VIEW_H + 160],
        [P.x + 480, P.y + P.h + 24],
        [P.x + 296, P.y + P.h + 4],
      ],
      1.4,
      4010,
    ),
    shirt,
    { shadow: 0.3 },
  );
  paperRect(ctx, P.x + 296, P.y + P.h - 10, 170, 34, shade(shirt, -0.2), 4011, 0.8, {
    shadow: 0.2,
    edge: 1.2,
  });
  // Palm behind the handset, then four fingers curling round the near edge.
  paperEllipse(ctx, P.x + P.w + 4, P.y + P.h * 0.66, 98, 154, skin, 4012, 1.5, 18, {
    shadow: 0.26,
    stroke: PAL.black,
    edge: 3,
  });
  for (let i = 0; i < 4; i++) {
    paperEllipse(ctx, P.x + P.w + 14, P.y + P.h * 0.4 + i * 58, 27, 35, skin, 4013 + i, 0.9, 8, {
      shadow: 0.22,
      stroke: PAL.black,
      edge: 2.4,
    });
  }
}

/** The thumb across the screen, drawn after the handset so it sits in front. */
function drawPhoneThumb(ctx: CanvasRenderingContext2D, skin: string): void {
  const P = PHONE;
  ctx.save();
  // Most of the thumb sits off the screen edge, so the card under it stays
  // readable while the phone still looks gripped.
  ctx.translate(P.sx + P.sw - 12, P.sy + P.sh * 0.56);
  ctx.rotate(-0.42);
  paperEllipse(ctx, 0, 0, 21, 54, skin, 4020, 1.2, 14, {
    shadow: 0.26,
    stroke: PAL.black,
    edge: 3,
  });
  ctx.strokeStyle = shade(skin, -0.24);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-9, -18);
  ctx.lineTo(11, -24);
  ctx.stroke();
  ctx.restore();
}

/** Small helper for the in-world job chip. */
export function formatMoney(n: number): string {
  return money(n);
}
