// Fixed internal resolution. The canvas element is scaled with CSS, so the
// game always draws at 1280x720 and the browser upscales it.
export const VIEW_W = 1280;
export const VIEW_H = 720;

// Pinhole camera. FOCAL is the focal length in pixels, EYE is how high the
// camera sits above the paper floor, HORIZON is the screen row dead ahead.
export const FOCAL = 780;
export const EYE = 62;
export const HORIZON = 368;

export const ARENA_R = 900;

// Stop-motion timing. Older South Park is cutout animation shot on twos: about
// 12 unique frames a second, with pieces that hold and then jump. Lower STEP_HZ
// for a chunkier on-threes feel, raise it for something subtler.
export const STEP_HZ = 12;
/** How much each frame's length may vary, so the timing is never metronomic. */
export const STEP_JITTER = 0.45;
/** Per-piece pixel wobble: every cutout is put down slightly differently. */
export const REG_JITTER = 1.5;
// Construction-paper colours. Flat fills only.
export const PAL = {
  cream: '#f4eee0',
  paper: '#faf6ec',
  kraft: '#d8c6a4',
  kraftDark: '#b39d78',
  black: '#2b2724',
  ink: '#3a332d',
  sky: '#8fc4e0',
  skyDeep: '#74afd0',
  cloud: '#f7f2e6',
  grass: '#6f9a55',
  grassAlt: '#749f5a',
  grassDark: '#5b8546',
  hillFar: '#93b482',
  hill: '#7ea76c',
  sea: '#5f9bb0',
  seaAlt: '#69a3b7',
  seaDeep: '#4d879c',
  seaShallow: '#8dc0c9',
  sand: '#e3d5ae',
  sandDark: '#cdbb8f',
  house1: '#ded2b6',
  house2: '#cbb99a',
  house3: '#e6dcc4',
  roof: '#9c5b48',
  roof2: '#7d6357',
  window: '#8fb4c6',
  orange: '#e2683a',
  mustard: '#e3b23c',
  leaf: '#4e8b4a',
  leafDark: '#3f733c',
  navy: '#2f5d86',
  brown: '#8a5b3a',
  brownDark: '#6b4529',
  red: '#b8332c',
  grey: '#a9a49b',
  greyDark: '#8c8880',
  skin: '#e9bb92',
  skinDark: '#cf9d73',
  stone: '#c3bba9',
  stoneAlt: '#b7ae9c',
};

// The world is a big flat sheet of paper with coloured districts laid on it.
export const WORLD = 6000;

export interface District {
  name: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  ground: string;
  flavor: 'swamp' | 'hedge' | 'dock' | 'palm' | 'street';
  /** Counties and the city get a heavier label on the sheet. */
  kind: 'county' | 'city' | 'beach';
}

// Sweatport & Leonida: nine counties laid out like the state the game is
// definitely not set in — swamp and lake up north, the city on the east coast,
// the bayou and the keys down south.
export const DISTRICTS: District[] = [
  { name: 'GATOR GULCH', x0: -5000, z0: -5000, x1: -2000, z1: -2000, ground: '#4f6b3f', flavor: 'swamp', kind: 'county' },
  { name: 'LAKE LEONIDA', x0: -2000, z0: -5000, x1: 2000, z1: -2000, ground: '#7fa05e', flavor: 'hedge', kind: 'county' },
  { name: 'RETIREMENT RIDGE', x0: 2000, z0: -5000, x1: 5000, z1: -2000, ground: '#84a95f', flavor: 'palm', kind: 'county' },
  { name: 'PORT SWELTER', x0: -5000, z0: -2000, x1: -2000, z1: 2000, ground: '#8d8779', flavor: 'dock', kind: 'county' },
  { name: 'STRIP MALL FLATS', x0: -2000, z0: -2000, x1: 2000, z1: 2000, ground: '#b0a99a', flavor: 'street', kind: 'county' },
  { name: 'VICE SWEAT', x0: 2000, z0: -2000, x1: 5000, z1: 2000, ground: '#b7ab96', flavor: 'street', kind: 'city' },
  { name: 'BOGGY BAYOU', x0: -5000, z0: 2000, x1: -2000, z1: 5000, ground: '#5b6e4a', flavor: 'swamp', kind: 'county' },
  { name: 'MOTEL MILE', x0: -2000, z0: 2000, x1: 2000, z1: 5000, ground: '#c2b184', flavor: 'street', kind: 'county' },
  { name: 'PALM SWEAT BEACH', x0: 2000, z0: 2000, x1: 5000, z1: 5000, ground: '#d9c48f', flavor: 'palm', kind: 'beach' },
];

/** Roads run along the district lines, so the map reads as a grid of blocks. */
export const ROADS = [-2000, 2000];

/** How far out the roads reach; past this it is beach, then open water. */
export const ROAD_SPAN = 4300;

/** Street geometry: asphalt, kerb-to-kerb sidewalks, and lane offsets. */
export const ROAD_W = 200;
export const SIDEWALK = 58;
export const LANE = 56;

/**
 * A building is a circle in plan, not a box, and this fraction of its width is
 * the wall every system meets: your step, a round, an enemy's body, a sight
 * line. One number, so none of them can drift off the others.
 */
export const BUILDING_R = 0.36;

// Character options for the paper doll.
export const SKIN_TONES = ['#f2d3b3', '#e9bb92', '#c98d63', '#8a5b3a', '#5c3b26'];

export const HAIR_OPTIONS: { style: number; color: string; label: string }[] = [
  { style: 1, color: '#5b3c2a', label: 'BALL CAP' },
  { style: 2, color: '#2b2724', label: 'SPIKY' },
  { style: 3, color: '#8a5b3a', label: 'MOP' },
  { style: 0, color: '#c9a227', label: 'SIDE TUFTS' },
  { style: 4, color: '#1f1a1b', label: 'CURLS' },
  { style: 5, color: '#2a2d33', label: 'MASK' },
];

/** The character drawn from a fixed art sheet: her outfit colours are baked in. */
export const FIXED_LOOK_STYLE = 4;

export const SHIRT_COLORS = ['#c8493d', '#3f80b2', '#e0ad3c', '#4e8b4a', '#6b4b8a', '#d9d3c5'];
export const PANT_COLORS = ['#3d4e69', '#2b2724', '#8a5b3a', '#5b6e4a'];
