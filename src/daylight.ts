// The paper set is lit like a stage: the sky is a painted sheet, and everything
// in front of it sits under a coloured gel. This module decides what colour the
// gel is, hour by hour, and where the sun and moon have got to.

import { PAL } from './config';

/** Real seconds for one full 24 hour paper day. */
export const DAY_SECONDS = 720;

const TAU = Math.PI * 2;

export interface Sky {
  top: string;
  bottom: string;
  /** The haze that dissolves the floor into the backdrop. */
  haze: string;
  cloud: string;
  hillFar: string;
  hill: string;
  sun: string;
  /** The gel laid over the whole set, and how strongly it is applied. */
  gel: string;
  gelA: number;
  /** 0 in daylight, 1 in the dead of night. */
  night: number;
  /** Paper stars. */
  stars: number;
  /** Window and lamp light. */
  lights: number;
  sunAz: number;
  sunAlt: number;
  sunAlpha: number;
  moonAz: number;
  moonAlt: number;
  moonAlpha: number;
  /** Paper moon cut: 0 new, 0.5 full, 1 back to new. Space weather sets it. */
  moonPhase: number;
}

interface Key {
  h: number;
  top: string;
  bottom: string;
  cloud: string;
  hillFar: string;
  hill: string;
  sun: string;
  gel: string;
  gelA: number;
  night: number;
  stars: number;
  lights: number;
}

// Midnight, pre-dawn, sunrise, morning, noon, golden hour, sunset, dusk, night.
const KEYS: Key[] = [
  {
    h: 0,
    top: '#39456f',
    bottom: '#525d86',
    cloud: '#5a6080',
    hillFar: '#48506c',
    hill: '#39415a',
    sun: '#e8e4d2',
    gel: '#2a3352',
    gelA: 0.66,
    night: 1,
    stars: 1,
    lights: 1,
  },
  {
    h: 4.4,
    top: '#46527a',
    bottom: '#5c6488',
    cloud: '#656a8a',
    hillFar: '#535b78',
    hill: '#454d66',
    sun: '#f0dcc0',
    gel: '#333654',
    gelA: 0.58,
    night: 0.85,
    stars: 0.8,
    lights: 0.95,
  },
  {
    h: 6,
    top: '#5b739c',
    bottom: '#e2a074',
    cloud: '#e5bda6',
    hillFar: '#7a7080',
    hill: '#5d5a66',
    sun: '#ffd9a0',
    gel: '#8a5f6a',
    gelA: 0.24,
    night: 0.25,
    stars: 0.05,
    lights: 0.5,
  },
  {
    h: 8,
    top: '#7fb8dc',
    bottom: '#c8e3e9',
    cloud: '#f2ece0',
    hillFar: '#93b482',
    hill: '#7ea76c',
    sun: '#ffe9b8',
    gel: '#ffffff',
    gelA: 0.02,
    night: 0,
    stars: 0,
    lights: 0.08,
  },
  {
    h: 12.5,
    top: '#79b9de',
    bottom: '#d2eaf1',
    cloud: PAL.cloud,
    hillFar: PAL.hillFar,
    hill: PAL.hill,
    sun: '#fff4d2',
    gel: '#ffffff',
    gelA: 0,
    night: 0,
    stars: 0,
    lights: 0,
  },
  {
    h: 16.5,
    top: '#86b2ca',
    bottom: '#e9d3a8',
    cloud: '#f5e8d2',
    hillFar: '#9db087',
    hill: '#83966a',
    sun: '#ffe0a0',
    gel: '#f4c98c',
    gelA: 0.06,
    night: 0,
    stars: 0,
    lights: 0.06,
  },
  {
    h: 18.6,
    top: '#5d6d92',
    bottom: '#e88a63',
    cloud: '#e8b79a',
    hillFar: '#706879',
    hill: '#584f5c',
    sun: '#ff9d58',
    gel: '#b06a5f',
    gelA: 0.3,
    night: 0.4,
    stars: 0.1,
    lights: 0.7,
  },
  {
    h: 20.2,
    top: '#4a567e',
    bottom: '#6b6a8c',
    cloud: '#6a688a',
    hillFar: '#575f7c',
    hill: '#4a5170',
    sun: '#e6dcc6',
    gel: '#3a405e',
    gelA: 0.5,
    night: 0.82,
    stars: 0.75,
    lights: 1,
  },
  {
    h: 22,
    top: '#3b476f',
    bottom: '#535e86',
    cloud: '#5b6182',
    hillFar: '#49516e',
    hill: '#3a425c',
    sun: '#e8e4d2',
    gel: '#2b3352',
    gelA: 0.64,
    night: 0.98,
    stars: 1,
    lights: 1,
  },
];

function parseHex(colour: string): [number, number, number] {
  if (colour[0] === '#') {
    const n = parseInt(colour.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const parts = colour.match(/\d+/g) ?? ['0', '0', '0'];
  return [+parts[0], +parts[1], +parts[2]];
}

export function mixHex(a: string, b: string, t: number): string {
  const A = parseHex(a);
  const B = parseHex(b);
  const r = Math.round(A[0] + (B[0] - A[0]) * t);
  const g = Math.round(A[1] + (B[1] - A[1]) * t);
  const bl = Math.round(A[2] + (B[2] - A[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

export function withAlpha(hex: string, a: number): string {
  const c = parseHex(hex);
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Daylight runs 06:00 to 19:00, so the sun rises east and sets west. */
function sunArc(hour: number): { az: number; alt: number } {
  const t = (hour - 6) / 13;
  return { az: Math.PI / 2 + Math.PI * t, alt: Math.sin(Math.PI * t) };
}

/** The moon takes the other half of the sky, from 19:00 to 06:00. */
function moonArc(hour: number): { az: number; alt: number } {
  const t = (((hour - 19) % 24) + 24) % 24 / 11;
  return { az: Math.PI / 2 + Math.PI * t + Math.PI, alt: Math.sin(Math.PI * t) };
}

export function skyAt(hour: number): Sky {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k].h <= h) i = k;
  const a = KEYS[i];
  const b = KEYS[(i + 1) % KEYS.length];
  const span = (i + 1 < KEYS.length ? b.h : 24) - a.h;
  const t = span > 0 ? clamp01((h - a.h) / span) : 0;

  const sun = sunArc(h);
  const moon = moonArc(h);
  const night = lerp(a.night, b.night, t);
  const bottom = mixHex(a.bottom, b.bottom, t);
  const cloud = mixHex(a.cloud, b.cloud, t);

  return {
    top: mixHex(a.top, b.top, t),
    bottom,
    haze: mixHex(bottom, cloud, 0.4),
    cloud,
    hillFar: mixHex(a.hillFar, b.hillFar, t),
    hill: mixHex(a.hill, b.hill, t),
    sun: mixHex(a.sun, b.sun, t),
    gel: mixHex(a.gel, b.gel, t),
    gelA: lerp(a.gelA, b.gelA, t),
    night,
    stars: lerp(a.stars, b.stars, t),
    lights: lerp(a.lights, b.lights, t),
    sunAz: sun.az,
    sunAlt: sun.alt,
    sunAlpha: clamp01((sun.alt + 0.04) * 8),
    moonAz: moon.az,
    moonAlt: moon.alt,
    moonAlpha: clamp01(moon.alt * 6) * night,
    moonPhase: 0.5,
  };
}

