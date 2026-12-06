import {
  BUILDING_R,
  DISTRICTS,
  District,
  EYE,
  FIXED_LOOK_STYLE,
  HAIR_OPTIONS,
  HORIZON,
  LANE,
  PAL,
  PANT_COLORS,
  REG_JITTER,
  ROAD_SPAN,
  ROAD_W,
  ROADS,
  SHIRT_COLORS,
  SIDEWALK,
  SKIN_TONES,
  STEP_HZ,
  STEP_JITTER,
  VIEW_H,
  VIEW_W,
  WORLD,
} from './config';
import {
  Cam,
  Scene,
  clampPitch,
  cloudDriftSpeed,
  drawBackdrop,
  drawFloor,
  drawFloorFlecks,
  fillGroundPoly,
  fillGroundQuad,
  fillPitched,
  pitchPx,
  projectAt,
} from './renderer';
import { Space } from './space';
import { castShadows, type Caster, type ShadowBox } from './cast';
import { GunState, drawGun } from './guns';
import { STOP_LINE, lightState, nearestRoad } from './traffic';
import { Weather } from './weather';
import { WeatherAudio } from './weather-audio';
import { Sfx } from './sfx';
import { Hdr } from './hdr';
import {
  CIV_LOOKS,
  Debris,
  Enemy,
  Look,
  makeDebris,
  makeEnemy,
  Ragdoll,
  makeRagdoll,
  updateDebris,
  updateRagdoll,
  updateEnemy,
} from './entities';
import {
  CustomizeState,
  drawBanner,
  drawBlast,
  drawBuilding,
  drawBush,
  drawCrate,
  drawCrosshair,
  drawCustomize,
  drawEnemy,
  drawFire,
  drawSwim,
  drawHeldGun,
  AIR_LIFT,
  drawDialogue,
  drawHouse,
  drawHud,
  drawWeaponWheel,
  drawLamp,
  drawSignal,
  drawLootCard,
  drawLoosePart,
  drawMinimap,
  drawObjective,
  drawNameTag,
  drawPalm,
  drawRock,
  plate,
  drawSign,
  drawStars,
  drawTitle,
  TITLE_RESUME,
  drawTree,
  drawTuft,
  drawVehicle,
} from './art';
import { hash, paperEllipse, paperRect, paperText } from './paper';
import { DAY_SECONDS, Sky, skyAt } from './daylight';
import { CockpitState, drawCockpit } from './cockpit';
import { drawFlareOverlay, drawPaperTexture, sunAngle, sunRidge } from './renderer';
import { drawDeath } from './death';
import {
  ENTRY,
  GARAGE_SPOT,
  SHOPS,
  ShopKind,
  WALK,
  doorOf,
  drawInterior,
  drawShopFront,
  pickCard,
} from './interiors';
import {
  CAREER,
  clearRun,
  loadRun,
  recordGun,
  recordRun,
  recordWave,
  saveCareer,
  saveRun,
  type RunSave,
} from './progress';
import { PAGE_NAMES, PAUSE_COUNT, drawOptions, drawPauseMenu, optionPick, optionRows, pausePick } from './menu';
import { SETTINGS, dayMul, resetSettings, viewMul } from './settings';
import { PhoneTask, PhoneView, appDef, drawPhone, formatMoney, phonePick } from './phone';
import { ringSound } from './ring';
import {
  MAP_VIEW,
  MAP_ZOOM_MAX,
  MAP_ZOOM_MIN,
  MapCam,
  MapView,
  drawMapScreen,
  mapClamp,
  mapOpenZoom,
  mapUnproject,
} from './map';
import { ITEMS, Loadout } from './inventory';
import { WATERS, coastSpans, waterAt } from './geo';
import { RtBox, sunVisible } from './raytrace';
import { NPC_SPOTS, NPCS, Npc } from './npcs';
import {
  GARAGE_MODELS,
  GarageModel,
  HANDLING,
  Vehicle,
  garageModelFor,
  makeBoat,
  makeCar,
  makeGarageCar,
  makeTraffic,
} from './vehicles';

type PropKind = 'tree' | 'palm' | 'crate' | 'rock' | 'bush' | 'sign' | 'lamp' | 'signal';

interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  r: number;
  seed: number;
  /** Signals only: 0 watches the north/south road, 1 the east/west one. */
  axis?: 0 | 1;
}

/** Footprint half extents and height of each prop, for the shadow it throws. */
const PROP_SHADOW: Record<PropKind, [number, number, number]> = {
  tree: [34, 34, 205],
  palm: [24, 24, 230],
  bush: [30, 30, 44],
  crate: [22, 22, 38],
  rock: [24, 24, 30],
  lamp: [6, 6, 150],
  signal: [8, 8, 176],
  sign: [12, 12, 92],
};

interface Tuft {
  x: number;
  z: number;
  s: number;
  seed: number;
}

interface Stone {
  x: number;
  z: number;
  w: number;
  d: number;
  seed: number;
  color: string;
}

interface Mark {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** A dark stain on the paper floor. */
interface Blood {
  x: number;
  z: number;
  r: number;
  seed: number;
}

/** A round buried in a wall, sitting on the paper at the height it struck. */
interface Hole {
  x: number;
  z: number;
  /** Height over the floor: shots fly flat from the eye, so this is the eye. */
  h: number;
  seed: number;
  /** Seconds since it was punched, for the pop as it appears. */
  age: number;
}

/** A job that came in over the phone. */
interface Task extends PhoneTask {
  kind: 'deliver' | 'pickup' | 'hit';
  x: number;
  z: number;
  target?: Enemy;
}

/** A puff of tyre smoke or fire smoke, rising off the street. */
interface Puff {
  x: number;
  z: number;
  y: number;
  r: number;
  life: number;
  rise: number;
  vx: number;
  vz: number;
  seed: number;
  dark: boolean;
  /** A red spray off a body rather than smoke: it falls instead of rising. */
  blood?: boolean;
}

const TAU = Math.PI * 2;

/**
 * Which of an object's four sides we are standing in front of: 0 is its face,
 * 2 is its back, 1 and 3 are the flanks. Every cutout keeps its flat drawing,
 * we just swap the cut depending on where you walked round to.
 */
function viewSide(cx: number, cz: number, x: number, z: number, face: number): number {
  const a = Math.atan2(cx - x, cz - z) - face;
  return Math.round((((a % TAU) + TAU) % TAU) / (Math.PI / 2)) % 4;
}

interface Loot {
  x: number;
  z: number;
  def: string;
  seed: number;
}

interface Building {
  x: number;
  z: number;
  w: number;
  h: number;
  color: string;
  seed: number;
  /** Downtown block rather than a house. */
  tall: boolean;
  /** Which way the shopfront looks, so the sides and back read differently. */
  face: number;
  /** A shop you can walk into, and which counter it keeps. */
  shop?: ShopKind;
}

interface Pond {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export type Mode = 'title' | 'customize' | 'playing' | 'paused' | 'over';

const SPEED = 215;
const STRAFE = 185;
const TURN = 1.8;
/** A hop: launch speed, pull of the sheet, and how far a crouch drops the lens. */
const JUMP_V = 380;
const GRAV = 1500;
const CROUCH_DROP = 22;
/** The height a hop actually reaches, which the doll's air pose reads off. */
const HOP_PEAK = (JUMP_V * JUMP_V) / (2 * GRAV);
/** Landing spring: critically damped at 16 rad/s, so a full hop dips ~11 units
 * and settles inside a quarter second. DIP_KICK is the speed it starts with. */
const DIP_W = 16;
const DIP_KICK = 480;
/** Fraction to close on a target in dt seconds, matching `k` in one 1/60 s frame. */
const ease = (k: number, dt: number): number => 1 - Math.pow(1 - k, dt * 60);
const RELOAD_TIME = 1.15;
/** How long a call rings before it goes to voicemail, and the gap between rings. */
const RING_TIME = 10;
const RING_EVERY = 2;

/** Third-person rig: how far back the lens sits, how close it may crowd in, and
 * how high it is held so the doll stays in the lower half of the frame. */
const THIRD_DIST = 580;
const THIRD_MIN = 300;
const THIRD_EYE = 140;
/** How far you can turn your head left or right of the nose while driving. */
const CAR_LOOK_MAX = 2.2;

/** Past this much water under the feet, the bottom is out of reach: you swim. */
const WADE_DEPTH = 70;
/** The deepest the shore-distance model reads; open sea settles at this. */
const DEEP_WATER = 320;
/** How far the lens sinks wading, swimming, and with your head under it. */
const WADE_DROP = 10;
const SWIM_DROP = 34;
const DIVE_DROP = 12;
/** Seconds in a lungful, and how fast it fills again once you are up. */
const BREATH_TIME = 9;

/** How long a patch of foam sits on the water before the sheet takes it back. */
const WAKE_LIFE = 2.4;

export class Game {
  mode: Mode = 'title';
  cam: Cam = { x: 0, z: 300, yaw: 0 };

  /** Which loop the run is in: the open street, or one wave after another. */
  run: 'open' | 'wave' = 'open';
  /** Waves started this run, how many spawned in the last one, and what is live. */
  wave = 0;
  waveTotal = 0;
  private waveState: 'idle' | 'active' | 'clear' = 'idle';
  /** Countdown between a cleared wave and the next one moving in. */
  private waveT = 0;
  /** Seconds since the run was last written down. */
  private runSaveT = 0;
  /**
   * The highest wave this run has been paid for. A resumed wave comes back with
   * a full ring, so without this the clear bonus could be farmed by quitting.
   */
  private paidThrough = 0;
  /** Bodies of the current wave whose points are already banked. */
  private paidKills = 0;
  /** Bodies dropped since this wave last rolled in, which is the ordinal the
   *  replay is checked against. */
  private waveKills = 0;

  /**
   * The camera the frame is drawn from. The live `cam` below is the player rig;
   * this snapshot lets the picture, reticle and shot agree on one pose.
   */
  private shotCam: Cam = { x: 0, z: 300, yaw: 0, eye: EYE, pitch: 0 };

  /** V swaps between the gun view and a camera behind your own paper doll. */
  third = false;
  /** Where the doll is looking, so orbiting the camera shows its other side. */
  pFace = 0;
  private pWalk = 0;
  private pLegs = 0;
  private pGait = 0;
  /** Height above the sheet and the speed carrying it, on foot only. */
  private hopY = 0;
  private hopV = 0;
  /** 0 standing, 1 crouched, eased so the lens slides instead of snapping. */
  private crouch = 0;
  /** Landing spring on the chase cam: offset from the boom, and its speed. */
  private landDip = 0;
  private landDipV = 0;
  /** Last frame time, so the camera springs run on seconds, not on frames. */
  private lastDt = 1 / 60;
  /** Smoothed boom length, so stepping past a wall does not snap the camera. */
  private camDist = THIRD_DIST;
  /** Smoothed chase-cam height, so a jump trails the doll instead of lifting it. */
  private camEye = THIRD_EYE;

  /** How far the shore is from the water under your feet, and where it was read. */
  private depth = 0;
  private depthX = 1e9;
  private depthZ = 1e9;
  /** 0 dry, 1 in the water; then 0 with the feet down, 1 swimming. */
  private wade = 0;
  private swim = 0;
  /** 0 with your head up, 1 under, and the air left while under. */
  private dive = 0;
  private breath = 1;
  /** Set when a lungful runs out, so the key is let go before diving again. */
  private winded = false;
  /** Stroke phase, so the arms paddle even while you hold still. */
  private stroke = 0;

  health = 100;
  ammo = 12;
  reloadT = 0;
  cool = 0;
  recoil = 0;
  flash = 0;
  score = 0;
  kills = 0;

  /** Wanted level, 0-5. */
  heat = 0;
  private crimeT = 0;
  private copTimer = 0;
  private civTimer = 0;
  districtName = 'STRIP MALL FLATS';

  /** The player's paper doll, chosen on the customisation screen. */
  look: Look = {
    skin: SKIN_TONES[1],
    skinDark: '#cf9d73',
    hair: HAIR_OPTIONS[0].color,
    shirt: SHIRT_COLORS[0],
    pants: PANT_COLORS[0],
    hairStyle: HAIR_OPTIONS[0].style,
  };
  /** Index into each option list. */
  sel = [1, 0, 0, 0];
  row = 0;

  loadout = new Loadout();
  /** The weapon wheel: held open on TAB, with the world dragging behind it. */
  wheelOpen = false;
  /** Which spoke the pointer is over, and how far the ring has opened. */
  wheelSel = 0;
  private wheelT = 0;
  /** Pointer offset from the middle of the screen while the pointer is locked. */
  private wheelX = 0;
  private wheelY = 0;
  mouseX = 0;
  mouseY = 0;
  loot: Loot[] = [];
  marks: Mark[] = [];
  vehicles: Vehicle[] = [];
  driving: Vehicle | null = null;
  buildings: Building[] = [];
  ponds: Pond[] = [];
  npcs: Npc[] = [];
  talkNpc: Npc | null = null;
  talkLine = 0;

  enemies: Enemy[] = [];
  debris: Debris[] = [];
  ragdolls: Ragdoll[] = [];
  blood: Blood[] = [];
  /** Holes shot through the walls, drawn where each round stopped. */
  holes: Hole[] = [];
  /** The Florida weather over the set: squalls, lightning, sun showers. */
  weather = new Weather();
  /** Rain and thunder, tuned to whatever the weather is doing. */
  sound = new WeatherAudio();
  /** The run's own voice: shots, steps, water, the wheel, a paid job. */
  sfx = new Sfx();
  /** The bloom-and-shoulder pass that stands in for an HDR buffer. */
  hdr = new Hdr();
  /** Above the weather: auroras, meteors, the moon's age, the comet watch. */
  space = new Space();
  /** Rubber laid down by a sliding car. */
  skids: { x: number; z: number; ang: number; seed: number }[] = [];
  /** Foam off a boat: it spreads, fades, and stays where the hull was. */
  wakes: { x: number; z: number; ang: number; side: number; seed: number; age: number }[] = [];
  /** Where the last patch was laid, so the trail keeps its density at any speed. */
  private wakeX = 0;
  private wakeZ = 0;
  /** Blast scars burnt into the paper. */
  scorch: { x: number; z: number; r: number; seed: number }[] = [];
  /** Tyre smoke, fire smoke, and everything else that rises. */
  puffs: Puff[] = [];
  /** Live fireballs. */
  booms: { x: number; z: number; t: number; seed: number }[] = [];
  private skidT = 0;

  // Phone, cash and the work that comes in over it.
  phoneOpen = false;
  /** The full map screen: the world holds still while it is up. */
  mapOpen = false;
  /** Where the map screen is looking, and how close in. */
  mapCam: MapCam = { x: 0, z: 0, zoom: 1 };
  private mapDragX = 0;
  private mapDragY = 0;
  phoneScreen = 'home';
  phoneSel = 0;
  phoneNote = '';
  installed = ['contacts', 'messages', 'jobs', 'wallet', 'store'];
  cash = 750;
  transactions: { label: string; amount: number }[] = [];
  messages: { from: string; title: string; body: string }[] = [];
  unread = 0;
  tasksDone = 0;
  flashlightOn = false;
  incoming: Task | null = null;
  mission: Task | null = null;
  private callTimer = 26;
  private ringT = 0;
  /** Seconds of ringing left, and the countdown to the next chirp. */
  private ringLeft = 0;
  private ringBeat = 0;

  // Pause and options screens.
  menuSel = 0;
  optPage = 0;
  optRow = 0;
  settingsOpen = false;
  /** Fired when the pause menu asks for the opening reel again. */
  onReplayIntro?: () => void;
  /** Steering wheel angle in radians, driven by the steering input. */
  wheelAngle = 0;
  /** How far you are looking away from the nose while driving, in radians. */
  carLook = 0;

  /** Seconds since the death screen came up, and what it will cost you. */
  deathT = 0;
  medBill = 0;

  /** Money popup, and how long the control hints stay on screen. */
  cashFlash = 0;
  cashDelta = 0;
  hintT = 0;

  props: Prop[] = [];
  tufts: Tuft[] = [];
  stones: Stone[] = [];
  /** The boxes the sun can hit, for the flare's occlusion test. */
  private rtBoxes: RtBox[] = [];
  /** Every building's plot, turned to its shopfront, for its ground shade. */
  private shadowBoxes: ShadowBox[] = [];
  /** The floor: sand at the waterline, then the county colour over the top. */
  shore: { x0: number; z0: number; x1: number; z1: number }[] = [];
  land: { x0: number; z0: number; x1: number; z1: number; color: string }[] = [];

  keys = new Set<string>();
  shootHeld = false;
  pointerLocked = false;

  bannerT = 0;
  bannerText = '';
  /**
   * Set when the browser will not hand over the pointer — a framed preview, or
   * a lock the page refused. The first run says so once, so a mouse that will
   * not capture reads as the browser's rule rather than as a broken game.
   */
  pointerLockBlocked = false;
  /**
   * The room you are standing in, if any. A shop is its own little set: the
   * street stops updating and the camera walks a paper floor instead.
   */
  interior: { kind: ShopKind; seed: number; fade: number; hot: number } | null = null;
  /** Where the street door put you, so leaving puts you back on the sidewalk. */
  private shopReturn = { x: 0, z: 0, yaw: 0 };
  /** The garage you walked into, and the car it keeps, while you are inside it. */
  private garageBuilding: Building | null = null;
  private garageModel: GarageModel | null = null;
  /** False while this garage's car is out on the street instead of on the slab. */
  private garageStocked = true;
  /**
   * The car each garage has out in the world, by building seed. It stays here
   * until that car is wrecked, which is the only thing that puts another one on
   * the slab — otherwise a garage is a free car tap.
   */
  private garageCars = new Map<number, Vehicle>();

  swayX = 0;
  swayY = 0;
  bob = 0;
  shake = 0;
  lastYaw = 0;
  hot = false;
  clock = 0;
  /**
   * How far the cloud sheet has travelled, in pixels. Integrated rather than
   * read off the clock, so a squall picking up does not rewind the deck, and a
   * fresh run carries on from wherever the sky already was.
   */
  cloudDrift = 0;
  /** In-game hour, 0-24. One whole paper day is DAY_SECONDS of real time. */
  hour = 17.4;

  scene = new Scene();

  acc = 0;
  tick = 0;

  constructor() {
    this.buildWorld();
    this.lastYaw = this.cam.yaw;
  }

  get maxAmmo(): number {
    return this.loadout.current.mag ?? 12;
  }

  // -------------------------------------------------------------------------
  // World
  // -------------------------------------------------------------------------

  private buildWorld(): void {
    // Streets: asphalt down the middle, a sidewalk on each kerb, and painted
    // centre dashes. They run along the district lines.
    let si = 0;
    const ASPHALT = '#7d786e';
    const KERB = '#d3cbb8';
    // The roads stop where the coast starts, so every lane in the grid is dry
    // land from end to end.
    for (const rx of ROADS) {
      for (let z = -ROAD_SPAN; z < ROAD_SPAN; z += 600) {
        if (waterAt(rx, z + 300)) continue;
        this.stones.push({ x: rx - ROAD_W / 2, z, w: ROAD_W, d: 600, seed: si++, color: ASPHALT });
        this.stones.push({ x: rx - ROAD_W / 2 - SIDEWALK, z, w: SIDEWALK, d: 600, seed: si++, color: KERB });
        this.stones.push({ x: rx + ROAD_W / 2, z, w: SIDEWALK, d: 600, seed: si++, color: KERB });
        for (let m = 0; m < 3; m++) {
          this.marks.push({ x: rx - 6, z: z + 60 + m * 200, w: 12, d: 90 });
        }
        // street lamps down both sidewalks
        this.props.push({ kind: 'lamp', x: rx + ROAD_W / 2 + SIDEWALK / 2, z, r: 0, seed: si++ });
        this.props.push({ kind: 'lamp', x: rx - ROAD_W / 2 - SIDEWALK / 2, z, r: 0, seed: si++ });
      }
    }
    for (const rz of ROADS) {
      for (let x = -ROAD_SPAN; x < ROAD_SPAN; x += 600) {
        if (waterAt(x + 300, rz)) continue;
        this.stones.push({ x, z: rz - ROAD_W / 2, w: 600, d: ROAD_W, seed: si++, color: ASPHALT });
        this.stones.push({ x, z: rz - ROAD_W / 2 - SIDEWALK, w: 600, d: SIDEWALK, seed: si++, color: KERB });
        this.stones.push({ x, z: rz + ROAD_W / 2, w: 600, d: SIDEWALK, seed: si++, color: KERB });
        for (let m = 0; m < 3; m++) {
          this.marks.push({ x: x + 60 + m * 200, z: rz - 6, w: 90, d: 12 });
        }
        this.props.push({ kind: 'lamp', x, z: rz + ROAD_W / 2 + SIDEWALK / 2, r: 0, seed: si++ });
        this.props.push({ kind: 'lamp', x, z: rz - ROAD_W / 2 - SIDEWALK / 2, r: 0, seed: si++ });
      }
    }

    // A signal on each corner of every dry crossing: one head for each road.
    const corner = ROAD_W / 2 + SIDEWALK / 2 + 36;
    for (const rx of ROADS) {
      for (const rz of ROADS) {
        if (waterAt(rx, rz)) continue;
        this.props.push({ kind: 'signal', x: rx + corner, z: rz - corner, r: 0, seed: si++, axis: 0 });
        this.props.push({ kind: 'signal', x: rx - corner, z: rz + corner, r: 0, seed: si++, axis: 1 });
      }
    }

    // The floor itself: 150-unit strips of the coast polygon, split across the
    // counties, with a wider sand strip behind them so there is always a beach.
    // Land outside the counties (the panhandle and the southern tip) gets a
    // dune colour, so no walkable ground is ever left unpainted.
    const BAND = 150;
    const SAND = 70;
    const DUNE = '#8f9a5e';
    const put = (x0: number, x1: number, z0: number, z1: number, color: string) => {
      if (x1 - x0 < 6) return;
      this.land.push({ x0, z0, x1, z1, color });
      this.shore.push({ x0: x0 - SAND, z0: z0 - SAND * 0.7, x1: x1 + SAND, z1: z1 + SAND * 0.7 });
    };
    for (let z = -WORLD; z < WORLD; z += BAND) {
      const spans = coastSpans(z + BAND / 2);
      if (!spans.length) continue;
      for (const [sa, sb] of spans) {
        const cuts: [number, number, string][] = [];
        for (const d of DISTRICTS) {
          if (z + BAND <= d.z0 || z >= d.z1) continue;
          const a = Math.max(sa, d.x0);
          const b = Math.min(sb, d.x1);
          if (b - a > 6) cuts.push([a, b, d.ground]);
        }
        cuts.sort((p, q) => p[0] - q[0]);
        const bz0 = Math.max(z, -WORLD);
        const bz1 = Math.min(z + BAND, WORLD);
        let x = sa;
        for (const [a, b, color] of cuts) {
          if (a > x + 6) put(x, a, bz0, bz1, DUNE);
          put(a, b, bz0, bz1, color);
          x = Math.max(x, b);
        }
        if (sb > x + 6) put(x, sb, bz0, bz1, DUNE);
      }
    }

    const onRoad = (v: number) => ROADS.some((r) => Math.abs(v - r) < 190);

    // scrub everywhere that is not road
    for (let i = 0; i < 1800; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 60 + Math.sqrt(Math.random()) * (WORLD - 120);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (onRoad(x) || onRoad(z)) continue;
      if (waterAt(x, z)) continue;
      this.tufts.push({ x, z, s: 0.7 + Math.random() * 0.7, seed: i });
    }

    const flavors: Record<District['flavor'], PropKind[]> = {
      swamp: ['bush', 'tree', 'rock'],
      hedge: ['tree', 'bush', 'crate'],
      dock: ['crate', 'rock', 'crate'],
      palm: ['palm', 'bush', 'palm'],
      street: ['crate', 'rock', 'tree'],
    };
    const radii: Record<PropKind, number> = {
      tree: 26,
      palm: 22,
      crate: 24,
      rock: 24,
      bush: 0,
      sign: 0,
      lamp: 0,
      signal: 0,
    };

    DISTRICTS.forEach((d, di) => {
      const cx = (d.x0 + d.x1) / 2;
      const cz = (d.z0 + d.z1) / 2;

      // Every county gets a place to be: downtown, a lake town, a beach, or
      // deep swamp.
      if (di === 0) {
        this.woods(cx - 420, cz - 300, 460, 78, di * 100);
        this.pond(cx + 600, cz + 400, 300, 220);
      } else if (di === 1) {
        this.town(cx, cz + 420, 8, di * 100);
      } else if (di === 2) {
        this.town(cx, cz, 7, di * 100);
        this.woods(cx + 760, cz + 520, 320, 44, di * 100);
      } else if (di === 3) {
        this.town(cx - 220, cz, 7, di * 100);
        this.pond(cx + 780, cz - 420, 320, 240);
      } else if (di === 4) {
        this.city(cx, cz, di * 100);
      } else if (di === 5) {
        this.city(cx, cz - 200, di * 100);
      } else if (di === 6) {
        this.woods(cx + 240, cz - 320, 580, 96, di * 100);
        this.woods(cx - 520, cz + 480, 360, 50, di * 100);
      } else if (di === 7) {
        this.town(cx, cz, 9, di * 100);
      } else {
        this.town(cx - 300, cz + 420, 7, di * 100);
        this.woods(cx + 520, cz + 620, 300, 40, di * 100);
      }

      const kinds = flavors[d.flavor];
      for (let i = 0; i < 24; i++) {
        const x = d.x0 + 140 + Math.random() * (d.x1 - d.x0 - 280);
        const z = d.z0 + 140 + Math.random() * (d.z1 - d.z0 - 280);
        if (onRoad(x) || onRoad(z)) continue;
        if (this.blocked(x, z, 90)) continue;
        if (waterAt(x, z)) continue;
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        this.props.push({ kind, x, z, r: radii[kind], seed: di * 31 + i });
      }
    });

    // the sign that greets you
    this.placeShops();
    this.props.push({ kind: 'sign', x: 210, z: 940, r: 0, seed: 777 });
    this.props.push({ kind: 'sign', x: -320, z: -640, r: 0, seed: 778 });

    for (let i = 0; i < 30; i++) {
      const d = DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
      const spot = this.freeSpot(d, 60);
      this.civilian(spot.x, spot.z, i);
    }

    // people you can actually talk to
    for (const spot of NPC_SPOTS) {
      const d = DISTRICTS[spot.district];
      let x = (d.x0 + d.x1) / 2 + spot.ox;
      let z = (d.z0 + d.z1) / 2 + spot.oz;
      let found = !this.blocked(x, z, 45);
      for (let ring = 1; ring < 7 && !found; ring++) {
        for (let a = 0; a < 8 && !found; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const nx = x + Math.cos(ang) * ring * 58;
          const nz = z + Math.sin(ang) * ring * 58;
          if (!this.blocked(nx, nz, 45)) {
            x = nx;
            z = nz;
            found = true;
          }
        }
      }
      this.npcs.push({
        def: NPCS[spot.def],
        x,
        z,
        seed: spot.def * 17 + 3,
        talked: false,
        face: hash(spot.def * 7.3) * TAU,
      });
    }

    // Loot scattered across every district: guns only, since the wheel is the
    // only thing there is to put them on now.
    const pool = ['smg', 'shotgun', 'rifle'];
    for (let i = 0; i < 8; i++) {
      for (const d of DISTRICTS) {
        const spot = this.freeSpot(d, 50);
        this.loot.push({
          x: spot.x,
          z: spot.z,
          def: pool[Math.floor(Math.random() * pool.length)],
          seed: i * 37 + 5,
        });
      }
    }
    // a couple within sight of the spawn so the wheel does not stay empty
    this.loot.push({ x: 130, z: 470, def: 'shotgun', seed: 901 });
    this.loot.push({ x: -190, z: 400, def: 'smg', seed: 902 });

    // Parked cars around every town centre, plus rush hour on the streets.
    DISTRICTS.forEach((d, di) => {
      const cx = (d.x0 + d.x1) / 2;
      const cz = (d.z0 + d.z1) / 2;
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        const x = cx + Math.cos(a) * 470;
        const z = cz + Math.sin(a) * 470;
        if (this.blocked(x, z, 80)) continue;
        this.vehicles.push(makeCar(x, z, Math.random() * Math.PI * 2, di * 7 + i + 1, false, true));
      }
    });
    this.vehicles.push(...makeTraffic());
    this.moorBoats();

    // Everything a sun ray can hit: buildings as their footprint and height,
    // trees, palms, crates and rocks as a box the size of their trunk.
    for (const b of this.buildings) {
      this.rtBoxes.push({ x: b.x, z: b.z, hx: b.w * 0.42, hz: b.w * 0.42, h: b.h });
      // The plot is w across the facade and w deep — the square the collision
      // and the shopfront apron already assume.
      this.shadowBoxes.push({ x: b.x, z: b.z, half: b.w / 2, face: b.face, h: b.h });
    }
    for (const p of this.props) {
      if (p.r <= 0) continue;
      const h = p.kind === 'tree' ? 104 : p.kind === 'palm' ? 94 : p.kind === 'crate' ? 26 : 16;
      this.rtBoxes.push({ x: p.x, z: p.z, hx: p.r, hz: p.r, h });
    }
  }

  /**
   * 0..1: how much of the sun clears the roofs and the ridge. Roofs are ray
   * tested at the elevation the sun's pixel implies, so a house that covers
   * the sun on screen is the one that puts the flare out.
   */
  private sunSeen(cam: Cam, sky: Sky): number {
    const ridge = sunRidge(sky);
    if (ridge <= 0 || sky.sunAlpha < 0.02) return 0;
    const lit = sunVisible(this.rtBoxes, cam.x, cam.eye ?? EYE, cam.z, sky.sunAz, sunAngle(sky));
    return lit * ridge;
  }

  /**
   * The cut-outs' own shadows: every car, tree and lamp post throws a hard
   * paper silhouette along the light, so the same scene reads at dawn, noon
   * and dusk without a single soft pixel.
   */
  private castPaper(ctx: CanvasRenderingContext2D, cam: Cam, sky: Sky): void {
    const casters: Caster[] = [];
    if (SETTINGS.shadows) {
      for (const v of this.vehicles) {
        if (Math.abs(v.x - cam.x) > 1300 || Math.abs(v.z - cam.z) > 1300) continue;
        casters.push({ x: v.x, z: v.z, rx: 48, rz: 26, h: v.wrecked ? 24 : 44 });
      }
      // Characters are left out on purpose: each one wears the show's flat
      // lens under its feet (drawCharacterShadow), and a long shade beneath it
      // would fight that look. The ragdolls and the player are left out too.
      for (const p of this.props) {
        if (Math.abs(p.x - cam.x) > 1300 || Math.abs(p.z - cam.z) > 1300) continue;
        const s = PROP_SHADOW[p.kind];
        casters.push({ x: p.x, z: p.z, rx: s[0], rz: s[1], h: s[2] });
      }
    }
    // The traced setting adds the buildings and props as their own boxes, in the
    // same flat tone and the same path, so a house's shade and a car's shade
    // meet as one cut-out instead of two greys stacking.
    castShadows(ctx, cam, sky, casters, SETTINGS.rt ? this.shadowBoxes : []);
  }

  private civilian(x: number, z: number, seed: number): void {
    const lim = WORLD - 80;
    x = Math.max(-lim, Math.min(lim, x));
    z = Math.max(-lim, Math.min(lim, z));
    const e = makeEnemy('civilian', x, z);
    e.look = CIV_LOOKS[seed % CIV_LOOKS.length];
    e.tx = x + (Math.random() - 0.5) * 700;
    e.tz = z + (Math.random() - 0.5) * 700;
    this.enemies.push(e);
  }

  /**
   * The storefronts and the two garages, put where you will trip over them: on
   * the paper street just up from the spawn, facing the road. Each is an
   * ordinary building with a shop on it, so the walls, the shade and the
   * collision are the ones every other block already uses.
   */
  private placeShops(): void {
    const plan: { kind: ShopKind; x: number; z: number }[] = [
      { kind: 'guns', x: -280, z: 700 },
      { kind: 'clothes', x: 260, z: 760 },
      { kind: 'food', x: -10, z: 960 },
      // Two garages, one off each end of the block: the seed decides which of
      // the two cars each one keeps, and they are seeded an odd and an even
      // apart so a walk up the street has both in it.
      { kind: 'garage', x: 620, z: 940 },
      { kind: 'garage', x: -640, z: 820 },
    ];
    const colors: Record<ShopKind, string> = {
      guns: '#c4b49a',
      clothes: '#d3bfae',
      food: '#c9c3a6',
      garage: '#a8a49a',
    };
    plan.forEach((p, i) => {
      // Nudge off whatever the generator already put on that lot.
      let x = p.x;
      let z = p.z;
      for (let k = 0; k < 24; k++) {
        if (!this.blocked(x, z, 150) && !waterAt(x, z)) break;
        x = p.x + Math.cos(k * 1.9) * (40 + k * 26);
        z = p.z + Math.sin(k * 1.9) * (40 + k * 26);
      }
      this.buildings.push({
        x,
        z,
        w: 190,
        h: 190,
        color: colors[p.kind],
        seed: 900 + i * 17,
        tall: false,
        // Facing back down the street at the spawn, where the player starts.
        face: Math.atan2(0 - x, 300 - z),
        shop: p.kind,
      });
    });
  }

  private city(cx: number, cz: number, seed: number): void {
    const colors = ['#c9bfa8', '#b8a58c', '#a9b3b0', '#c4a98f', '#b8b7ad'];
    const cols = 4;
    const rows = 3;
    for (let i = 0; i < cols; i++) {
      for (let k = 0; k < rows; k++) {
        if (Math.random() < 0.12) continue;
        const x = cx + (i - (cols - 1) / 2) * 250 + (Math.random() - 0.5) * 40;
        const z = cz + (k - (rows - 1) / 2) * 250 + (Math.random() - 0.5) * 40;
        if (waterAt(x, z)) continue;
        this.buildings.push({
          x,
          z,
          w: 150 + Math.random() * 80,
          h: 330 + Math.random() * 220,
          color: colors[Math.floor(Math.random() * colors.length)],
          seed: seed + i * 13 + k,
          tall: true,
          face: Math.atan2(cx - x, cz - z),
        });
      }
    }
  }

  private town(cx: number, cz: number, n: number, seed: number): void {
    const colors = ['#d9cdb2', '#cdbda0', '#c9c3b4'];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const r = 260 + Math.random() * 220;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (waterAt(x, z)) continue;
      this.buildings.push({
        x,
        z,
        w: 104 + Math.random() * 64,
        h: 170 + Math.random() * 44,
        color: colors[Math.floor(Math.random() * colors.length)],
        seed: seed + i,
        tall: false,
        face: Math.atan2(cx - x, cz - z),
      });
    }
  }

  private woods(cx: number, cz: number, r: number, n: number, seed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * r;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      if (ROADS.some((rd) => Math.abs(x - rd) < 110 || Math.abs(z - rd) < 110)) continue;
      if (waterAt(x, z)) continue;
      this.props.push({
        kind: Math.random() < 0.78 ? 'tree' : 'bush',
        x,
        z,
        r: 22,
        seed: seed + i,
      });
    }
  }

  private pond(x: number, z: number, rx: number, rz: number): void {
    if (ROADS.some((rd) => Math.abs(x - rd) < rx + 140 || Math.abs(z - rd) < rz + 140)) return;
    this.ponds.push({ x, z, rx, rz });
  }

  private blocked(x: number, z: number, pad: number): boolean {
    if (waterAt(x, z)) return true;
    for (const b of this.buildings) {
      if (Math.abs(x - b.x) < b.w * 0.5 + pad && Math.abs(z - b.z) < b.w * 0.5 + pad) return true;
    }
    for (const p of this.ponds) {
      const dx = (x - p.x) / (p.rx + pad);
      const dz = (z - p.z) / (p.rz + pad);
      if (dx * dx + dz * dz < 1) return true;
    }
    return false;
  }

  private freeSpot(d: District, pad: number): { x: number; z: number } {
    for (let k = 0; k < 14; k++) {
      const x = d.x0 + 150 + Math.random() * (d.x1 - d.x0 - 300);
      const z = d.z0 + 150 + Math.random() * (d.z1 - d.z0 - 300);
      if (!this.blocked(x, z, pad)) return { x, z };
    }
    return { x: (d.x0 + d.x1) / 2, z: (d.z0 + d.z1) / 2 };
  }

  /**
   * The hardware the law carries at a given pressure. Cops in the open air run
   * off the wanted level; wave cops off how deep into the run you are. Either
   * way the drop reads the same field, so what they shoot you with is what they
   * leave on the paper.
   */
  private copGun(tier: number): string {
    return tier >= 4 ? 'rifle' : tier >= 2 ? 'double' : 'revolver';
  }

  spawnCop(): void {
    let x = this.cam.x;
    let z = this.cam.z;
    // Cops come in on dry land, never wading out of the bay.
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 520 + Math.random() * 220;
      x = Math.max(-WORLD + 60, Math.min(WORLD - 60, this.cam.x + Math.cos(a) * r));
      z = Math.max(-WORLD + 60, Math.min(WORLD - 60, this.cam.z + Math.sin(a) * r));
      // Dry and clear of walls: a cop spawned inside a shop gets snapped out of
      // it the moment the collision runs, which reads as a pop.
      if (!this.blocked(x, z, 40)) break;
    }
    const cop = makeEnemy('cop', x, z);
    // The hardware climbs with the heat, and the drop follows the same ladder, so
    // what you take off a cop is what he was shooting at you with.
    cop.gun = this.copGun(this.heat);
    this.enemies.push(cop);
  }

  // -------------------------------------------------------------------------
  // Flow
  // -------------------------------------------------------------------------

  /** The plan's title card, ahead of the changing room. */
  toTitle(): void {
    this.mode = 'title';
    this.keys.clear();
    this.resumeOffer = undefined;
  }

  /** Leave the title card for the character screen. */
  toCustomize(): void {
    if (this.mode === 'title') this.mode = 'customize';
  }

  /** The save offered on the title card, read once each time the card opens. */
  private resumeOffer: RunSave | null | undefined = undefined;

  /** The run a closed tab was standing in, if there is one worth offering. */
  get resumable(): RunSave | null {
    if (this.mode !== 'title') return null;
    if (this.resumeOffer === undefined) this.resumeOffer = loadRun();
    return this.resumeOffer;
  }

  /**
   * The title card's other offer. The street is rebuilt from a fresh start and
   * then the run's own numbers are put back over it, so nothing half-restored
   * can survive: the wave you were standing on starts again from its ring.
   */
  resumeRun(): void {
    const s = this.resumable;
    if (!s) return;
    this.run = s.loop;
    this.start(false);
    this.score = s.score;
    this.kills = s.kills;
    this.cash = s.cash;
    this.health = s.health;
    this.heat = s.heat;
    this.paidThrough = s.paid;
    this.paidKills = s.scored;
    this.hour = s.hour;
    this.cam.x = s.x;
    this.cam.z = s.z;
    this.cam.yaw = s.yaw;
    this.look = { ...this.look, shirt: s.shirt, pants: s.pants };
    this.loadout = new Loadout();
    for (const g of s.guns) if (g) this.loadout.add(g);
    this.loadout.sel = s.sel;
    this.ammo = this.maxAmmo;
    this.wave = 0;
    this.waveTotal = 0;
    this.waveState = s.loop === 'wave' && s.wave > 0 ? 'clear' : 'idle';
    this.waveT = this.waveState === 'clear' ? 1.2 : 0;
    // spawnWave() counts up from here, so the wave on the card is the wave you get.
    if (this.waveState === 'clear') this.wave = s.wave - 1;
    this.bannerT = 2.6;
    this.bannerText = this.waveState === 'clear' ? `WAVE ${s.wave}  ·  BACK IN` : 'BACK ON THE STREET';
    this.persistRun();
  }

  /** A click on the title card: the continue plate, or anywhere else is a new run. */
  titleClick(x: number, y: number): void {
    const s = this.resumable;
    const r = TITLE_RESUME;
    if (s && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      this.resumeRun();
      return;
    }
    this.toCustomize();
  }

  /**
   * Write the run down: the numbers and where you stood, not the street around
   * them. Called on a timer and again when the tab is hidden, so closing the tab
   * costs the last few seconds rather than the run.
   */
  persistRun(): void {
    if (this.mode !== 'playing') return;
    // Inside a shop the camera is standing in the room, which is not a place the
    // street knows about: the door you came in by is where a resume belongs.
    const at = this.interior ? this.shopReturn : { x: this.cam.x, z: this.cam.z, yaw: this.cam.yaw };
    saveRun({
      v: 1,
      loop: this.run,
      // Between waves the next one is the one you were waiting on, not the one
      // just banked: replaying a cleared wave would pay for it twice.
      wave: this.waveState === 'active' ? this.wave : this.waveState === 'clear' ? this.wave + 1 : 0,
      score: this.score,
      kills: this.kills,
      cash: this.cash,
      health: this.health,
      heat: this.heat,
      paid: this.paidThrough,
      scored: this.paidKills,
      x: at.x,
      z: at.z,
      yaw: at.yaw,
      hour: this.hour,
      shirt: this.look.shirt,
      pants: this.look.pants,
      guns: [...this.loadout.slots],
      sel: this.loadout.sel,
      at: Date.now(),
    });
  }

  // -------------------------------------------------------------------------
  // Waves
  // -------------------------------------------------------------------------

  /**
   * One wave at a time. While it is live the run waits for the ring to empty;
   * when the sheet is clear it banks the wave, shows it on the HUD, and rolls
   * the next, larger ring in from the paper horizon.
   */
  private waveTick(dt: number): void {
    if (this.waveState === 'clear') {
      this.waveT -= dt;
      if (this.waveT <= 0) this.spawnWave();
      return;
    }
    if (this.waveState !== 'active' || this.enemies.length) return;
    this.waveState = 'clear';
    this.waveT = 2.8;
    this.bannerT = 2.4;
    // A breather between waves. Nothing else in the run gives health back, and
    // without it wave five is just a countdown to the med bill.
    // Rounded, because crouching takes fractional damage and the banner would
    // otherwise read out a float. The clamp after it keeps a rounded-up heal
    // from pushing health past 100.
    // A wave this run has already been paid for gets its ring refilled on a
    // resume, not its bonus: a second clear is a replay, and replaying must not
    // be worth more than playing.
    const first = this.wave > this.paidThrough;
    if (first) this.paidThrough = this.wave;
    // The wave is banked whole: the next one starts with no bodies paid for.
    this.paidKills = 0;
    const heal = first ? Math.round(Math.max(0, Math.min(20, 100 - this.health))) : 0;
    this.health = Math.min(100, this.health + heal);
    this.bannerText = !first
      ? `WAVE ${this.wave} CLEARED  ·  ALREADY PAID`
      : heal > 0
        ? `WAVE ${this.wave} CLEARED  +${heal}`
        : `WAVE ${this.wave} CLEARED`;
    if (first) {
      this.score += 60 * this.wave;
      this.cash += 40 * this.wave;
      // Banked the moment the ring is empty, so a tab closed between waves keeps
      // the wave you actually finished.
      recordWave(this.wave, this.score);
    }
    // Written straight away for the same reason as a purchase: a tab closed in
    // the two seconds after a clear leaves a save that still says paid.
    this.persistRun();
    this.sfx.sting();
  }

  /**
   * A spot on dry, open paper for the next wave, far enough out to walk in from.
   * The ring used to take ten swings at one radius and then spawn wherever the
   * last one landed — in a narrow street that is the inside of a shopfront, and
   * a wave standing in a wall is a wave you cannot clear. This widens the ring
   * before it gives up, and refuses water and walls every time.
   */
  private ringSpot(a: number): { x: number; z: number } | null {
    for (let r = 520; r <= 1100; r += 110) {
      for (let k = 0; k < 12; k++) {
        const ang = a + k * (TAU / 12) + (hash(this.wave * 5.7 + r * 0.01 + k) - 0.5) * 0.3;
        const x = this.cam.x + Math.cos(ang) * r;
        const z = this.cam.z + Math.sin(ang) * r;
        // Off the edge of the sheet check, then the same wall test the street
        // spawns use, with room for a body to stand clear of the wall.
        if (Math.abs(x) > WORLD - 80 || Math.abs(z) > WORLD - 80) continue;
        if (this.blocked(x, z, 40)) continue;
        return { x, z };
      }
    }
    return null;
  }

  /** Put the next ring of cut-outs on dry paper, close enough to close in. */
  private spawnWave(): void {
    this.wave += 1;
    this.waveState = 'active';
    // Ords restart for every attempt, while the bodies already paid for stand.
    this.waveKills = 0;
    const n = 2 + this.wave;
    let placed = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + hash(this.wave * 17.3 + i) * 0.7;
      const spot = this.ringSpot(a);
      // No open paper in reach: a smaller ring beats a body inside a wall.
      if (!spot) continue;
      // From the third wave the law turns up in the ring. The gun in its hands
      // is the gun it drops, and the ladder it is drawn from is the wanted
      // level — which only rises when you drop a cop — so the hardware you face
      // is hardware you paid for.
      const kind =
        this.wave >= 3 && i % 4 === 1
          ? 'cop'
          : this.wave >= 4 && i % 4 === 3
            ? 'bruiser'
            : this.wave >= 2 && i % 2 === 1
              ? 'runner'
              : 'walker';
      const e = makeEnemy(kind, spot.x, spot.z);
      e.speed *= 1 + 0.05 * (this.wave - 1);
      if (kind === 'cop') e.gun = this.copGun(this.heat);
      this.enemies.push(e);
      placed += 1;
    }
    // An empty ring would clear on the next tick and skip the beat between
    // waves; let the clear state run its countdown and try again.
    if (!placed) {
      this.wave -= 1;
      this.waveState = 'clear';
      this.waveT = 1.2;
      return;
    }
    this.waveTotal = placed;
    this.bannerT = 1.8;
    // Say it up front rather than at the end: a replay is a fight for the fun
    // of it, not for the score.
    this.bannerText = this.replaying() ? `WAVE ${this.wave}  ·  REPLAY` : `WAVE ${this.wave}`;
    this.sfx.sting();
  }

  /**
   * Begin a run. `fresh` says whether this is a new entry on the career sheet or
   * the same run carrying on: a respawn is the latter, because the hospital bill
   * already charges for it and counting it again made every death look like a
   * new run.
   */
  start(fresh = true): void {
    // A fresh run is a fresh street: garages restock. A respawn is the same
    // street, so a car left out there is still out there.
    if (fresh) this.garageCars.clear();
    this.mode = 'playing';
    this.loadout = new Loadout();
    this.wheelOpen = false;
    this.wheelSel = 0;
    this.wheelT = 0;
    this.cam.x = 0;
    this.cam.z = 300;
    this.cam.yaw = 0;
    this.cam.pitch = 0;
    this.hopY = 0;
    this.hopV = 0;
    this.crouch = 0;
    this.landDip = 0;
    this.landDipV = 0;
    this.shotCam = { x: this.cam.x, z: this.cam.z, yaw: 0, eye: EYE, pitch: 0 };
    this.health = 100;
    this.ammo = this.maxAmmo;
    this.reloadT = 0;
    this.sfx.drive(0, 0);
    this.cool = 0;
    this.score = 0;
    this.kills = 0;
    this.heat = 0;
    this.crimeT = 0;
    this.copTimer = 0;
    this.civTimer = 0;
    this.enemies = [];
    this.debris = [];
    this.ragdolls = [];
    this.blood = [];
    this.holes = [];
    this.weather.reset();
    this.space.reset();
    this.driving = null;
    for (const v of this.vehicles) {
      v.hp = 100;
      v.wrecked = false;
      v.speed = v.parked ? 0 : v.cruise;
      v.vx = Math.sin(v.yaw) * v.speed;
      v.vz = Math.cos(v.yaw) * v.speed;
      v.knock = 0;
      v.slip = 0;
      v.explodeT = 0;
      v.burnT = 0;
    }
    this.skids = [];
    this.wakes = [];
    this.wakeX = 0;
    this.wakeZ = 0;
    this.scorch = [];
    this.puffs = [];
    this.booms = [];
    this.phoneOpen = false;
    this.phoneScreen = 'home';
    this.phoneSel = 0;
    this.phoneNote = '';
    this.installed = ['contacts', 'messages', 'jobs', 'wallet', 'store'];
    // The hospital takes its cut out of the next run's float.
    this.cash = Math.max(0, 750 - this.medBill);
    this.medBill = 0;
    this.deathT = 0;
    this.interior = null;
    this.transactions = [];
    this.messages = [];
    this.unread = 0;
    this.tasksDone = 0;
    this.flashlightOn = false;
    this.incoming = null;
    this.mission = null;
    this.callTimer = 26;
    this.ringT = 0;
    this.ringLeft = 0;
    this.ringBeat = 0;
    this.mapOpen = false;
    this.mapCam = { x: 0, z: 0, zoom: 1 };
    this.menuSel = 0;
    this.optPage = 0;
    this.optRow = 0;
    this.settingsOpen = false;
    this.wheelAngle = 0;
    this.carLook = 0;
    this.dryOff();
    this.cashFlash = 0;
    this.cashDelta = 0;
    this.hintT = 16;
    this.recoil = 0;
    this.flash = 0;
    this.shake = 0;
    this.lastYaw = this.cam.yaw;
    this.swayX = 0;
    this.swayY = 0;
    this.shootHeld = false;
    this.acc = 0;
    this.bannerT = 2;
    this.bannerText = 'WELCOME TO SWEATPORT';

    // Wave mode is its own loop: an arena, not a sandbox. The street crowd,
    // the job calls and the cops stay in the open world.
    this.wave = 0;
    this.waveTotal = 0;
    this.paidThrough = 0;
    this.paidKills = 0;
    this.waveKills = 0;
    if (this.run === 'wave') {
      this.waveState = 'clear';
      this.waveT = 1.2;
      this.bannerText = 'WAVE RIOT';
      this.callTimer = 1e9;
    } else {
      this.waveState = 'idle';
      this.waveT = 0;
      for (let i = 0; i < 30; i++) {
        const d = DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
        this.civilian(
          d.x0 + 140 + Math.random() * (d.x1 - d.x0 - 280),
          d.z0 + 140 + Math.random() * (d.z1 - d.z0 - 280),
          i,
        );
      }
    }

    // A run that begins is a run, whatever happens to it: the career counts it
    // now rather than at the end, so a tab closed mid-wave still leaves a mark.
    // The old run save belongs to the run being replaced, so it goes now; the
    // first tick writes this one down.
    this.runSaveT = 0;
    clearRun();
    if (fresh) {
      CAREER.runs += 1;
      saveCareer();
    }

    // A framed page hands out no pointer and no gesture changes its mind. Say so
    // on the first run instead of leaving the mouse looking broken.
    if (this.pointerLockBlocked) {
      this.bannerT = 3.4;
      this.bannerText = 'DRAG TO LOOK — THIS PAGE REFUSED THE MOUSE';
    }
  }

  /** True when the row is baked into the chosen character's art. */
  rowLocked(row: number): boolean {
    return row < 4 && this.look.hairStyle === FIXED_LOOK_STYLE && row !== 1;
  }

  /** Move the highlight, skipping the rows the current character cannot use. */
  stepRow(dir: number): void {
    let r = this.row;
    for (let i = 0; i < 5; i++) {
      r = (r + dir + 5) % 5;
      if (!this.rowLocked(r)) break;
    }
    this.row = r;
  }

  /** Cycle one customisation option. */
  changeOption(dir: number): void {
    // Row four is the run itself, not a colour on the doll.
    if (this.row === 4) {
      this.run = this.run === 'open' ? 'wave' : 'open';
      return;
    }
    if (this.rowLocked(this.row)) return;
    const list = this.optionList(this.row);
    const n = list.length;
    this.sel[this.row] = ((this.sel[this.row] + dir) % n + n) % n;
    this.applyLook();
  }

  optionList(row: number): string[] {
    if (row === 0) return SKIN_TONES;
    if (row === 1) return HAIR_OPTIONS.map((h) => h.color);
    if (row === 2) return SHIRT_COLORS;
    return PANT_COLORS;
  }

  applyLook(): void {
    const skin = SKIN_TONES[this.sel[0] % SKIN_TONES.length];
    const hair = HAIR_OPTIONS[this.sel[1] % HAIR_OPTIONS.length];
    this.look = {
      skin,
      skinDark: skin,
      hair: hair.color,
      shirt: SHIRT_COLORS[this.sel[2] % SHIRT_COLORS.length],
      pants: PANT_COLORS[this.sel[3] % PANT_COLORS.length],
      hairStyle: hair.style,
    };
  }

  districtAt(x: number, z: number): string {
    for (const d of DISTRICTS) {
      if (x >= d.x0 && x < d.x1 && z >= d.z0 && z < d.z1) return d.name;
    }
    return 'SWEATPORT';
  }

  private collide(): void {
    const lim = WORLD - 40;
    this.cam.x = Math.max(-lim, Math.min(lim, this.cam.x));
    this.cam.z = Math.max(-lim, Math.min(lim, this.cam.z));

    for (const b of this.buildings) {
      const dx = this.cam.x - b.x;
      const dz = this.cam.z - b.z;
      const rad = b.w * BUILDING_R;
      const dist = Math.hypot(dx, dz);
      if (dist < rad && dist > 0.001) {
        this.cam.x = b.x + (dx / dist) * rad;
        this.cam.z = b.z + (dz / dist) * rad;
      }
    }

    for (const p of this.props) {
      if (p.r <= 0) continue;
      const dx = this.cam.x - p.x;
      const dz = this.cam.z - p.z;
      const dist = Math.hypot(dx, dz);
      const min = p.r + 20;
      if (dist < min && dist > 0.001) {
        this.cam.x = p.x + (dx / dist) * min;
        this.cam.z = p.z + (dz / dist) * min;
      }
    }
  }

  private inWater(): boolean {
    if (waterAt(this.cam.x, this.cam.z)) return true;
    for (const p of this.ponds) {
      const dx = (this.cam.x - p.x) / p.rx;
      const dz = (this.cam.z - p.z) / p.rz;
      if (dx * dx + dz * dz < 0.95) return true;
    }
    return false;
  }

  /**
   * How far the water runs from the nearest shore here, which is the whole of
   * the depth model: paper water has no floor, so distance is what stands in
   * for one. Eight rays, cheapest step first, and the caller caches the answer.
   */
  private depthAt(x: number, z: number): number {
    if (!waterAt(x, z)) return 0;
    for (let d = 40; d <= DEEP_WATER; d += 40) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        if (!waterAt(x + Math.cos(a) * d, z + Math.sin(a) * d)) return d;
      }
    }
    return DEEP_WATER;
  }

  /** Out of the water: the swim starts over, and the shore is read again. */
  private dryOff(): void {
    this.depth = 0;
    this.depthX = 1e9;
    this.depthZ = 1e9;
    this.wade = 0;
    this.swim = 0;
    this.dive = 0;
    this.breath = 1;
    this.winded = false;
  }

  private move(dt: number): void {
    const k = this.keys;
    let fwd = 0;
    let strafe = 0;
    if (k.has('w') || k.has('arrowup')) fwd += 1;
    if (k.has('s') || k.has('arrowdown')) fwd -= 1;
    if (k.has('a')) strafe -= 1;
    if (k.has('d')) strafe += 1;
    if (k.has('arrowleft') || k.has('q')) this.cam.yaw -= TURN * dt;
    if (k.has('arrowright') || k.has('e')) this.cam.yaw += TURN * dt;

    // Water. The shore distance is the depth, so it only needs reading again
    // once you have moved far enough for the answer to change.
    if (Math.hypot(this.cam.x - this.depthX, this.cam.z - this.depthZ) > 24) {
      this.depthX = this.cam.x;
      this.depthZ = this.cam.z;
      this.depth = this.depthAt(this.cam.x, this.cam.z);
    }
    const deep = this.depth > WADE_DEPTH;
    const wet = this.depth > 0 || this.inWater();
    if (wet && this.wade < 0.2) this.sfx.splash('in');
    this.wade += ((wet ? 1 : 0) - this.wade) * Math.min(1, dt * 7);
    this.swim += ((deep ? 1 : 0) - this.swim) * Math.min(1, dt * 4);

    // The space bar is the whole water vocabulary: hold it to put your head
    // under, let go to come up. A lungful is short enough that you cannot camp
    // down there, and running out has to be waited off before the next dive.
    const under = deep && k.has(' ') && !this.winded && this.breath > 0;
    if (under && this.dive < 0.3) this.sfx.splash('under');
    this.dive += ((under ? 1 : 0) - this.dive) * Math.min(1, dt * 7);
    if (under) {
      this.breath = Math.max(0, this.breath - dt / BREATH_TIME);
      if (this.breath === 0) this.winded = true;
    } else {
      this.breath = Math.min(1, this.breath + dt / 2.4);
    }
    if (!k.has(' ')) this.winded = false;
    // The stroke is a lap: one arm over the water on every half turn of it.
    const lap = Math.floor(this.stroke / Math.PI);
    this.stroke += dt * (fwd !== 0 || strafe !== 0 ? 6.4 : 2.6) * this.swim;
    if (this.swim > 0.5 && Math.floor(this.stroke / Math.PI) !== lap) {
      this.sfx.splash('stroke');
    }

    const sn = Math.sin(this.cam.yaw);
    const cs = Math.cos(this.cam.yaw);

    // Jump and crouch. A hop is just a height over the flat sheet, so the world
    // collision stays two-dimensional: you can clear a kerb, never a wall.
    const fell = this.hopY > 0;
    if (this.swim > 0.4) {
      // There is no sheet under a swimmer's feet to push off, so out here the
      // jump key is only ever the dive key.
      this.hopY = 0;
      this.hopV = 0;
    } else if (this.hopY <= 0 && k.has(' ')) {
      this.hopV = JUMP_V;
    }
    this.hopV -= GRAV * dt;
    this.hopY += this.hopV * dt;
    if (this.hopY <= 0) {
      if (fell) {
        // The feet are down, so the boom stops floating above them, and a damped
        // spring drops it below and lets it settle. A full hop lands at JUMP_V.
        this.camEye = this.chaseRest();
        this.landDipV = -DIP_KICK * Math.min(1, -this.hopV / JUMP_V);
      }
      this.hopY = 0;
      this.hopV = 0;
    }
    const down = this.hopY <= 0 && this.swim < 0.4 && (k.has('control') || k.has('c'));
    this.crouch += ((down ? 1 : 0) - this.crouch) * Math.min(1, dt * 14);

    // The water drags at you: a wade costs a third of your pace, a swim half.
    const pace = (1 - 0.35 * this.crouch) * (1 - 0.36 * this.wade - 0.14 * this.swim);
    // The shoreline is not a wall any more. You walk in off the sand until the
    // bottom drops away, and from there on the stroke carries you.
    this.cam.x += (sn * fwd * SPEED + cs * strafe * STRAFE) * dt * pace;
    this.cam.z += (cs * fwd * SPEED - sn * strafe * STRAFE) * dt * pace;
    this.collide();

    this.cam.yaw = ((this.cam.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    const moving = fwd !== 0 || strafe !== 0;
    // The stride fades out over ~0.2 s when you stop, so her boot comes down
    // instead of snapping shut under the skirt.
    this.pGait += ((moving && this.swim < 0.5 ? 1 : 0) - this.pGait) * Math.min(1, 9 * dt);
    this.bob += dt * (this.swim > 0.5 ? 2.4 : moving ? 9 : 2.2);

    // You turn where you aim; standing still leaves the doll facing where it was,
    // so swinging the camera round shows its face instead of its back.
    if (moving || this.shootHeld) this.pFace = this.cam.yaw;
    if (this.pGait > 0.02) {
      // A boot lands every half turn of the stride, and only on the sheet.
      const stride = Math.floor(this.pWalk / Math.PI);
      this.pWalk += dt * 7.5 * this.pGait;
      this.pLegs += dt * 7.5 * this.pGait;
      if (this.hopY <= 0 && this.swim < 0.5 && Math.floor(this.pWalk / Math.PI) !== stride) {
        this.sfx.step();
      }
    }
  }

  private drive(dt: number): void {
    const v = this.driving;
    if (!v) return;
    if (v.kind === 'boat') {
      this.driveBoat(dt);
      return;
    }
    const k = this.keys;
    const fwd = k.has('w') || k.has('arrowup');
    const back = k.has('s') || k.has('arrowdown');
    const left = k.has('a') || k.has('arrowleft');
    const right = k.has('d') || k.has('arrowright');
    const hand = k.has(' ');

    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);

    // Split the momentum into along-the-nose and sideways. The engine pushes
    // forward and the tyres scrub off the sideways part; on the handbrake they
    // barely scrub at all, which is what a drift is.
    let along = v.vx * fx + v.vz * fz;
    let sideways = v.vx * rx + v.vz * rz;

    // Every kind brings its own bench numbers: the garage cars pull harder,
    // corner harder and stop shorter than anything the street sells.
    const h = HANDLING[v.kind];
    if (fwd) along += h.accel * dt;
    if (back) along -= (along > 10 ? h.brake : h.reverse) * dt;
    if (!fwd && !back) along *= Math.max(0, 1 - 1.4 * dt);
    if (hand) along *= Math.max(0, 1 - 1.3 * dt);
    along = Math.max(-h.reverse * 0.56, Math.min(h.top, along));

    sideways *= Math.max(0, 1 - (hand ? h.gripHand : h.grip) * dt);

    v.vx = fx * along + rx * sideways;
    v.vz = fz * along + rz * sideways;
    v.speed = along;
    v.slip = Math.min(1, Math.abs(sideways) / (Math.abs(along) + 90));

    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    this.wheelAngle += (steer * 0.85 - this.wheelAngle) * Math.min(1, dt * 8);
    if (steer !== 0 && Math.abs(along) > 20) {
      const bite = Math.min(1, Math.abs(along) / 200);
      v.yaw += steer * h.turn * dt * Math.sign(along) * bite * (hand ? 1.15 : 1);
    }

    v.x += v.vx * dt;
    v.z += v.vz * dt;
    // Cars stop at the waterline; the sea is not a road.
    if (waterAt(v.x, v.z)) {
      v.x -= v.vx * dt;
      v.z -= v.vz * dt;
      v.vx *= -0.15;
      v.vz *= -0.15;
      v.speed *= -0.2;
    }

    // Bumpers are not forgiving round here. Hits use the direction of travel,
    // so a car sliding sideways still sweeps people off their feet.
    const sp = Math.hypot(v.vx, v.vz);
    if (sp > 80) {
      const dirX = v.vx / sp;
      const dirZ = v.vz / sp;
      for (const e of [...this.enemies]) {
        const dx = e.x - v.x;
        const dz = e.z - v.z;
        const along = dx * dirX + dz * dirZ;
        if (along < -50 || along > 76) continue;
        if (Math.abs(dx * dirZ - dz * dirX) > 36 + e.radius) continue;
        this.roadkill(e, dirX, dirZ, sp);
      }
    }

    // kerbs and buildings stop the car, and bounce it off
    for (const b of this.buildings) {
      const dx = v.x - b.x;
      const dz = v.z - b.z;
      const rad = b.w * 0.42 + 30;
      const d = Math.hypot(dx, dz);
      if (d < rad && d > 0.001) {
        const nx = dx / d;
        const nz = dz / d;
        v.x = b.x + nx * rad;
        v.z = b.z + nz * rad;
        const into = v.vx * nx + v.vz * nz;
        if (into < 0) {
          v.vx -= nx * into * 1.4;
          v.vz -= nz * into * 1.4;
        }
        v.vx *= 0.55;
        v.vz *= 0.55;
        if (Math.abs(into) > 200) this.hitVehicle(v, Math.abs(into) * 0.05);
        if (this.driving !== v) return;
      }
    }

    this.collideCars(v);
    this.skidMarks(v, dt, hand);

    const lim = WORLD - 60;
    v.x = Math.max(-lim, Math.min(lim, v.x));
    v.z = Math.max(-lim, Math.min(lim, v.z));

    this.seatCamera(v, dt);
  }

  /**
   * The chase lens, behind whichever vehicle you are in. It follows the head
   * turn rather than the hull, so looking around does not steer the boat.
   */
  private seatCamera(v: Vehicle, dt: number): void {
    const viewYaw = v.yaw + this.carLook;
    this.cam.x = v.x - Math.sin(viewYaw) * 300;
    this.cam.z = v.z - Math.cos(viewYaw) * 300;
    this.cam.yaw = viewYaw;
    this.lastYaw = viewYaw;
    this.bob += dt * 2;
  }

  /**
   * A boat on the water. No tyres to grip, so it wallows: slow to build speed,
   * slow to lose it, and it drifts wide because the hull only bites the water
   * once it is moving. The shoreline is the wall where the kerb would be.
   */
  private driveBoat(dt: number): void {
    const v = this.driving;
    if (!v) return;
    const k = this.keys;
    const fwd = k.has('w') || k.has('arrowup');
    const back = k.has('s') || k.has('arrowdown');
    const left = k.has('a') || k.has('arrowleft');
    const right = k.has('d') || k.has('arrowright');
    const hand = k.has(' ');

    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    let along = v.vx * fx + v.vz * fz;
    let sideways = v.vx * rx + v.vz * rz;

    if (fwd) along += 340 * dt;
    if (back) along -= (along > 10 ? 430 : 250) * dt;
    if (!fwd && !back) along *= Math.max(0, 1 - 0.9 * dt);
    if (hand) along *= Math.max(0, 1 - 1.6 * dt);
    along = Math.max(-180, Math.min(620, along));

    // The hull is in the water, not on it, so the sideways push bleeds off at a
    // fraction of the rate a car scrubs its tyres.
    sideways *= Math.max(0, 1 - 1.5 * dt);

    v.vx = fx * along + rx * sideways;
    v.vz = fz * along + rz * sideways;
    v.speed = along;

    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    this.wheelAngle += (steer * 0.85 - this.wheelAngle) * Math.min(1, dt * 5);
    if (steer !== 0 && Math.abs(along) > 30) {
      const bite = Math.min(1, Math.abs(along) / 260);
      v.yaw += steer * 1.5 * dt * Math.sign(along) * bite;
    }

    v.x += v.vx * dt;
    v.z += v.vz * dt;
    // Beaching it is the same bounce a car takes off a wall.
    if (!waterAt(v.x, v.z)) {
      v.x -= v.vx * dt;
      v.z -= v.vz * dt;
      v.vx *= -0.2;
      v.vz *= -0.2;
      v.speed *= -0.2;
    }

    this.boatFoam(v);
    this.collideCars(v);

    const lim = WORLD - 60;
    v.x = Math.max(-lim, Math.min(lim, v.x));
    v.z = Math.max(-lim, Math.min(lim, v.z));

    this.seatCamera(v, dt);
  }

  /**
   * The foam she leaves: two arms of wake written onto the water at the stern,
   * plus spray in the air once she is really going. The arms are logged where
   * the hull actually was, so turning leaves a curve rather than a smear, and
   * each one drifts outward as it ages, which is the V spreading behind her.
   */
  private boatFoam(v: Vehicle): void {
    const step = Math.hypot(v.x - this.wakeX, v.z - this.wakeZ);
    // A patch every dozen units of water, so the trail stays a trail whether
    // she is crawling or flat out, instead of dotting at a fixed frame rate.
    if (Math.abs(v.speed) < 50 || step < 12) return;
    this.wakeX = v.x;
    this.wakeZ = v.z;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    // Behind her in the direction she is travelling, so reversing still churns
    // at the end that is actually moving water.
    const back = 56 * Math.sign(v.speed);
    for (const side of [-1, 1]) {
      this.wakes.push({
        x: v.x - fx * back + rx * 11 * side,
        z: v.z - fz * back + rz * 11 * side,
        ang: v.yaw,
        side,
        seed: v.seed + this.tick * 5 + side,
        age: 0,
      });
    }
    if (this.wakes.length > 260) this.wakes.splice(0, this.wakes.length - 260);

    if (Math.abs(v.speed) < 120 || this.puffs.length > 130) return;
    this.puffs.push({
      x: v.x - fx * 62,
      z: v.z - fz * 62,
      y: 6,
      r: 9 + Math.random() * 7,
      life: 0.7,
      rise: 26,
      vx: -fx * 40 + (Math.random() - 0.5) * 70,
      vz: -fz * 40 + (Math.random() - 0.5) * 70,
      seed: v.seed + this.tick,
      dark: false,
    });
  }

  /**
   * Boats at anchor. One sits mid-way through each inland water body, and the
   * rest are wherever the sea comes closest: walking out from the spawn until
   * the paper gives way to water is the one reliable way to find it.
   */
  private moorBoats(): void {
    const spots: [number, number][] = [];
    // One in the middle of each inland water body: the lake, the bayou, the creek.
    for (const w of WATERS) {
      let x = 0;
      let z = 0;
      for (const p of w.poly) {
        x += p[0];
        z += p[1];
      }
      spots.push([x / w.poly.length, z / w.poly.length]);
    }
    // Then wherever the open sea comes closest, walking out from the spawn in
    // every direction until the paper gives way to water.
    for (const a of [0.35, 1.5, 2.7, 4.1, 5.3]) {
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      for (let d = 300; d < 5200; d += 80) {
        const x = dx * d;
        const z = 300 + dz * d;
        if (!waterAt(x, z)) continue;
        // Out past the surf rather than in it, broadside to the beach.
        spots.push([x + dx * 150, z + dz * 150]);
        break;
      }
    }
    let seed = 61;
    for (const [x, z] of spots) {
      if (!waterAt(x, z)) continue;
      // A boat per stretch of water, not a rack of them in the same bay.
      if (this.vehicles.some(v => v.kind === 'boat' && Math.hypot(v.x - x, v.z - z) < 700)) continue;
      this.vehicles.push(makeBoat(x, z, hash(seed) * TAU, seed));
      seed += 7;
    }
  }

  /** Rubber on the road and smoke off the tyres while the back end is loose. */
  private skidMarks(v: Vehicle, dt: number, hand: boolean): void {
    const loose = Math.abs(v.slip) > 0.26 && Math.abs(v.speed) > 70;
    if (!loose && !(hand && Math.abs(v.speed) > 120)) return;
    this.skidT -= dt;
    if (this.skidT > 0) return;
    this.skidT = Math.abs(v.slip) > 0.5 ? 0.03 : 0.06;
    const ang = Math.atan2(v.vx, v.vz);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    for (const s of [-1, 1]) {
      this.skids.push({
        x: v.x - Math.sin(v.yaw) * 42 + rx * 20 * s,
        z: v.z - Math.cos(v.yaw) * 42 + rz * 20 * s,
        ang,
        seed: v.seed + this.tick,
      });
    }
    if (this.skids.length > 260) this.skids.splice(0, this.skids.length - 260);
    if (Math.abs(v.slip) > 0.35 && this.puffs.length < 130) {
      this.puffs.push({
        x: v.x - Math.sin(v.yaw) * 44,
        z: v.z - Math.cos(v.yaw) * 44,
        y: 10,
        r: 13 + Math.random() * 8,
        life: 0.9,
        rise: 34,
        vx: (Math.random() - 0.5) * 40,
        vz: (Math.random() - 0.5) * 40,
        seed: v.seed + this.tick * 3,
        dark: false,
      });
    }
  }

  /** Shunting the traffic around, so drifting into a car actually does something. */
  private collideCars(v: Vehicle): void {
    for (const o of this.vehicles) {
      if (o === v) continue;
      const dx = o.x - v.x;
      const dz = o.z - v.z;
      const d = Math.hypot(dx, dz);
      const min = 54;
      if (d >= min || d < 0.001) continue;
      const nx = dx / d;
      const nz = dz / d;
      const push = (min - d) * 0.5;
      o.x += nx * push;
      o.z += nz * push;
      v.x -= nx * push;
      v.z -= nz * push;
      const rel = (o.vx - v.vx) * nx + (o.vz - v.vz) * nz;
      if (Math.abs(rel) < 70) continue;
      v.vx += nx * rel * 0.35;
      v.vz += nz * rel * 0.35;
      o.vx -= nx * rel * 0.5;
      o.vz -= nz * rel * 0.5;
      o.knock = Math.max(o.knock, 1.1);
      this.hitVehicle(v, Math.abs(rel) * 0.03);
      this.hitVehicle(o, Math.abs(rel) * 0.045);
      if (this.driving !== v) return;
    }
  }

  turnBy(amount: number): void {
    this.cam.yaw += amount;
  }

  /**
   * Mouse look, both axes at once. `dy` is positive when the mouse travels down
   * the desk, which drops the horizon and puts your feet in the frame.
   */
  lookBy(dx: number, dy: number): void {
    // From the seat the mouse turns your head, not the car, so the look is held
    // as an offset from the nose and you can sit on either side window.
    if (this.driving) {
      this.carLook = Math.max(-CAR_LOOK_MAX, Math.min(CAR_LOOK_MAX, this.carLook + dx));
    } else {
      this.cam.yaw += dx;
    }
    this.cam.pitch = clampPitch((this.cam.pitch ?? 0) - dy);
  }

  // -------------------------------------------------------------------------
  // Phone
  // -------------------------------------------------------------------------

  togglePhone(): void {
    if (this.mode !== 'playing' || this.talkNpc) return;
    this.closeWheel(false);
    this.phoneOpen = !this.phoneOpen;
    this.phoneScreen = this.incoming ? 'call' : 'home';
    this.phoneSel = 0;
    this.phoneNote = '';
    this.shootHeld = false;
    this.keys.clear();
    if (this.phoneOpen && typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  closePhone(): void {
    this.phoneOpen = false;
    this.keys.clear();
  }

  // -------------------------------------------------------------------------
  // Map
  // -------------------------------------------------------------------------

  // Same rules as the phone: only from play, never over a conversation, and the
  // world holds still while the screen is up.
  toggleMap(): void {
    if (this.mode !== 'playing' || this.talkNpc) return;
    this.mapOpen = !this.mapOpen;
    if (this.mapOpen) {
      // Open on the player rather than the middle of the state, and close enough
      // in that the clamp lets the camera sit on them even out by the borders.
      this.mapCam = { x: this.cam.x, z: this.cam.z, zoom: mapOpenZoom(this.cam.x, this.cam.z) };
      mapClamp(this.mapCam);
    }
    this.shootHeld = false;
    this.keys.clear();
    if (this.mapOpen && typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  closeMap(): void {
    this.mapOpen = false;
    this.keys.clear();
  }

  /** Wheel zoom, anchored to whatever is under the cursor. */
  mapZoomAt(sx: number, sy: number, factor: number): void {
    if (!this.mapOpen) return;
    const before = mapUnproject(this.mapCam, sx, sy);
    this.mapCam.zoom = Math.max(MAP_ZOOM_MIN, Math.min(MAP_ZOOM_MAX, this.mapCam.zoom * factor));
    const after = mapUnproject(this.mapCam, sx, sy);
    this.mapCam.x += before.x - after.x;
    this.mapCam.z += before.z - after.z;
    mapClamp(this.mapCam);
  }

  mapDragStart(sx: number, sy: number): void {
    this.mapDragX = sx;
    this.mapDragY = sy;
  }

  mapDragMove(sx: number, sy: number): void {
    if (!this.mapOpen) return;
    const k = (WORLD * 2) / this.mapCam.zoom / MAP_VIEW.size;
    this.mapCam.x -= (sx - this.mapDragX) * k;
    this.mapCam.z -= (sy - this.mapDragY) * k;
    this.mapDragX = sx;
    this.mapDragY = sy;
    mapClamp(this.mapCam);
  }

  /** WASD and the arrows walk the map while it is up. */
  private mapMove(dt: number): void {
    const k = this.keys;
    const dx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const dz = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    if (!dx && !dz) return;
    const speed = (WORLD * 2) / this.mapCam.zoom / 1.1;
    const len = Math.hypot(dx, dz) || 1;
    this.mapCam.x += (dx / len) * speed * dt;
    this.mapCam.z += (dz / len) * speed * dt;
    mapClamp(this.mapCam);
  }

  private closestCar(range: number): Vehicle | null {
    let best: Vehicle | null = null;
    let bd = range;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.cam.x, v.z - this.cam.z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  private taskView(t: Task): PhoneTask {
    return {
      title: t.title,
      body: t.body,
      place: t.place,
      reward: t.reward,
      left: t.left,
      limit: t.limit,
      dist: Math.hypot((t.target ? t.target.x : t.x) - this.cam.x, (t.target ? t.target.z : t.z) - this.cam.z),
      caller: t.caller,
      role: t.role,
    };
  }

  private mapView(): MapView {
    const m = this.mission;
    const goal = m ? (m.target ? { x: m.target.x, z: m.target.z } : { x: m.x, z: m.z }) : null;
    return {
      x: this.cam.x,
      z: this.cam.z,
      yaw: this.cam.yaw,
      hour: this.hour,
      cash: this.cash,
      heat: this.heat,
      district: this.districtName,
      cam: this.mapCam,
      mission:
        m && goal
          ? {
              title: m.title,
              x: goal.x,
              z: goal.z,
              dist: Math.hypot(goal.x - this.cam.x, goal.z - this.cam.z),
              left: m.left,
              reward: m.reward,
            }
          : null,
      cops: this.enemies.filter((e) => e.kind === 'cop').map((e) => ({ x: e.x, z: e.z })),
      ponds: this.ponds.map((p) => ({ x: p.x, z: p.z, rx: p.rx, rz: p.rz })),
    };
  }

  private phoneView(): PhoneView {
    const m = this.mission;
    const car = this.closestCar(320);
    return {
      screen: this.phoneScreen,
      hour: this.hour,
      cash: this.cash,
      installed: this.installed,
      incoming: this.incoming ? this.taskView(this.incoming) : null,
      mission: m ? this.taskView(m) : null,
      transactions: this.transactions,
      messages: this.messages,
      contacts: this.npcs.map((n) => ({ name: n.def.name, role: n.def.role, line: n.def.lines[0] })),
      sel: this.phoneSel,
      flashlight: this.flashlightOn,
      heat: this.heat,
      canRepair: !!car,
      carHp: car ? car.hp : 0,
      district: this.districtAt(this.cam.x, this.cam.z),
      skin: this.look.skin,
      shirt: this.look.shirt,
      x: this.cam.x,
      z: this.cam.z,
      yaw: this.cam.yaw,
      objective: m
        ? { x: m.target ? m.target.x : m.x, z: m.target ? m.target.z : m.z }
        : null,
      unread: this.unread,
      tasks: this.tasksDone,
      note: this.phoneNote,
    };
  }

  /** A caller rings you up with work. */
  private startCall(from?: number): void {
    if (this.mission || this.incoming) return;
    const npc = this.npcs[from ?? Math.floor(Math.random() * this.npcs.length)];
    if (!npc) return;
    const d = DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
    const spot = this.freeSpot(d, 90);
    const dist = Math.hypot(spot.x - this.cam.x, spot.z - this.cam.z);
    const kinds: Task['kind'][] = ['deliver', 'pickup', 'hit'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const reward = Math.round((350 + dist * 0.12) / 25) * 25;
    const limit = kind === 'hit' ? 170 : kind === 'pickup' ? 105 : 120;
    const title = kind === 'deliver' ? 'DELIVERY RUN' : kind === 'pickup' ? 'LOST BAG' : 'CONTRACT';
    const body =
      kind === 'deliver'
        ? `Take the package to ${d.name}. Clock is running. Do not open it.`
        : kind === 'pickup'
          ? `A bag got left behind in ${d.name}. Fetch it before someone else does.`
          : `Somebody in ${d.name} is not paying what they owe. Sort it out.`;
    this.incoming = {
      kind,
      title,
      body,
      place: d.name,
      x: spot.x,
      z: spot.z,
      reward,
      limit,
      left: limit,
      dist,
      caller: npc.def.name,
      role: npc.def.role,
    };
    // A call never takes the wheel: the handset rings where it stands and the
    // world keeps moving. The player picks up with ENTER, or opens the phone
    // for the call screen and its accept/decline buttons.
    if (this.phoneOpen) {
      this.phoneScreen = 'call';
      this.phoneSel = 0;
      this.phoneNote = '';
    }
    this.ringT = 0;
    this.ringLeft = RING_TIME;
    this.ringBeat = 0;
  }

  answerCall(): void {
    const t = this.incoming;
    if (!t) return;
    this.incoming = null;
    this.ringLeft = 0;
    this.mission = t;
    t.left = t.limit;
    if (t.kind === 'hit') {
      const e = makeEnemy('bruiser', t.x, t.z);
      this.enemies.push(e);
      t.target = e;
    }
    this.phoneScreen = 'jobs';
    this.bannerT = 2;
    this.bannerText = 'JOB ACCEPTED';
    this.messages.unshift({ from: t.caller, title: t.title, body: t.body });
    this.messages = this.messages.slice(0, 6);
    this.unread += 1;
  }

  declineCall(): void {
    this.incoming = null;
    this.ringLeft = 0;
    this.phoneScreen = 'home';
    this.callTimer = 35 + Math.random() * 25;
  }

  /** Nobody picked up: the caller leaves a message and tries again later. */
  private missCall(): void {
    const c = this.incoming;
    this.incoming = null;
    this.ringLeft = 0;
    this.callTimer = 40 + Math.random() * 30;
    if (!c) return;
    this.messages.unshift({
      from: c.caller,
      title: 'MISSED CALL',
      body: `${c.caller} had a ${c.title.toLowerCase()} going. Call back from JOBS.`,
    });
    this.messages = this.messages.slice(0, 6);
    this.unread += 1;
    this.bannerT = 2;
    this.bannerText = 'MISSED CALL';
    if (this.phoneScreen === 'call') this.phoneScreen = 'home';
  }

  /** Pay up, or the clock runs out and the caller forgets you. */
  private finishMission(ok: boolean): void {
    const m = this.mission;
    if (!m) return;
    if (ok) {
      this.cash += m.reward;
      this.tasksDone += 1;
      this.transactions.unshift({ label: m.title, amount: m.reward });
      this.messages.unshift({
        from: m.caller,
        title: `${m.title} — PAID`,
        body: `Paid ${formatMoney(m.reward)}. ${m.place}.`,
      });
      this.bannerT = 2.2;
      this.bannerText = `JOB DONE  +${formatMoney(m.reward)}`;
      this.cashDelta = m.reward;
      this.cashFlash = 2.4;
      this.sfx.sting();
      this.unread += 1;
    } else {
      this.transactions.unshift({ label: `${m.title} (FAILED)`, amount: 0 });
      this.bannerT = 2.2;
      this.bannerText = 'JOB FAILED';
    }
    this.transactions = this.transactions.slice(0, 8);
    this.messages = this.messages.slice(0, 6);
    this.mission = null;
    this.callTimer = 45 + Math.random() * 30;
  }

  private updatePhone(dt: number): void {
    if (this.mode !== 'playing' || this.run === 'wave') return;
    this.ringT += dt;
    // Reading the phone or the map does not burn the job clock.
    const live = this.phoneOpen || this.mapOpen ? 0 : dt;
    const m = this.mission;
    if (m) {
      m.left -= live;
      m.dist = Math.hypot(
        (m.target ? m.target.x : m.x) - this.cam.x,
        (m.target ? m.target.z : m.z) - this.cam.z,
      );
      if (m.kind === 'hit') {
        if (!m.target || this.enemies.indexOf(m.target) < 0) {
          this.finishMission(true);
          return;
        }
      } else if (Math.hypot(m.x - this.cam.x, m.z - this.cam.z) < 85) {
        this.finishMission(true);
        return;
      }
      if (m.left <= 0) this.finishMission(false);
      return;
    }
    if (this.incoming) {
      // Ringing runs on the world clock, so opening the phone holds the call
      // while the player decides instead of snatching it away from them.
      this.ringLeft -= live;
      this.ringBeat -= live;
      if (!this.phoneOpen && this.ringBeat <= 0) {
        ringSound();
        this.ringBeat = RING_EVERY;
      }
      if (this.ringLeft <= 0) this.missCall();
      return;
    }
    this.callTimer -= live;
    if (this.callTimer <= 0 && !this.wheelOpen && !this.talkNpc) this.startCall();
  }

  private openApp(id: string): void {
    this.phoneScreen = id;
    this.phoneSel = 0;
    this.phoneNote = '';
    if (id === 'messages') this.unread = 0;
  }

  private installApp(id: string): void {
    const app = appDef(id);
    if (!app) return;
    if (this.installed.includes(id)) {
      this.openApp(id);
      return;
    }
    if (this.cash < app.price) {
      this.phoneNote = 'NOT ENOUGH CASH';
      return;
    }
    this.cash -= app.price;
    this.installed.push(id);
    this.transactions.unshift({ label: `${app.name} (APP)`, amount: -app.price });
    this.transactions = this.transactions.slice(0, 8);
    this.phoneNote = `${app.name} INSTALLED`;
    this.phoneScreen = id;
  }

  private phonePrimary(): void {
    const s = this.phoneScreen;
    if (s === 'jobs') {
      if (this.mission) {
        this.closePhone();
        return;
      }
      if (this.incoming) {
        this.phoneScreen = 'call';
        return;
      }
      this.startCall();
      return;
    }
    if (s === 'contact') {
      const idx = this.phoneSel;
      this.closePhone();
      this.startCall(idx);
      return;
    }
    if (s === 'flashlight') {
      this.flashlightOn = !this.flashlightOn;
      return;
    }
    if (s === 'mechanic') {
      const car = this.closestCar(320);
      if (!car) {
        this.phoneNote = 'NO CAR NEARBY';
        return;
      }
      if (this.cash < 150) {
        this.phoneNote = 'NOT ENOUGH CASH';
        return;
      }
      this.cash -= 150;
      car.hp = 100;
      car.wrecked = false;
      car.explodeT = 0;
      car.burnT = 0;
      car.knock = 0;
      this.transactions.unshift({ label: 'REPAIR', amount: -150 });
      this.transactions = this.transactions.slice(0, 8);
      this.phoneNote = 'CAR REPAIRED';
      return;
    }
    if (s === 'bail') {
      if (this.heat <= 0) {
        this.phoneNote = 'NOBODY WANTS YOU';
        return;
      }
      if (this.cash < 500) {
        this.phoneNote = 'NOT ENOUGH CASH';
        return;
      }
      this.cash -= 500;
      this.heat = 0;
      this.transactions.unshift({ label: 'BAIL', amount: -500 });
      this.transactions = this.transactions.slice(0, 8);
      this.phoneNote = 'WANTED CLEARED';
      return;
    }
  }

  phoneClick(mx: number, my: number): void {
    const hit = phonePick(mx, my, this.phoneScreen, this.installed);
    if (!hit) return;
    if (hit.kind === 'answer') return this.answerCall();
    if (hit.kind === 'decline') return this.declineCall();
    if (hit.kind === 'home' || hit.kind === 'back') {
      this.phoneScreen = 'home';
      this.phoneSel = 0;
      this.phoneNote = '';
      return;
    }
    if (hit.kind === 'app') return this.openApp(hit.id);
    if (hit.kind === 'store') return this.installApp(hit.id);
    if (hit.kind === 'contact') {
      this.phoneSel = hit.index;
      this.phoneScreen = 'contact';
      this.phoneNote = '';
      return;
    }
    if (hit.kind === 'message') {
      this.phoneSel = hit.index;
      this.phoneScreen = 'message';
      this.phoneNote = '';
      return;
    }
    if (hit.kind === 'primary') this.phonePrimary();
  }

  /** V: first-person gun view, or a shoulder camera behind the doll. */
  toggleView(): void {
    if (this.talkNpc || this.mode !== 'playing') return;
    // A boat has no dashboard to sit behind: the chase camera is the view.
    if (this.driving && this.driving.kind === 'boat') {
      this.bannerT = 1.3;
      this.bannerText = 'CHASE CAM';
      return;
    }
    this.third = !this.third;
    this.camDist = THIRD_DIST;
    this.camEye = THIRD_EYE;
    this.bannerT = 1.3;
    this.bannerText = this.driving
      ? this.third
        ? 'CHASE CAM'
        : 'COCKPIT'
      : this.third
        ? 'THIRD PERSON'
        : 'FIRST PERSON';
  }

  /** ESC: stop the world and show the menu. */
  openPause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    // The run holds still, so the car does too: no engine under the menu.
    this.sfx.drive(0, 0);
    this.menuSel = 0;
    this.settingsOpen = false;
    this.shootHeld = false;
    this.keys.clear();
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  private activateMenu(): void {
    if (this.menuSel === 0) this.mode = 'playing';
    else if (this.menuSel === 1) this.settingsOpen = true;
    else if (this.menuSel === 2) this.start();
    else if (this.menuSel === 3) {
      // The reel covers the world, so the run simply waits behind it.
      this.mode = 'playing';
      this.onReplayIntro?.();
    }
  }

  uiClick(x: number, y: number): void {
    if (this.settingsOpen) {
      const hit = optionPick(x, y, this.optPage);
      if (!hit) return;
      if (hit.kind === 'tab') {
        this.optPage = hit.page;
        this.optRow = 0;
      } else if (hit.kind === 'row') {
        optionRows(this.optPage)[hit.i]?.step(hit.dir);
      } else if (hit.kind === 'reset') {
        resetSettings();
      } else if (hit.kind === 'back') {
        this.settingsOpen = false;
      }
      return;
    }
    const pick = pausePick(x, y);
    if (pick === null) return;
    this.menuSel = pick;
    this.activateMenu();
  }

  uiKey(key: string): void {
    if (this.settingsOpen) {
      const rows = optionRows(this.optPage);
      if (key === 'escape') {
        this.settingsOpen = false;
        return;
      }
      if (key === 'tab') {
        this.optPage = (this.optPage + 1) % PAGE_NAMES.length;
        this.optRow = 0;
        return;
      }
      if (rows.length === 0) return;
      if (key === 'arrowup') this.optRow = (this.optRow + rows.length - 1) % rows.length;
      else if (key === 'arrowdown') this.optRow = (this.optRow + 1) % rows.length;
      else if (key === 'arrowleft') rows[this.optRow].step(-1);
      else if (key === 'arrowright' || key === 'enter' || key === ' ') rows[this.optRow].step(1);
      return;
    }
    if (key === 'escape') {
      this.mode = 'playing';
      return;
    }
    if (key === 'arrowup') this.menuSel = (this.menuSel + PAUSE_COUNT - 1) % PAUSE_COUNT;
    else if (key === 'arrowdown') this.menuSel = (this.menuSel + 1) % PAUSE_COUNT;
    else if (key === 'enter' || key === ' ') this.activateMenu();
  }

  /** Who is calling and how to pick up, tucked under the radar while it rings. */
  private drawRingChip(ctx: CanvasRenderingContext2D): void {
    const c = this.incoming;
    if (!c) return;
    const x = 24;
    const y = 280;
    const w = 214;
    const h = 56;
    plate(ctx, x, y, w, h, 931, 0.92);
    const beat = 0.45 + Math.abs(Math.sin(this.ringT * 6)) * 0.55;
    paperRect(ctx, x, y, 4, h, PAL.red, 932, beat, { shadow: 0, stroke: null });
    // The handset itself shakes with each ring.
    const jit = Math.sin(this.ringT * 44) * 1.5;
    paperRect(ctx, x + 16 + jit, y + 14, 16, 24, '#2e2a26', 933, 0.55, { shadow: 0.18, edge: 1 });
    paperRect(ctx, x + 21 + jit, y + 18, 6, 10, PAL.cream, 934, 0.25, { shadow: 0, stroke: null });
    paperText(ctx, 'INCOMING CALL', x + 42, y + 20, 9, PAL.kraftDark, {
      shadow: 0,
      stroke: null,
    });
    paperText(ctx, c.caller, x + 42, y + 38, 15, PAL.black, { shadow: 0, stroke: null });
    paperText(ctx, 'ENTER  ANSWER', x + 42, y + 51, 10, '#2f5a28', {
      shadow: 0,
      stroke: null,
    });
  }

  private cockpitState(v: Vehicle): CockpitState {
    const ground = Math.hypot(v.vx, v.vz);
    return {
      steer: this.wheelAngle,
      mph: Math.round(ground / 9),
      hp: Math.max(0, v.hp / 100),
      time: this.clock,
      bob: Math.sin(this.clock * 11) * Math.min(3.2, ground / 130),
      look: this.carLook,
    };
  }

  fire(): void {
    // Both hands are swimming: the gun is stowed out here.
    if (this.mode !== 'playing' || this.wheelOpen || this.driving || this.swim > 0.5) return;
    if (this.reloadT > 0 || this.cool > 0) return;
    if (this.ammo <= 0) {
      this.reload();
      return;
    }
    const wpn = this.loadout.current;
    this.ammo -= 1;
    this.cool = 1 / (wpn.rate ?? 7);
    this.recoil = 1;
    this.flash = 1;
    this.pFace = this.cam.yaw;
    this.sfx.shot(wpn.id);

    // A crouch braces the gun, so the shot you take lands; feet off the sheet
    // throw it wide, so a hop costs you the shot you might have taken.
    const air = Math.min(1, this.hopY / HOP_PEAK);
    const brace = (1 - 0.6 * this.crouch) * (1 + 1.6 * air);
    // The crosshair and the camera are the same read this frame, so the round
    // follows the crosshair even through a fast turn.
    const yaw = this.shotCam.yaw + (Math.random() - 0.5) * (wpn.spread ?? 0.018) * brace;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let best: Enemy | null = null;
    let bestT = Infinity;
    for (const e of this.enemies) {
      const rx = e.x - this.cam.x;
      const rz = e.z - this.cam.z;
      const t = rx * fx + rz * fz;
      if (t < 12 || t > 1500) continue;
      const perp = Math.abs(rx * fz - rz * fx);
      if (perp > e.radius + 5) continue;
      if (t < bestT) {
        bestT = t;
        best = e;
      }
    }
    // A car in the way eats the bullet before anyone behind it does.
    let hv: Vehicle | null = null;
    let hvT = Infinity;
    for (const v of this.vehicles) {
      const rx = v.x - this.cam.x;
      const rz = v.z - this.cam.z;
      const t = rx * fx + rz * fz;
      if (t < 20 || t > 1400) continue;
      if (Math.abs(rx * fz - rz * fx) > 48) continue;
      if (t < hvT) {
        hvT = t;
        hv = v;
      }
    }

    if (hv && hvT < bestT) {
      this.hitVehicle(hv, (wpn.dmg ?? 34) * 0.5);
      this.sfx.hit();
    } else if (best) {
      best.hp -= wpn.dmg ?? 34;
      best.flash = 1;
      best.headVel -= 9;
      this.bleed(best, fx, fz);
      this.sfx.hit();
      if (best.hp <= 0) this.kill(best);
    } else {
      // Nothing in the way: the round buries itself in whatever wall it finds.
      this.punch(fx, fz);
    }
    if (this.ammo === 0) this.reload();
  }

  reload(): void {
    if (this.mode !== 'playing') return;
    if (this.reloadT > 0 || this.ammo === this.maxAmmo) return;
    this.reloadT = RELOAD_TIME;
    this.sfx.reload();
  }

  private raiseHeat(n: number): void {
    const before = this.heat;
    this.heat = Math.min(5, this.heat + n);
    this.crimeT = 0;
    if (this.heat > before) {
      this.bannerT = 1.7;
      this.bannerText = this.heat >= 5 ? 'EVERYBODY WANTS YOU' : `WANTED ${this.heat}`;
    }
  }

  private kill(e: Enemy): void {
    this.sfx.kill();
    this.debris.push(...makeDebris(e));
    // The street only goes red for a body that stopped: two pools, not five.
    this.splatter(e.x, e.z, Math.floor(e.x * 1.7 + e.z * 2.3) + this.tick);
    this.splatter(e.x + 19, e.z - 13, Math.floor(e.x + e.z * 2));
    this.killBody(e);
  }

  /** Run somebody down: blood on the road, and usually the whole body flies. */
  private roadkill(e: Enemy, dx: number, dz: number, speed: number): void {
    this.sfx.kill();
    this.splatter(e.x, e.z, Math.floor(e.x * 0.7 + e.z));
    if (Math.random() < Math.min(0.75, 0.25 + speed / 900)) {
      this.ragdolls.push(makeRagdoll(e, dx, dz, Math.min(520, speed * 0.55)));
      this.debris.push(...makeDebris(e).slice(0, 2));
    } else {
      this.debris.push(...makeDebris(e));
    }
    this.killBody(e);
  }

  hitVehicle(v: Vehicle, amount: number): void {
    if (v.wrecked) return;
    v.hp = Math.max(0, v.hp - amount);
    if (v.hp <= 0) this.wreck(v);
  }

  /** Zero hit points: the car catches, and the tank goes a moment later. */
  private wreck(v: Vehicle): void {
    if (v.explodeT > 0) return;
    v.wrecked = true;
    v.hp = 0;
    v.explodeT = 1.2 + Math.random() * 0.6;
    v.burnT = 0;
    v.speed *= 0.4;
    v.vx *= 0.4;
    v.vz *= 0.4;
    if (this.driving === v) {
      this.bannerT = 1.6;
      this.bannerText = 'SHE IS GOING UP';
      this.shake = Math.max(this.shake, 0.35);
    }
  }

  /** The tank lets go: fireball, blast wave, and everything near it goes too. */
  private explode(v: Vehicle): void {
    v.explodeT = 0;
    v.burnT = 0;
    v.wrecked = true;
    v.hp = 0;
    v.parked = true;
    v.speed = 0;
    v.vx = 0;
    v.vz = 0;
    v.knock = 0;

    this.sfx.boom();
    this.booms.push({ x: v.x, z: v.z, t: 0, seed: v.seed });
    this.scorch.push({ x: v.x, z: v.z, r: 96 + (Math.abs(v.seed) % 5) * 9, seed: v.seed });
    if (this.scorch.length > 40) this.scorch.shift();

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + hash(v.seed + i * 1.7) * 0.7;
      const sp = 70 + hash(v.seed * 3 + i) * 130;
      this.puffs.push({
        x: v.x,
        z: v.z,
        y: 30 + hash(i + v.seed) * 70,
        r: 18 + hash(i * 5.1 + v.seed) * 18,
        life: 1.4,
        rise: 66 + hash(i * 7.3 + v.seed) * 58,
        vx: Math.cos(a) * sp,
        vz: Math.sin(a) * sp,
        seed: v.seed + i * 13,
        dark: true,
      });
    }
    if (this.puffs.length > 160) this.puffs.splice(0, this.puffs.length - 160);

    if (this.driving === v) this.exitVehicle();

    const R = 300;
    for (const o of this.vehicles) {
      if (o === v) continue;
      const dx = o.x - v.x;
      const dz = o.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > R) continue;
      const f = 1 - d / R;
      o.vx += (dx / (d || 1)) * 760 * f;
      o.vz += (dz / (d || 1)) * 760 * f;
      o.knock = Math.max(o.knock, 1.5);
      if (!o.wrecked) this.hitVehicle(o, 78 * f);
    }

    for (const e of [...this.enemies]) {
      const dx = e.x - v.x;
      const dz = e.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > R + 40) continue;
      const f = 1 - d / (R + 40);
      this.splatter(e.x, e.z, Math.floor(v.seed + e.x));
      if (Math.random() < 0.2 + f * 0.75) {
        this.ragdolls.push(makeRagdoll(e, dx / (d || 1), dz / (d || 1), 160 + f * 430));
        this.debris.push(...makeDebris(e).slice(0, 2));
      } else {
        this.debris.push(...makeDebris(e));
      }
      this.killBody(e);
    }

    if (v.driver) {
      v.driver = false;
      this.civilian(v.x + 34, v.z + 22, Math.floor(v.seed));
    }

    const pd = Math.hypot(this.cam.x - v.x, this.cam.z - v.z);
    if (pd < 340) {
      this.damage(52 * (1 - pd / 340) + 4);
      this.shake = 1;
      this.bannerT = 1.4;
      this.bannerText = 'BOOM';
    } else {
      this.shake = Math.max(this.shake, 0.4);
    }
  }

  private splatter(x: number, z: number, seed: number): void {
    this.blood.push({ x, z, r: 11 + (Math.abs(seed) % 8) * 2, seed });
    if (this.blood.length > 90) this.blood.shift();
  }

  /** A hit that leaves them standing: spray off the body, nothing on the road. */
  private bleed(e: Enemy, fx: number, fz: number): void {
    const seed = Math.floor(e.x * 1.7 + e.z * 2.3) + this.tick;
    // The spray leaves on the near side of the body, so it reads in front of
    // the cutout instead of behind it.
    const sx = e.x - fx * 14;
    const sz = e.z - fz * 14;
    this.puffs.push({
      x: sx,
      z: sz,
      y: 36,
      r: 4.5 + Math.random() * 2.5,
      life: 0.18,
      rise: -30,
      vx: 0,
      vz: 0,
      seed: seed + 2.7,
      dark: false,
      blood: true,
    });
    for (let i = 0; i < 6; i++) {
      const a = (Math.random() - 0.5) * 1.5;
      const sp = 55 + Math.random() * 95;
      this.puffs.push({
        x: sx,
        z: sz,
        y: 30 + Math.random() * 26,
        r: 1.6 + Math.random() * 1.4,
        life: 0.5 + Math.random() * 0.45,
        // Slow enough that the spray hangs in the air instead of being on the
        // road before the hit has read.
        rise: -90 - Math.random() * 60,
        vx: (fx * Math.cos(a) - fz * Math.sin(a)) * sp,
        vz: (fz * Math.cos(a) + fx * Math.sin(a)) * sp,
        seed: seed + i * 3.1,
        dark: false,
        blood: true,
      });
    }
    if (this.puffs.length > 160) this.puffs.splice(0, this.puffs.length - 160);
  }

  /** Follow the shot out until it meets a wall, then punch a hole in the paper. */
  private punch(fx: number, fz: number): void {
    const ox = this.cam.x;
    const oz = this.cam.z;
    let t = 1300;
    for (const b of this.buildings) {
      // A building is a circle in plan, so the round meets the wall exactly
      // where the line crosses it: no marching along the ray.
      const r = b.w * BUILDING_R;
      const dx = b.x - ox;
      const dz = b.z - oz;
      const along = dx * fx + dz * fz;
      if (along <= 20 || along - r >= t) continue;
      const perp2 = dx * dx + dz * dz - along * along;
      if (perp2 > r * r) continue;
      const hit = along - Math.sqrt(r * r - perp2);
      if (hit > 20 && hit < t) t = hit;
    }
    if (t >= 1300) return;
    this.sfx.hit();
    const hx = ox + fx * t;
    const hz = oz + fz * t;
    this.holes.push({ x: hx, z: hz, h: EYE - 2, seed: this.tick + Math.floor(t), age: 0 });
    if (this.holes.length > 140) this.holes.shift();
    // Dust knocked off the paper as it breaks.
    this.puffs.push({
      x: hx,
      z: hz,
      y: EYE - 2,
      r: 2.5 + Math.random() * 2.5,
      life: 0.5,
      rise: 34,
      vx: -fx * 26,
      vz: -fz * 26,
      seed: this.tick + Math.floor(t),
      dark: false,
    });
    if (this.puffs.length > 160) this.puffs.splice(0, this.puffs.length - 160);
  }

  /**
   * A wave this run has already been paid for, come round again after a resume.
   * The bodies are still bodies; the points are not.
   */
  private replaying(): boolean {
    return this.wave > 0 && this.wave <= this.paidThrough;
  }

  private killBody(e: Enemy): void {
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
    this.kills += 1;
    this.waveKills += 1;
    // A body pays once. A replayed wave pays nothing at all, and a wave picked
    // up half-cleared puts the same ring back with the same bodies in it: the
    // first `paidKills` of them were paid for on the first visit, so they score
    // nothing and drop nothing. Quitting and resuming is not a way to be paid
    // twice for the same corpses.
    const replay = this.replaying();
    // Only a wave has ordinals to run out; the open street always pays.
    const waved = this.run === 'wave' && this.wave > 0;
    const owed = !replay && waved && this.waveKills <= this.paidKills;
    if (!replay && !owed) {
      this.score += e.kind === 'cop' ? 250 : e.kind === 'civilian' ? 50 : 100;
      if (waved) this.paidKills = Math.max(this.paidKills, this.waveKills);
      this.dropGear(e);
    }
    // The law still takes an interest in a replay: heat is a consequence, not a
    // payout, and a wanted man is a man who has to fight harder.
    if (e.kind === 'cop' || e.kind === 'civilian') this.raiseHeat(1);
  }

  /**
   * What they were carrying lands where they fell. Cops always bring hardware
   * and the wanted level decides how much: a chase that runs long enough starts
   * leaving rifles in the street. Everyone else drops by chance, and what the
   * district can afford is what the body had on it.
   */
  private dropGear(e: Enemy): void {
    // Cops drop exactly the hardware they were pointing at you.
    if (e.gun) {
      this.loot.push({ x: e.x, z: e.z, def: e.gun, seed: this.tick + Math.floor(e.x) });
      if (this.loot.length > 220) this.loot.splice(0, this.loot.length - 220);
      return;
    }
    // The crowd is stingier than the law, and a bruiser always carries something
    // worth the trouble of taking down.
    const chance = e.kind === 'bruiser' ? 1 : e.kind === 'civilian' ? 0.42 : 0.45;
    if (Math.random() > chance) return;
    const roll = Math.random();
    let def: string;
    if (e.kind === 'civilian') {
      def = roll < 0.12 ? ['revolver', 'lever', 'double'][Math.floor(Math.random() * 3)] : 'soda';
    } else {
      const where = this.districtAt(e.x, e.z);
      if (where === 'VICE SWEAT' || where === 'PALM SWEAT BEACH') {
        def = roll < 0.55 ? 'rifle' : 'smg';
      } else if (where === 'BOGGY BAYOU' || where === 'GATOR GULCH') {
        def = roll < 0.5 ? 'lever' : 'shotgun';
      } else {
        def = roll < 0.5 ? 'uzi' : 'shotgun';
      }
    }
    this.loot.push({ x: e.x, z: e.z, def, seed: this.tick + Math.floor(e.x) });
    // The street only holds so much paper; the oldest cards blow away.
    if (this.loot.length > 220) this.loot.splice(0, this.loot.length - 220);
  }

  /**
   * A cop with a gun fights like one: holds the line, aims, and puts a round
   * down the street. It is a roll and not a homing missile, so distance, a hop
   * and a crouch all move the odds, and a miss still knocks paper off whatever
   * was behind you.
   */
  private copShoot(e: Enemy): void {
    const gun = e.gun ?? 'revolver';
    const rifle = gun === 'rifle';
    // The frame's sight pass already answered this for every armed cop, a step
    // before this runs. A wall between the two of you takes the shot: no round,
    // no noise, and back to closing the gap instead of aiming at bricks.
    if (!e.los) {
      e.state = 'chase';
      e.timer = 0;
      return;
    }
    const dx = this.cam.x - e.x;
    const dz = this.cam.z - e.z;
    const dist = Math.hypot(dx, dz) || 1;
    const fx = dx / dist;
    const fz = dz / dist;

    this.sfx.shot(gun);
    // A short paper tracer, so you can read where the round came from.
    for (let i = 1; i <= 3; i++) {
      this.puffs.push({
        x: e.x + fx * (i / 3.4) * dist,
        z: e.z + fz * (i / 3.4) * dist,
        y: 74,
        r: i === 3 ? 2.2 : 1.3,
        life: 0.15,
        rise: 6,
        vx: 0,
        vz: 0,
        seed: this.tick + i + Math.floor(e.x),
        dark: true,
      });
    }

    const reach = (rifle ? 0.8 : 0.66) - Math.min(0.42, dist / 2800);
    if (this.hopY > 18 || Math.random() > reach) {
      this.puffs.push({
        x: this.cam.x + (Math.random() - 0.5) * 190,
        z: this.cam.z + (Math.random() - 0.5) * 190,
        y: 60 + Math.random() * 60,
        r: 2.6,
        life: 0.4,
        rise: 30,
        vx: 0,
        vz: 0,
        seed: this.tick + 7,
        dark: false,
      });
    } else {
      this.damage((rifle ? 16 : gun === 'double' ? 21 : 13) * (1 - 0.35 * this.crouch));
    }
    if (this.puffs.length > 180) this.puffs.splice(0, this.puffs.length - 180);
  }

  /**
   * A building is a solid circle in plan, the same one the camera and the cars
   * meet. An enemy inside it gets set back on the wall, then slid along it
   * toward the player, which is how a blocked cop ends up walking around the
   * corner instead of through the shop.
   */
  private splitFromWalls(e: Enemy, dt: number): void {
    for (const b of this.buildings) {
      const dx = e.x - b.x;
      const dz = e.z - b.z;
      // The other building tests cull on the same plan distance before doing any
      // arithmetic. A box wider than the building's own half-width cannot hold
      // the contact circle, so this skips nothing that could have collided.
      const reach = b.w + e.radius;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const rad = b.w * BUILDING_R + e.radius * 0.5;
      const d = Math.hypot(dx, dz);
      if (d >= rad) continue;
      if (d < 0.001) {
        e.x = b.x + rad;
        continue;
      }
      e.x = b.x + (dx / d) * rad;
      e.z = b.z + (dz / d) * rad;
      // The tangent that faces you, so the slide goes round rather than back.
      const tx = -dz / d;
      const tz = dx / d;
      const sign = tx * (this.cam.x - e.x) + tz * (this.cam.z - e.z) >= 0 ? 1 : -1;
      const slide = Math.min(90, e.speed) * dt * sign;
      e.x += tx * slide;
      e.z += tz * slide;
    }
  }

  /** True when no building stands between two points on the street. */
  private clearShot(ox: number, oz: number, px: number, pz: number): boolean {
    const dx = px - ox;
    const dz = pz - oz;
    const len = Math.hypot(dx, dz);
    if (len < 1) return true;
    const nx = dx / len;
    const nz = dz / len;
    for (const b of this.buildings) {
      // A building is a circle in plan, the same one the rounds and the camera
      // already meet, so the sight line cuts it exactly where the wall is.
      const r = b.w * BUILDING_R;
      const cx = b.x - ox;
      const cz = b.z - oz;
      const along = cx * nx + cz * nz;
      if (along <= 0 || along >= len) continue;
      const perp2 = cx * cx + cz * cz - along * along;
      if (perp2 < r * r) return false;
    }
    return true;
  }

  private damage(amount: number): void {
    this.health = Math.max(0, this.health - amount);
    this.shake = Math.min(1, this.shake + 0.7);
    if (this.health <= 0 && this.mode === 'playing') {
      this.mode = 'over';
      this.sfx.drive(0, 0);
      this.deathT = 0;
      // Fold the run into the career before anything else touches the state: the
      // death screen reads the best-of from the same record.
      recordRun(this.score, this.kills, this.wavesSurvived());
      // The run is banked and the next life is a new one: a save left standing
      // would offer the player a run they have already been paid for.
      clearRun();
      this.medBill = Math.max(50, Math.min(400, Math.round((this.cash * 0.1) / 10) * 10));
      this.shootHeld = false;
      this.keys.clear();
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
  }

  /**
   * Waves finished. The wave standing in the street does not count until its
   * ring is empty, so dying on wave seven is a career best of six.
   */
  private wavesSurvived(): number {
    return Math.max(0, this.waveState === 'active' ? this.wave - 1 : this.wave);
  }

  /** ENTER on the death screen. A beat of delay stops a stray click skipping it. */
  respawn(): void {
    if (this.mode === 'over' && this.deathT < 1.1) return;
    this.start(false);
  }

  private stepLength(): number {
    return (1 / STEP_HZ) * (0.85 + hash(this.tick * 1.73 + 3.1) * STEP_JITTER);
  }

  private nudge(key: number): number {
    return (hash(this.tick * 5.13 + key * 17.7) - 0.5) * 2 * REG_JITTER;
  }

  update(dt: number): void {
    // The wheel drags time down to a fifth: the set keeps moving, slow enough to
    // read, while the ring itself opens on the real clock.
    this.wheelT += ((this.wheelOpen ? 1 : 0) - this.wheelT) * Math.min(1, dt * 14);
    if (this.wheelOpen) {
      this.wheelAim();
      dt *= 0.2;
    }
    this.clock += dt;
    this.cloudDrift += cloudDriftSpeed(this.weather.blow) * dt;
    this.lastDt = dt;
    this.cashFlash = Math.max(0, this.cashFlash - dt);
    this.hintT = Math.max(0, this.hintT - dt);
    // The death screen keeps playing after the world has stopped.
    if (this.mode === 'over') this.deathT += dt;
    // A save on a slow timer, so a closed tab costs a few seconds, not the run.
    if (this.mode === 'playing') {
      this.runSaveT += dt;
      if (this.runSaveT >= 3) {
        this.runSaveT = 0;
        this.persistRun();
      }
    }
    this.updatePhone(dt);

    if (this.mapOpen) this.mapMove(dt);

    // The death cam still pulls back while the run is over.
    if (this.mode === 'over') {
      this.shotCam = { ...this.viewCam() };
    }

    if (this.mode !== 'playing' || this.talkNpc || this.phoneOpen || this.mapOpen) {
      this.swayX *= 0.9;
      this.swayY *= 0.9;
      this.acc = 0;
      return;
    }

    // A shop is a room, not the street: the weather, the traffic and the crowd
    // are all outside, and the day does not move on while you are shopping.
    if (this.interior) {
      this.interiorMove(dt);
      return;
    }

    // The paper day keeps rolling while you are out in it.
    this.hour = (this.hour + (dt * 24 * dayMul()) / DAY_SECONDS) % 24;

    // Weather runs on real seconds, not paper hours: a squall is a minute of
    // your life, not a day of theirs. A strike rattles the set.
    if (SETTINGS.weather) this.weather.update(dt, this.hour, this.cam);
    else this.weather.calm(dt);
    // The night sky keeps its own calendar whether or not it is raining.
    this.space.update(dt, this.hour);
    if (this.weather.struck) {
      this.shake = Math.max(this.shake, 0.32);
      if (SETTINGS.sound) this.sound.thunder();
    }
    // Muted, the bed is driven to zero so it fades out rather than stopping dead.
    this.sound.setRain(SETTINGS.sound ? this.weather.rain : 0);

    if (this.driving) this.drive(dt);
    else this.move(dt);
    // The engine note follows the road speed; the tyres sing while the car is
    // sideways. One call a frame, and it is silent the moment you step out.
    const car = this.driving;
    const ground = car ? Math.hypot(car.vx, car.vz) : 0;
    const slip =
      car && car.kind !== 'boat' && ground > 60 && Math.abs(car.slip) > 0.22
        ? Math.abs(car.slip)
        : 0;
    this.sfx.drive(Math.min(1, ground / 620), slip);

    // The lens and the reticle read the same rig on every rendered frame.
    this.shotCam = { ...this.viewCam() };
    this.acc += dt;
    let guard = 0;
    while (guard++ < 4) {
      const step = this.stepLength();
      if (this.acc < step) break;
      this.acc -= step;
      this.simulate(step);
      this.tick += 1;
      if (this.run === 'wave') this.waveTick(step);
    }
    this.updateSway(dt);
    // The reticle belongs to the frame about to be drawn, and to the round a
    // press would take now, so both read the same camera.
    const fx = Math.sin(this.shotCam.yaw);
    const fz = Math.cos(this.shotCam.yaw);
    this.hot = this.enemies.some((e) => {
      const rx = e.x - this.cam.x;
      const rz = e.z - this.cam.z;
      const t = rx * fx + rz * fz;
      if (t < 12) return false;
      return Math.abs(rx * fz - rz * fx) < e.radius + 5;
    });
  }

  /** The gun lags the turn; keep that settle independent of frame rate. */
  private updateSway(dt: number): void {
    const turnRate = (this.cam.yaw - this.lastYaw) / Math.max(dt, 0.0001);
    this.lastYaw = this.cam.yaw;
    const target = Math.max(-46, Math.min(46, -turnRate * 15.7));
    this.swayX += (target - this.swayX) * (1 - Math.exp(-1.81 * dt));
    this.swayY = Math.sin(this.bob) * 3.2;
  }

  private simulate(dt: number): void {
    this.recoil = Math.max(0, this.recoil - dt * 7);
    this.shake = Math.max(0, this.shake - dt * 4.5);
    this.cool = Math.max(0, this.cool - dt);
    this.bannerT = Math.max(0, this.bannerT - dt);
    this.flash = Math.max(0, this.flash - 0.55);

    this.districtName = this.districtAt(this.cam.x, this.cam.z);

    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloadT = 0;
        this.ammo = this.maxAmmo;
        this.sfx.reloadSeat();
      }
    }

    if (this.shootHeld) {
      if (this.reloadT === 0 && this.ammo > 0) this.fire();
    }

    // Traffic keeps rolling up and down the streets - unless a blast has just
    // thrown it across the asphalt.
    for (const v of this.vehicles) {
      if (v === this.driving) continue;
      if (v.knock > 0) {
        v.knock -= dt;
        v.x += v.vx * dt;
        v.z += v.vz * dt;
        const damp = Math.max(0, 1 - 2.4 * dt);
        v.vx *= damp;
        v.vz *= damp;
        v.speed = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
        continue;
      }
      if (v.parked) continue;
      // A red light and the car ahead set the pace; otherwise it is cruise.
      const gap = this.gapAhead(v);
      const stop = this.lightAhead(v);
      let target = v.cruise;
      if (stop < 220) target = Math.min(target, (stop - 10) * 2.6);
      // A paper car is about 92 long, so a stopped queue keeps a bumper's gap.
      if (gap.gap < 200) target = Math.min(target, (gap.gap - 100) * 2.2, gap.speed + 12);
      target = Math.max(0, target);
      const dv = target - v.speed;
      v.speed = Math.max(0, v.speed + Math.max(-480 * dt, Math.min(200 * dt, dv)));
      v.vx = Math.sin(v.yaw) * v.speed;
      v.vz = Math.cos(v.yaw) * v.speed;
      // At the shoreline a car turns around and heads back up the street.
      if (waterAt(v.x + v.vx * dt, v.z + v.vz * dt)) {
        v.yaw += Math.PI;
        v.vx = Math.sin(v.yaw) * v.speed;
        v.vz = Math.cos(v.yaw) * v.speed;
      } else {
        v.x += v.vx * dt;
        v.z += v.vz * dt;
      }
      // Traffic wraps at the end of the asphalt, not the edge of the map, so
      // nobody drives off the beach.
      if (Math.abs(Math.cos(v.yaw)) > 0.5) {
        if (v.z > ROAD_SPAN) v.z = -ROAD_SPAN;
        else if (v.z < -ROAD_SPAN) v.z = ROAD_SPAN;
      } else {
        if (v.x > ROAD_SPAN) v.x = -ROAD_SPAN;
        else if (v.x < -ROAD_SPAN) v.x = ROAD_SPAN;
      }
    }

    // The sandbox: heat brings cops, and the street slowly refills.
    if (this.heat > 0 && this.run === 'open') {
      this.crimeT += dt;
      if (this.crimeT > 14) {
        this.heat = Math.max(0, this.heat - 1);
        this.crimeT = 0;
      }
      this.copTimer -= dt;
      let cops = 0;
      for (const e of this.enemies) if (e.kind === 'cop') cops += 1;
      if (cops < this.heat && this.copTimer <= 0) {
        this.spawnCop();
        this.copTimer = 2.2;
      }
    } else {
      this.crimeT = 0;
    }

    if (this.run === 'open') {
      this.civTimer -= dt;
      let civs = 0;
      for (const e of this.enemies) if (e.kind === 'civilian') civs += 1;
      if (civs < 14 && this.civTimer <= 0) {
        const a = Math.random() * Math.PI * 2;
        const r = 700 + Math.random() * 400;
        this.civilian(
          this.cam.x + Math.cos(a) * r,
          this.cam.z + Math.sin(a) * r,
          this.tick + civs,
        );
        this.civTimer = 1.6;
      }
    }

    for (const e of this.enemies) {
      // Armed cops only fire on what they can see; the rest is for the AI to
      // work out, which is why the flag rides on the enemy.
      if (e.gun) e.los = this.clearShot(e.x, e.z, this.cam.x, this.cam.z);
      const struck = updateEnemy(e, this.cam.x, this.cam.z, dt, this.tick);
      // Paper people do not walk through walls: the building pushes them out and
      // they creep along the face of it toward you.
      this.splitFromWalls(e, dt);
      if (!struck) continue;
      // A cop with a gun is shooting, not swinging: the range, a hop and a
      // crouch all change whether the round lands.
      if (e.gun && Math.hypot(e.x - this.cam.x, e.z - this.cam.z) > 140) {
        this.copShoot(e);
        continue;
      }
      // A hop carries you over the swing; a crouch ducks part of it. Neither
      // helps against a car going up, which is why this lives here and not in
      // damage().
      if (this.hopY > 18) continue;
      this.damage(e.dmg * (1 - 0.5 * this.crouch));
    }

    // keep the paper crowd from stacking up
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i];
        const b = this.enemies[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz) || 1;
        const min = a.radius + b.radius;
        if (d < min) {
          const push = (min - d) * 0.5;
          a.x -= (dx / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.z += (dz / d) * push;
        }
      }
    }

    for (const d of this.debris) updateDebris(d, dt);
    this.debris = this.debris.filter((d) => d.life > 0);

    for (const r of this.ragdolls) {
      const flying = !r.landed;
      updateRagdoll(r, dt);
      if (flying && r.landed) this.splatter(r.x, r.z, Math.floor(r.x * 1.7 + r.z * 3.1));
    }
    this.ragdolls = this.ragdolls.filter((r) => r.life > 0);

    // Fire fuses: a wreck burns for a beat, then the tank goes.
    for (const v of this.vehicles) {
      if (v.explodeT <= 0) continue;
      v.explodeT -= dt;
      v.burnT += dt;
      if (v.explodeT <= 0) this.explode(v);
    }

    for (const p of this.puffs) {
      p.life -= dt * 0.85;
      p.y += p.rise * dt;
      if (p.blood && p.y <= 0) {
        // Spray that reaches the road rests there and fades, so a wound never
        // leaves a mark the way a body does.
        p.y = 0;
        p.rise = 0;
        p.vx *= 0.3;
        p.vz *= 0.3;
        p.life = Math.min(p.life, 0.22);
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.r += 24 * dt;
      const damp = 1 - Math.min(1, 1.2 * dt);
      p.vx *= damp;
      p.vz *= damp;
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
    for (const h of this.holes) h.age += dt;
    for (const w of this.wakes) w.age += dt;
    this.wakes = this.wakes.filter((w) => w.age < WAKE_LIFE);

    for (const b of this.booms) b.t += dt / 0.85;
    this.booms = this.booms.filter((b) => b.t < 1);

    // nobody hangs around off-screen forever
    this.enemies = this.enemies.filter(
      (e) =>
        e.kind !== 'civilian' ||
        Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 2600,
    );
  }

  /** Flames and fireballs, added after the gel so they light the street up. */
  private burnFx(ctx: CanvasRenderingContext2D, cam: Cam, sky: Sky): void {
    const lit = 0.35 + 0.65 * sky.night;
    for (const v of this.vehicles) {
      if (v.explodeT <= 0) continue;
      const p = projectAt(cam, v.x, v.z, 0);
      if (!p || p.dz > 1400) continue;
      if (p.x < -300 || p.x > VIEW_W + 300) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.lightPool(ctx, cam, v.x, v.z, 230, 255, 156, 74, 0.15 * Math.min(1, v.explodeT) * lit);
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.s, p.s);
      ctx.globalCompositeOperation = 'lighter';
      drawFire(ctx, v.seed, this.clock, 1);
      ctx.restore();
    }
    for (const b of this.booms) {
      const p = projectAt(cam, b.x, b.z, 0);
      if (!p || p.dz > 2600) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.lightPool(ctx, cam, b.x, b.z, 280, 255, 152, 70, 0.17 * Math.max(0, 1 - b.t * 1.3) * lit);
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.s, p.s);
      ctx.globalCompositeOperation = 'lighter';
      drawBlast(ctx, b.t, b.seed);
      ctx.restore();
    }
  }

  /** Warm glows baked once per tint, so a lamp pool is a single drawImage. */
  private glowCache = new Map<number, HTMLCanvasElement>();

  private glowSprite(cr: number, cg: number, cb: number): HTMLCanvasElement {
    const key = (cr << 16) | (cg << 8) | cb;
    let sp = this.glowCache.get(key);
    if (!sp) {
      sp = document.createElement('canvas');
      sp.width = 256;
      sp.height = 256;
      const c = sp.getContext('2d');
      if (c) {
        const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
        g.addColorStop(0, `rgba(${cr},${cg},${cb},1)`);
        g.addColorStop(0.5, `rgba(${cr},${cg},${cb},0.55)`);
        g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
        c.fillStyle = g;
        c.fillRect(0, 0, 256, 256);
      }
      this.glowCache.set(key, sp);
    }
    return sp;
  }

  /** The bulb's halo, same trick: two colours baked, alpha applied at draw. */
  private bulbSprite(): HTMLCanvasElement {
    let sp = this.glowCache.get(0);
    if (!sp) {
      sp = document.createElement('canvas');
      sp.width = 128;
      sp.height = 128;
      const c = sp.getContext('2d');
      if (c) {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, 'rgba(255,236,190,1)');
        g.addColorStop(0.35, 'rgba(255,204,124,0.4)');
        g.addColorStop(1, 'rgba(255,190,110,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      }
      this.glowCache.set(0, sp);
    }
    return sp;
  }

  /**
   * A pool of light on the paper floor: one cached sprite drawn into the floor's
   * own perspective ellipse. The height comes from the ground projection, not
   * from extra ray casts, so a pool costs a project, a divide and a blit.
   */
  private lightPool(
    ctx: CanvasRenderingContext2D,
    cam: Cam,
    x: number,
    z: number,
    r: number,
    cr: number,
    cg: number,
    cb: number,
    ca: number,
  ): void {
    const at = projectAt(cam, x, z, 0);
    if (!at || ca < 0.004) return;
    if (at.x < -420 || at.x > VIEW_W + 420) return;
    const rx = r * at.s;
    if (rx < 6) return;
    // The near edge of the pool drops below its centre by eye/(dz - r); when the
    // near edge is behind the lens the far edge takes over. Capped so standing
    // in a pool does not paint the screen.
    const eye = cam.eye ?? EYE;
    const tall = eye / (at.dz > r * 1.05 ? at.dz - r : at.dz + r);
    const ry = Math.max(5, rx * Math.min(3, tall));
    const was = ctx.globalAlpha;
    ctx.globalAlpha = ca;
    ctx.drawImage(this.glowSprite(cr, cg, cb), at.x - rx, at.y - ry, rx * 2, ry * 2);
    ctx.globalAlpha = was;
  }

  /**
   * The lights that carry the night: warm bulbs, pools on the pavement in front
   * of shops, and headlight beams off every moving car. All of it is added on
   * top of the gel with 'lighter', so it lights the paper instead of painting it.
   */
  private nightLights(ctx: CanvasRenderingContext2D, cam: Cam, sky: Sky): void {
    const k = sky.lights;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.props) {
      if (p.kind !== 'lamp') continue;
      const at = projectAt(cam, p.x, p.z, 0);
      if (!at || at.dz > 1200) continue;
      if (at.x < -300 || at.x > VIEW_W + 300) continue;
      this.lightPool(ctx, cam, p.x, p.z, 148, 255, 204, 132, 0.09 * k);
      const head = projectAt(cam, p.x, p.z, 152);
      if (!head) continue;
      const side = viewSide(cam.x, cam.z, p.x, p.z, hash(p.seed * 3.7) * TAU);
      const hx = head.x + 33 * head.s * (side === 3 ? -1 : 1);
      // Capped: passing within a metre of the post must not blow the glow up
      // to the whole screen for a frame.
      const r = Math.max(14, Math.min(150, head.s * 34));
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.5 * k);
      ctx.drawImage(this.bulbSprite(), hx - r, head.y - r, r * 2, r * 2);
      ctx.restore();
    }

    // Signals throw a small coloured glow once it is dark.
    for (const p of this.props) {
      if (p.kind !== 'signal') continue;
      const at = projectAt(cam, p.x, p.z, 0);
      if (!at || at.dz > 900) continue;
      if (at.x < -260 || at.x > VIEW_W + 260) continue;
      const head = projectAt(cam, p.x, p.z, 160);
      if (!head) continue;
      const st = lightState(nearestRoad(p.x), nearestRoad(p.z), this.clock, p.axis ?? 0);
      const col = st === 'red' ? [224, 65, 58] : st === 'amber' ? [240, 185, 60] : [89, 196, 106];
      const r = Math.max(12, Math.min(90, head.s * 18));
      ctx.save();
      ctx.globalAlpha = 0.55 * k;
      ctx.drawImage(this.glowSprite(col[0], col[1], col[2]), head.x - r, head.y - r, r * 2, r * 2);
      ctx.restore();
    }

    // Shopfronts spill their light onto the pavement: an apron along the
    // facade, not a circle sunk half into the shop.
    for (const b of this.buildings) {
      if (Math.abs(b.x - cam.x) > 950 || Math.abs(b.z - cam.z) > 950) continue;
      if (viewSide(cam.x, cam.z, b.x, b.z, b.face) !== 0) continue;
      const fx = Math.sin(b.face);
      const fz = Math.cos(b.face);
      // The apron fades in as you back away from the window, so walking up to
      // a shop dims it instead of snapping it off. Gone by 120 units out.
      const gap = (cam.x - b.x) * fx + (cam.z - b.z) * fz;
      const fade = Math.min(1, Math.max(0, (gap - 150) / 230));
      if (fade < 0.01) continue;
      const ox = fz;
      const oz = -fx;
      const half = b.w * 0.45;
      const cx = b.x + fx * (b.w * 0.5);
      const cz = b.z + fz * (b.w * 0.5);
      const out = 95;
      fillGroundPoly(
        ctx,
        cam,
        [
          [cx + ox * half, cz + oz * half],
          [cx - ox * half, cz - oz * half],
          [cx - ox * half + fx * out, cz - oz * half + fz * out],
          [cx + ox * half + fx * out, cz + oz * half + fz * out],
        ],
        `rgba(255,206,132,${(0.1 * k * fade).toFixed(3)})`,
      );
    }

    for (const v of this.vehicles) {
      if (v.wrecked) continue;
      if (v.parked && v !== this.driving) continue;
      if (Math.abs(v.x - cam.x) > 1200 || Math.abs(v.z - cam.z) > 1200) continue;
      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      const rx = fz;
      const rz = -fx;
      const beam: [number, number][] = [
        [v.x + fx * 46 + rx * 24, v.z + fz * 46 + rz * 24],
        [v.x + fx * 46 - rx * 24, v.z + fz * 46 - rz * 24],
        [v.x + fx * 280 - rx * 86, v.z + fz * 280 - rz * 86],
        [v.x + fx * 280 + rx * 86, v.z + fz * 280 + rz * 86],
      ];
      fillGroundPoly(ctx, cam, beam, `rgba(255,224,164,${0.15 * k})`);
      this.lightPool(ctx, cam, v.x + fx * 40, v.z + fz * 40, 70, 255, 232, 180, 0.14 * k);
    }

    ctx.restore();
  }

  /** Nearest car ahead in my lane, and how fast it is going. */
  private gapAhead(v: Vehicle): { gap: number; speed: number } {
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    let gap = Infinity;
    let speed = 0;
    for (const o of this.vehicles) {
      if (o === v || o.parked) continue;
      const dx = o.x - v.x;
      const dz = o.z - v.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > 200) continue;
      if (Math.abs(dx * fz - dz * fx) > 30) continue;
      if (Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz < 0.6) continue;
      if (ahead < gap) {
        gap = ahead;
        speed = o.speed;
      }
    }
    return { gap, speed };
  }

  /** Distance to a signal that is not green on my road, or Infinity. */
  private lightAhead(v: Vehicle): number {
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    let stop = Infinity;
    if (Math.abs(fz) > 0.7) {
      const road = nearestRoad(v.x);
      for (const rz of ROADS) {
        const d = (rz - v.z) * Math.sign(fz) - STOP_LINE;
        if (d > 0 && d < 220 && lightState(road, rz, this.clock, 0) !== 'green') {
          stop = Math.min(stop, d);
        }
      }
    } else if (Math.abs(fx) > 0.7) {
      const road = nearestRoad(v.z);
      for (const rx of ROADS) {
        const d = (rx - v.x) * Math.sign(fx) - STOP_LINE;
        if (d > 0 && d < 220 && lightState(rx, road, this.clock, 1) !== 'green') {
          stop = Math.min(stop, d);
        }
      }
    }
    return stop;
  }

  /** Keep the boom out of walls, trees and the sides of towers. */
  private camClear(x: number, z: number): boolean {
    for (const b of this.buildings) {
      if (Math.abs(x - b.x) < b.w * 0.42 + 30 && Math.abs(z - b.z) < b.w * 0.42 + 30) return false;
    }
    for (const p of this.props) {
      if (p.r > 0 && Math.hypot(x - p.x, z - p.z) < p.r + 22) return false;
    }
    return true;
  }

  /**
   * The camera the world is drawn from. First person sits in your eyes; third
   * person pulls back down the view ray and lifts the lens, which leaves the
   * doll in the lower half of the screen and the reticle clear above its head.
   */
  /** Chase-cam height with you standing, or crouched, on the sheet. */
  private chaseRest(): number {
    // Swimming, the boom drops to the waterline so the lens skims the surface.
    return THIRD_EYE - CROUCH_DROP * 0.6 * this.crouch - 70 * this.swim;
  }

  private viewCam(): Cam {
    // The death cam: a slow pull back and lift while the colour drains away.
    if (this.mode === 'over') {
      const e = 1 - Math.pow(1 - Math.min(1, this.deathT / 2.2), 2);
      return {
        x: this.cam.x - Math.sin(this.cam.yaw) * 84 * e,
        z: this.cam.z - Math.cos(this.cam.yaw) * 84 * e,
        yaw: this.cam.yaw,
        pitch: this.cam.pitch,
        eye: EYE + 54 * e,
      };
    }
    // From the driver's seat the lens sits at windscreen height, just ahead of
    // the middle of the car, so the paper dashboard lands under the road.
    if (this.driving && !this.third && this.driving.kind !== 'boat') {
      const v = this.driving;
      return {
        x: v.x + Math.sin(v.yaw) * 16,
        z: v.z + Math.cos(v.yaw) * 16,
        yaw: v.yaw + this.carLook,
        pitch: this.cam.pitch,
        eye: 84,
      };
    }
    // The lens rides the surface: down a hand's width in the shallows, close to
    // the water when swimming, and just under it while diving.
    const swell = (Math.sin(this.clock * 1.6) * 2.4 + Math.sin(this.clock * 3.1) * 1.1) * this.swim;
    this.cam.eye =
      EYE +
      this.hopY -
      CROUCH_DROP * this.crouch -
      WADE_DROP * this.wade -
      SWIM_DROP * this.swim -
      DIVE_DROP * this.dive +
      swell;
    if (!this.third || this.driving || this.talkNpc) return this.cam;
    const fx = Math.sin(this.cam.yaw);
    const fz = Math.cos(this.cam.yaw);
    let want = THIRD_MIN;
    for (let t = THIRD_MIN + 40; t <= THIRD_DIST; t += 40) {
      if (!this.camClear(this.cam.x - fx * t, this.cam.z - fz * t)) break;
      want = t;
    }
    const dt = this.lastDt;
    this.camDist += (want - this.camDist) * ease(0.22, dt);
    // The boom takes just over a third of a hop, and lags it, so the doll climbs
    // in frame while the ground slides away under it.
    this.camEye += (this.chaseRest() + this.hopY * 0.38 - this.camEye) * ease(0.16, dt);
    // The landing spring rides outside that lag, so it keeps its own timing and
    // never pulls the crouch curve, which eases on its own.
    // Closed form for a critically damped spring, so the settle is exact at any
    // refresh rate instead of being integrated step by step.
    const a = this.landDip;
    const b = this.landDipV + DIP_W * a;
    const decay = Math.exp(-DIP_W * dt);
    this.landDip = (a + b * dt) * decay;
    this.landDipV = (b - DIP_W * (a + b * dt)) * decay;
    return {
      x: this.cam.x - fx * this.camDist,
      z: this.cam.z - fz * this.camDist,
      yaw: this.cam.yaw,
      pitch: this.cam.pitch,
      eye: this.camEye + this.landDip,
    };
  }

  // -------------------------------------------------------------------------
  // Inventory
  // -------------------------------------------------------------------------

  nearestNpc(): Npc | null {
    let best: Npc | null = null;
    let bd = 175;
    for (const n of this.npcs) {
      const d = Math.hypot(n.x - this.cam.x, n.z - this.cam.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  nearestVehicle(): Vehicle | null {
    let best: Vehicle | null = null;
    let bd = 200;
    for (const v of this.vehicles) {
      if (v.wrecked) continue;
      const d = Math.hypot(v.x - this.cam.x, v.z - this.cam.z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  /**
   * A car is somewhere you walk up to; a boat has to be alongside, close enough
   * that the hull is under your hand rather than across the water. That is the
   * whole rule, so it reads the same from the beach as from mid-swim.
   */
  private canBoard(v: Vehicle): boolean {
    return v.kind !== 'boat' || Math.hypot(v.x - this.cam.x, v.z - this.cam.z) < 130;
  }

  enterVehicle(v: Vehicle): void {
    if (v.wrecked) return;
    if (v.driver) {
      this.civilian(v.x + 40, v.z, Math.floor(v.seed));
      v.driver = false;
      this.raiseHeat(1);
    }
    v.parked = false;
    v.speed = Math.max(0, v.speed);
    v.vx = Math.sin(v.yaw) * v.speed;
    v.vz = Math.cos(v.yaw) * v.speed;
    this.driving = v;
    this.carLook = 0;
    this.dryOff();
    this.shootHeld = false;
    this.keys.clear();
    this.crouch = 0;
    this.hopY = 0;
    this.hopV = 0;
    this.cam.x = v.x - Math.sin(v.yaw) * 300;
    this.cam.z = v.z - Math.cos(v.yaw) * 300;
    this.cam.yaw = v.yaw;
    this.lastYaw = v.yaw;
    this.bannerT = 1.3;
    this.bannerText = v.kind === 'boat' ? 'CAST OFF' : 'HOTWIRED';
  }

  exitVehicle(): void {
    const v = this.driving;
    if (!v) return;
    this.sfx.drive(0, 0);
    v.speed = 0;
    v.vx = 0;
    v.vz = 0;
    v.parked = true;
    this.driving = null;
    // The lens already holds the head turn from the seat, so dropping the offset
    // leaves you facing where you looked instead of snapping back to the nose.
    this.carLook = 0;
    this.cam.x = v.x + Math.cos(v.yaw) * 95;
    this.cam.z = v.z - Math.sin(v.yaw) * 95;
    this.collide();
  }

  /** E does whatever is closest: a conversation, a car, or a pickup. */
  interact(): void {
    if (this.mode !== 'playing' || this.wheelOpen) return;
    // Inside a shop, E is the counter.
    if (this.interior) {
      this.interiorBuy();
      return;
    }
    if (this.talkNpc) {
      this.advanceTalk();
      return;
    }
    if (this.driving) {
      this.exitVehicle();
      return;
    }
    // A shop door beats a conversation: the door is a place you walk up to, and
    // a talker loitering on the apron should not swallow the shop.
    const doorShop = this.nearestShop();
    if (doorShop) {
      this.enterShop(doorShop);
      return;
    }
    const npc = this.nearestNpc();
    if (npc) {
      // Step back to a framing distance so the conversation is not a wall of
      // paper face, and look them in the eye.
      const dx = npc.x - this.cam.x;
      const dz = npc.z - this.cam.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 285) {
        this.cam.x = npc.x - (dx / d) * 285;
        this.cam.z = npc.z - (dz / d) * 285;
        this.collide();
      }
      this.cam.yaw = Math.atan2(npc.x - this.cam.x, npc.z - this.cam.z);
      this.lastYaw = this.cam.yaw;
      // they turn to face you as the conversation opens
      npc.face = Math.atan2(this.cam.x - npc.x, this.cam.z - npc.z);
      this.talkNpc = npc;
      this.talkLine = 0;
      this.shootHeld = false;
      this.keys.clear();
      return;
    }
    const veh = this.nearestVehicle();
    if (veh && this.canBoard(veh)) {
      this.enterVehicle(veh);
      return;
    }
    this.pickUp();
  }

  advanceTalk(): void {
    const n = this.talkNpc;
    if (!n) return;
    this.talkLine += 1;
    if (this.talkLine < n.def.lines.length) return;
    this.talkNpc = null;
    const gift = n.def.gift;
    if (gift && !n.talked) {
      n.talked = true;
      if (this.loadout.add(gift)) {
        recordGun(gift);
        this.bannerT = 1.7;
        this.bannerText = `GOT ${ITEMS[gift].name}`;
      }
    }
  }

  endTalk(): void {
    this.talkNpc = null;
  }

  nearestLoot(): Loot | null {
    let best: Loot | null = null;
    let bd = 110;
    for (const l of this.loot) {
      const d = Math.hypot(l.x - this.cam.x, l.z - this.cam.z);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    return best;
  }

  pickUp(): void {
    if (this.mode !== 'playing' || this.wheelOpen) return;
    const l = this.nearestLoot();
    if (!l) return;
    const d = ITEMS[l.def];
    if (d.kind === 'weapon' && this.loadout.has(l.def)) {
      // A gun you already carry is worth its parts, not a second spoke.
      this.cash += 60;
      this.cashDelta = 60;
      this.cashFlash = 1.6;
      this.loot.splice(this.loot.indexOf(l), 1);
      this.bannerT = 1.4;
      this.bannerText = 'SPARE PARTS  +$60';
      return;
    }
    if (!this.loadout.add(l.def)) {
      this.bannerT = 1.4;
      this.bannerText = 'NO ROOM';
      return;
    }
    const i = this.loot.indexOf(l);
    if (i >= 0) this.loot.splice(i, 1);
    this.bannerT = 1.3;
    // The first time a gun is ever picked up it goes on the career sheet, so the
    // title card can say how much of the arsenal has been found.
    this.bannerText = recordGun(l.def) ? `${ITEMS[l.def].name}  NEW` : ITEMS[l.def].name;
  }

  // -------------------------------------------------------------------------
  // Shops
  // -------------------------------------------------------------------------

  /** The shop door within reach, if the street has one under your feet. */
  nearestShop(): Building | null {
    if (this.driving || this.interior) return null;
    let best: Building | null = null;
    let bd = 120;
    for (const b of this.buildings) {
      if (!b.shop) continue;
      const d = doorOf(b);
      const dist = Math.hypot(d.x - this.cam.x, d.z - this.cam.z);
      if (dist < bd) {
        bd = dist;
        best = b;
      }
    }
    return best;
  }

  /** Through the door. The room is its own set with its own walking. */
  enterShop(b: Building): void {
    if (!b.shop || this.interior) return;
    this.shopReturn = { x: this.cam.x, z: this.cam.z, yaw: this.cam.yaw };
    this.garageBuilding = b.shop === 'garage' ? b : null;
    this.garageModel = b.shop === 'garage' ? garageModelFor(b.seed) : null;
    this.garageStocked = b.shop === 'garage' ? this.garageHasCar(b) : false;
    this.interior = { kind: b.shop, seed: b.seed, fade: 0, hot: -1 };
    this.cam.x = ENTRY.x;
    this.cam.z = ENTRY.z;
    this.cam.yaw = ENTRY.yaw;
    this.cam.pitch = 0;
    this.third = false;
    this.shootHeld = false;
    this.keys.clear();
    this.bannerT = 0;
    this.sfx.tick();
    this.persistRun();
  }

  /** Back out onto the sidewalk, at the door you came in by. */
  leaveInterior(): void {
    if (!this.interior) return;
    this.interior = null;
    this.garageBuilding = null;
    this.garageModel = null;
    this.cam.x = this.shopReturn.x;
    this.cam.z = this.shopReturn.z;
    this.cam.yaw = this.shopReturn.yaw;
    this.cam.pitch = 0;
    this.keys.clear();
    this.sfx.tick();
    this.persistRun();
  }

  /** A shop floor: short strides, walls instead of the sea, no weather. */
  private interiorMove(dt: number): void {
    const k = this.keys;
    let fwd = 0;
    let strafe = 0;
    if (k.has('w') || k.has('arrowup')) fwd += 1;
    if (k.has('s') || k.has('arrowdown')) fwd -= 1;
    if (k.has('a')) strafe -= 1;
    if (k.has('d')) strafe += 1;
    if (k.has('arrowleft') || k.has('q')) this.cam.yaw -= TURN * dt;
    if (k.has('arrowright')) this.cam.yaw += TURN * dt;

    const sn = Math.sin(this.cam.yaw);
    const cs = Math.cos(this.cam.yaw);
    const step = SPEED * 0.6 * dt;
    this.cam.x += (sn * fwd - cs * strafe) * step;
    this.cam.z += (cs * fwd + sn * strafe) * step;
    this.cam.x = Math.max(WALK.x0, Math.min(WALK.x1, this.cam.x));
    this.cam.z = Math.max(WALK.z0, Math.min(WALK.z1, this.cam.z));
    // The car on the slab is solid: walk round it, not through it.
    if (this.interior?.kind === 'garage') {
      const dx = this.cam.x - GARAGE_SPOT.x;
      const dz = this.cam.z - GARAGE_SPOT.z;
      if (Math.abs(dx) < 86 && Math.abs(dz) < 46) {
        if (Math.abs(dx) / 86 > Math.abs(dz) / 46) this.cam.x = GARAGE_SPOT.x + Math.sign(dx || 1) * 86;
        else this.cam.z = GARAGE_SPOT.z + Math.sign(dz || 1) * 46;
      }
    }

    const iv = this.interior;
    if (iv) {
      iv.fade = Math.min(1, iv.fade + dt * 4.5);
      // Read the aim off the same pose the frame is drawn from.
      this.shotCam = { x: this.cam.x, z: this.cam.z, yaw: this.cam.yaw, eye: EYE, pitch: this.cam.pitch };
      iv.hot = pickCard(this.shotCam, iv.kind);
    }
  }

  /**
   * Somewhere on the street the car can actually come out onto: off the
   * pavement in front of the door, on dry paper, clear of walls and of any other
   * car. The nearest clear spot wins; the fan widens before it gives up, because
   * a garage can end up boxed in by whatever the generator put next door.
   */
  garageOutSpot(b: Building): { x: number; z: number } | null {
    const door = doorOf(b);
    // Close to the door, on the apron: a car that has just been backed out of a
    // garage should not turn up across the street. Past the last ring there is
    // no room out front, and the answer is no.
    for (const dist of [70, 100, 140, 180]) {
      for (const off of [0, 0.3, -0.3, 0.6, -0.6]) {
        const a = b.face + off;
        const x = door.x + Math.sin(a) * dist;
        const z = door.z + Math.cos(a) * dist;
        if (Math.abs(x) > WORLD - 80 || Math.abs(z) > WORLD - 80) continue;
        if (waterAt(x, z)) continue;
        if (this.blocked(x, z, 70)) continue;
        if (this.vehicles.some((v) => !v.wrecked && Math.hypot(v.x - x, v.z - z) < 90)) continue;
        return { x, z };
      }
    }
    return null;
  }

  /**
   * The car behind the shutter. The room closes and the car is already on the
   * pavement outside the door with you in it — same frame, same street, nothing
   * loaded in between. It comes out nose-first because that is the way the door
   * faces; the handbrake and the gears are yours from there.
   */
  /** Is this garage's car on its slab, or already out on the street? */
  garageHasCar(b: Building): boolean {
    const out = this.garageCars.get(b.seed);
    if (!out) return true;
    // A wreck is the one thing that puts a fresh car on the slab.
    if (out.wrecked) {
      this.garageCars.delete(b.seed);
      return true;
    }
    return false;
  }

  takeGarageCar(): void {
    const b = this.garageBuilding;
    const model = this.garageModel;
    if (!b || !model) return;
    if (!this.garageHasCar(b)) return this.refuse('SHE IS ALREADY OUT ON THE STREET', 2.2);
    const spot = this.garageOutSpot(b);
    // Nowhere to put it is better than a car folded into a wall or floating in
    // the bay: stay in the room and say why.
    if (!spot) return this.refuse('NOWHERE TO PUT IT OUT FRONT', 2.2);
    const v = makeGarageCar(model, spot.x, spot.z, b.face, b.seed + this.tick);
    this.vehicles.push(v);
    this.garageCars.set(b.seed, v);
    this.leaveInterior();
    this.enterVehicle(v);
    this.bannerT = 2.4;
    this.bannerText = `${GARAGE_MODELS[model].name}  ·  BACKED OUT`;
    this.persistRun();
  }

  /** E or a click at the counter: buy whatever the crosshair is resting on. */
  interiorBuy(): void {
    const iv = this.interior;
    if (!iv) return;
    // A garage has no till: the only thing on the floor is the car.
    if (iv.kind === 'garage') {
      this.takeGarageCar();
      return;
    }
    const def = SHOPS[iv.kind];
    const item = iv.hot >= 0 ? def.items[iv.hot] : null;
    if (!item) return this.refuse('LOOK AT WHAT YOU WANT FIRST', 1.5);
    if (this.cash < item.price) {
      return this.refuse(`NOT ENOUGH  -$${item.price - this.cash} SHORT`, 1.6);
    }

    if (iv.kind === 'guns') {
      const gun = ITEMS[item.def];
      if (this.loadout.has(item.def)) return this.refuse(`ALREADY CARRYING THE ${gun.name}`, 1.8);
      if (!this.loadout.add(item.def)) return this.refuse('NO ROOM ON THE WHEEL', 1.8);
      recordGun(item.def);
      this.pay(item.price);
      this.bannerT = 1.8;
      this.bannerText = `${gun.name}  BOUGHT`;
      this.sfx.sting();
      // The counter is where a run changes hands: write it down now rather than
      // on the next tick, so a tab closed on the shop floor keeps the purchase.
      this.persistRun();
      return;
    }

    if (iv.kind === 'clothes') {
      const fit = ITEMS[item.def];
      if (fit.shirt && fit.pants) {
        this.look = { ...this.look, shirt: fit.shirt, pants: fit.pants };
      }
      this.pay(item.price);
      this.bannerT = 1.8;
      this.bannerText = `${fit.name}  ON`;
      this.sfx.tick();
      this.persistRun();
      return;
    }

    // Food is the only thing between waves that gives health back.
    if (this.health >= 99.5) return this.refuse('YOU ARE NOT HUNGRY', 1.6);
    const before = this.health;
    this.health = Math.min(100, this.health + (item.heal ?? 0));
    const got = Math.round(this.health - before);
    this.pay(item.price);
    this.bannerT = 1.8;
    this.bannerText = `${item.label}   +${got} HEALTH`;
    this.sfx.tick();
    this.persistRun();
  }

  /** Turned down at the counter: say why, hold it, and stub the till. */
  private refuse(text: string, hold: number): void {
    this.bannerT = hold;
    this.bannerText = text;
    this.sfx.tick();
  }

  /** Out of the wallet, with the same little green flash the street uses. */
  private pay(price: number): void {
    this.cash = Math.max(0, this.cash - price);
    this.cashDelta = -price;
    this.cashFlash = 1.6;
  }

  /** The room, drawn instead of the street, with a counter's own small HUD. */
  private renderInterior(ctx: CanvasRenderingContext2D): void {
    const iv = this.interior;
    if (!iv) return;
    const def = SHOPS[iv.kind];
    // The slab reads live: if that car gets wrecked while the door is open, the
    // replacement is already standing there.
    if (iv.kind === 'garage' && this.garageBuilding) this.garageStocked = this.garageHasCar(this.garageBuilding);

    ctx.save();
    ctx.translate(0, pitchPx(this.shotCam));
    drawInterior(ctx, this.shotCam, {
      shop: iv.kind,
      seed: iv.seed,
      hot: iv.hot,
      tick: this.clock,
      fade: iv.fade,
      car: this.garageStocked ? (this.garageModel ?? undefined) : undefined,
    });
    ctx.restore();

    // The reticle, so the cards have something to be aimed with.
    paperEllipse(ctx, VIEW_W / 2, VIEW_H / 2, 6, 6, 'rgba(43,39,36,0.55)', 1500, 0.35, 9, {
      shadow: 0,
      stroke: null,
    });

    // The wallet, in the card the street already uses for it.
    plate(ctx, VIEW_W - 236, 22, 212, 44, 1501, 0.9);
    paperText(ctx, formatMoney(this.cash), VIEW_W - 36, 54, 24, this.cashFlash > 0 ? '#3f6b34' : PAL.black, {
      align: 'right',
      shadow: 0,
      stroke: null,
    });

    // Whose counter this is, torn off the same stock as everything else.
    paperRect(ctx, 24, 22, 322, 40, PAL.cream, 1502, 1.1, { shadow: 0.24 });
    paperText(ctx, def.sign, 40, 50, 15, PAL.black, { shadow: 0.16, stroke: null });

    // The bottom strip: what the keys do, and what is under the aim.
    const item = iv.hot >= 0 ? def.items[iv.hot] : null;
    const hint =
      iv.kind === 'garage'
        ? this.garageStocked
          ? `TAKE THE  ${GARAGE_MODELS[this.garageModel ?? 'hotrod'].name}`
          : `${GARAGE_MODELS[this.garageModel ?? 'hotrod'].name}  ·  OUT ON THE STREET`
        : item
          ? `BUY  ${item.label}   $${item.price}`
          : 'WALK UP TO THE COUNTER';
    ctx.save();
    ctx.font = '900 13px "Arial Black", "Arial Bold", Impact, sans-serif';
    const tw = ctx.measureText(hint).width;
    ctx.restore();
    const w = 60 + tw;
    const px = VIEW_W / 2 - w / 2;
    plate(ctx, px, VIEW_H - 122, w, 38, 1503, 0.9);
    paperRect(ctx, px + 10, VIEW_H - 114, 22, 22, PAL.black, 1504, 0.4, { shadow: 0, edge: 1 });
    paperText(ctx, 'E', px + 21, VIEW_H - 97, 12, PAL.cream, { align: 'center', shadow: 0, stroke: null });
    paperText(ctx, hint, px + 44, VIEW_H - 97, 13, PAL.black, { shadow: 0, stroke: null });
    paperText(ctx, 'ESC  LEAVE', VIEW_W / 2, VIEW_H - 70, 11, PAL.kraftDark, {
      align: 'center',
      shadow: 0.2,
      stroke: null,
    });

    if (this.bannerT > 0) drawBanner(ctx, this.bannerText, this.bannerT);
    if (SETTINGS.grain) drawPaperTexture(ctx, 0.18, true);
  }

  /** TAB down: the wheel comes up and the world drops to a crawl. */
  openWheel(): void {
    if (this.interior) return;
    if (this.mode !== 'playing' || this.talkNpc || this.phoneOpen || this.mapOpen) return;
    // No guns in the driver's seat or in the water, so there is nothing to pick.
    if (this.driving || this.swim > 0.5) return;
    if (this.wheelOpen) return;
    this.wheelOpen = true;
    this.shootHeld = false;
    this.wheelX = 0;
    this.wheelY = 0;
    this.wheelSel = this.loadout.sel;
  }

  /** TAB up: take the spoke under the pointer, or put the wheel away. */
  closeWheel(equip = true): void {
    if (!this.wheelOpen) return;
    this.wheelOpen = false;
    if (equip && this.loadout.equip(this.wheelSel)) {
      this.ammo = this.maxAmmo;
      this.reloadT = 0;
      this.cool = 0;
    }
  }

  /**
   * Pointer travel with the wheel up, while the pointer is locked in place.
   * Only the direction from the middle matters, so it just piles up.
   */
  wheelMove(dx: number, dy: number): void {
    this.wheelX += dx;
    this.wheelY += dy;
  }

  /**
   * Which spoke the pointer is over: the direction it has been pushed from the
   * middle of the screen, so a flick to the right picks the spoke on the right.
   * A hand resting in the middle leaves the last choice alone.
   */
  private wheelAim(): void {
    const px = this.pointerLocked ? this.wheelX : this.mouseX - VIEW_W / 2;
    const py = this.pointerLocked ? this.wheelY : this.mouseY - VIEW_H / 2;
    if (Math.hypot(px, py) < 44) return;
    const step = TAU / this.loadout.slots.length;
    // Slot 0 sits on straight up, so the half-step offset lines the index up
    // with the spoke the drawing puts under that angle.
    const turn = (((Math.atan2(py, px) + Math.PI / 2 + step / 2) % TAU) + TAU) % TAU;
    const nextSel = Math.floor(turn / step);
    if (nextSel !== this.wheelSel) {
      this.wheelSel = nextSel;
      this.sfx.tick();
    }
  }

  /**
   * The frame, painted back to front in four layers:
   *   1. the set: backdrop, floor, every cut-out, the light on it, the weather
   *      inside it. Slides with the look, so it sits inside save/translate.
   *   2. taped to the glass: dash, gun, reticle, health veil, ring chip. These
   *      belong to the frame, not the world, and are drawn with the slide shut.
   *   3. the sky again: flare ghosts and the squall. In front of the gun, but
   *      still the world, so they re-open the slide.
   *   4. paper on top: HUD, banner, prompts, pause and the other screens.
   * Layers 1 and 3 take the pitch; 2 and 4 must not. A draw call in the wrong
   * span is the one way this can go wrong, so the seams below are marked.
   */
  render(ctx: CanvasRenderingContext2D, dt = 1 / 60): void {
    // A shop is its own set, drawn instead of the street.
    if (this.interior) {
      this.renderInterior(ctx);
      return;
    }
    // The same pose the reticle and shot use this frame.
    const cam = this.shotCam;
    const sky = this.weather.tint(this.space.tint(skyAt(this.hour)));
    const goal = this.mission
      ? {
          x: this.mission.target ? this.mission.target.x : this.mission.x,
          z: this.mission.target ? this.mission.target.z : this.mission.z,
        }
      : null;
    // A downpour closes the world in: the far scenery dissolves in the rain.
    const far = viewMul() * (1 - 0.22 * this.weather.rain);
    const lean = this.weather.lean(cam.yaw);
    ctx.save();
    if (this.shake > 0.01 && SETTINGS.shake) {
      const j = this.shake * 9;
      ctx.translate((Math.random() - 0.5) * j, (Math.random() - 0.5) * j);
    }

    // Layer 1 opens. Looking up or down slides the whole set: every cut-out is
    // drawn from HORIZON, so one translate tilts the world without touching a
    // polygon.
    const pitch = pitchPx(cam);
    ctx.save();
    ctx.translate(0, pitch);

    // How much of the sun is clear of the scenery; the flare lives off it.
    const flare = SETTINGS.flare ? this.sunSeen(cam, sky) : 0;
    drawBackdrop(
      ctx,
      cam.yaw,
      sky,
      this.clock,
      flare,
      (c) => this.space.drawDeep(c, cam.yaw, sky, this.clock),
      (c) => this.weather.drawRainbow(c, cam.yaw, sky),
      { drift: this.cloudDrift, cover: this.weather.cover },
    );
    this.weather.drawBolt(ctx, cam.yaw);
    // The floor starts as open water; the state is cut out and laid over it.
    drawFloor(ctx, cam, sky.haze, PAL.sea, PAL.seaAlt);

    const sc = this.scene;
    sc.reset();

    // Beach first, every strip of it, then the county paper on top, so the
    // sand only shows where the land actually ends.
    for (const s of this.shore) {
      if (Math.abs((s.z0 + s.z1) / 2 - cam.z) > 5200) continue;
      fillGroundQuad(ctx, cam, s.x0, s.z0, s.x1, s.z1, PAL.sand);
    }
    for (const l of this.land) {
      if (Math.abs((l.z0 + l.z1) / 2 - cam.z) > 5200) continue;
      fillGroundQuad(ctx, cam, l.x0, l.z0, l.x1, l.z1, l.color);
    }

    // Inland water: the lake, Vice Bay, the bayou, each with its own beach.
    for (const w of WATERS) {
      const cx = w.poly.reduce((a, p) => a + p[0], 0) / w.poly.length;
      const cz = w.poly.reduce((a, p) => a + p[1], 0) / w.poly.length;
      if (Math.abs(cx - cam.x) > 3200 || Math.abs(cz - cam.z) > 3200) continue;
      const rim: [number, number][] = w.poly.map(([x, z]) => [cx + (x - cx) * 1.09, cz + (z - cz) * 1.09]);
      const deep: [number, number][] = w.poly.map(([x, z]) => [cx + (x - cx) * 0.7, cz + (z - cz) * 0.7]);
      fillGroundPoly(ctx, cam, rim, PAL.sand);
      fillGroundPoly(ctx, cam, w.poly, PAL.seaShallow);
      fillGroundPoly(ctx, cam, deep, PAL.seaDeep);
    }

    for (const s of this.stones) {
      if (Math.abs(s.x + s.w / 2 - cam.x) > 2400 || Math.abs(s.z + s.d / 2 - cam.z) > 2400) continue;
      fillGroundQuad(ctx, cam, s.x, s.z, s.x + s.w, s.z + s.d, s.color);
    }
    for (const m of this.marks) {
      if (Math.abs(m.x - cam.x) > 1500 || Math.abs(m.z - cam.z) > 1500) continue;
      fillGroundQuad(ctx, cam, m.x, m.z, m.x + m.w, m.z + m.d, '#e8dfc9');
    }

    // blood soaks into the paper
    for (const b of this.blood) {
      if (Math.abs(b.x - cam.x) > 1400 || Math.abs(b.z - cam.z) > 1400) continue;
      for (let k = 0; k < 3; k++) {
        const ox = Math.sin(b.seed * 1.7 + k * 2.9) * b.r * 0.6;
        const oz = Math.cos(b.seed * 2.3 + k * 4.1) * b.r * 0.6;
        const rr = b.r * (k === 0 ? 1 : 0.5 + 0.18 * k);
        const pts: [number, number][] = [];
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI * 2;
          const m = rr * (0.55 + ((Math.sin(b.seed * 3.3 + i * 2.1 + k) + 1) / 2) * 0.85);
          pts.push([b.x + ox + Math.cos(a) * m, b.z + oz + Math.sin(a) * m]);
        }
        fillGroundPoly(ctx, cam, pts, k === 0 ? '#8e1c22' : '#a3242a');
      }
      for (let i = 0; i < 4; i++) {
        const a = Math.sin(b.seed * 5.7 + i * 3.1) * Math.PI * 2;
        const dd = b.r * (1.2 + ((Math.sin(b.seed + i * 9.7) + 1) / 2) * 0.9);
        const dx = Math.cos(a) * dd;
        const dz = Math.sin(a) * dd;
        fillGroundQuad(ctx, cam, b.x + dx - 3, b.z + dz - 3, b.x + dx + 3, b.z + dz + 3, '#8d1b20');
      }
    }

    // blast scars burnt into the paper
    for (const s of this.scorch) {
      if (Math.abs(s.x - cam.x) > 1000 || Math.abs(s.z - cam.z) > 1000) continue;
      const pts: [number, number][] = [];
      const core: [number, number][] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const rr = s.r * (0.72 + ((Math.sin(s.seed * 2.1 + i * 1.7) + 1) / 2) * 0.4);
        pts.push([s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr]);
        core.push([s.x + Math.cos(a) * s.r * 0.45, s.z + Math.sin(a) * s.r * 0.45]);
      }
      fillGroundPoly(ctx, cam, pts, '#3b352e');
      fillGroundPoly(ctx, cam, core, '#2b2722');
    }

    // foam off the boats: two arms, spreading and fading behind the hull
    for (const w of this.wakes) {
      if (Math.abs(w.x - cam.x) > 900 || Math.abs(w.z - cam.z) > 900) continue;
      const age = w.age / WAKE_LIFE;
      const alpha = 0.62 * (1 - age) * Math.pow(1 - age, 0.6);
      // Each patch slides outward as it ages, which opens the V behind her.
      const out = w.side * (11 + w.age * 30);
      const px = w.x + Math.cos(w.ang) * out;
      const pz = w.z - Math.sin(w.ang) * out;
      const r = 9 + w.age * 14;
      const patch = (radius: number, a: number) => {
        const pts: [number, number][] = [];
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * TAU + hash(w.seed) * TAU;
          const rr = radius * (0.55 + hash(w.seed + i * 3.7) * 0.8);
          pts.push([px + Math.cos(ang) * rr, pz + Math.sin(ang) * rr]);
        }
        fillGroundPoly(ctx, cam, pts, `rgba(240,248,247,${a.toFixed(3)})`);
      };
      patch(r, alpha);
      // Fresh foam is frothy in the middle, then flattens as it spreads out.
      if (w.age < 0.7) patch(r * 0.6, alpha * 0.85);
    }

    // rubber laid down mid-drift
    for (const s of this.skids) {
      if (Math.abs(s.x - cam.x) > 850 || Math.abs(s.z - cam.z) > 850) continue;
      const fx = Math.sin(s.ang);
      const fz = Math.cos(s.ang);
      const rx = Math.cos(s.ang);
      const rz = -Math.sin(s.ang);
      fillGroundPoly(
        ctx,
        cam,
        [
          [s.x - fx * 13 + rx * 3.6, s.z - fz * 13 + rz * 3.6],
          [s.x + fx * 13 + rx * 3.6, s.z + fz * 13 + rz * 3.6],
          [s.x + fx * 13 - rx * 3.6, s.z + fz * 13 - rz * 3.6],
          [s.x - fx * 13 - rx * 3.6, s.z - fz * 13 - rz * 3.6],
        ],
        '#514940',
      );
    }

    // lakes and ponds: a sandy shore ring, then the water sheet
    for (const p of this.ponds) {
      if (Math.abs(p.x - cam.x) > 2800 + p.rx || Math.abs(p.z - cam.z) > 2800 + p.rz) continue;
      const shore: [number, number][] = [];
      const water: [number, number][] = [];
      const N = 24;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        shore.push([p.x + Math.cos(a) * p.rx * 1.16, p.z + Math.sin(a) * p.rz * 1.16]);
        water.push([p.x + Math.cos(a) * p.rx, p.z + Math.sin(a) * p.rz]);
      }
      fillGroundPoly(ctx, cam, shore, '#d9cfae');
      fillGroundPoly(ctx, cam, water, '#5f9bb0');
      const deep: [number, number][] = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        deep.push([p.x + Math.cos(a) * p.rx * 0.7, p.z + Math.sin(a) * p.rz * 0.7]);
      }
      fillGroundPoly(ctx, cam, deep, '#4d879c');
    }

    // Flecks on the sheet, under the shadows and every cut-out standing on it.
    // Water and the ponds keep their own painted surfaces.
    drawFloorFlecks(ctx, cam, (x, z) => {
      if (waterAt(x, z)) return true;
      for (const p of this.ponds) {
        const dx = (x - p.x) / p.rx;
        const dz = (z - p.z) / p.rz;
        if (dx * dx + dz * dz < 0.95) return true;
      }
      return false;
    });

    if (SETTINGS.shadows || SETTINGS.rt) this.castPaper(ctx, cam, sky);

    for (const b of this.buildings) {
      const p = projectAt(cam, b.x, b.z, 0);
      if (!p || p.dz > 2000 * far) continue;
      if (p.x < -520 || p.x > VIEW_W + 520) continue;
      const jx = (hash(this.tick * 4.3 + b.seed * 7.7) - 0.5) * 2 * REG_JITTER;
      const side = viewSide(cam.x, cam.z, b.x, b.z, b.face);
      // mirror the left flank so the two ends of a building read differently
      const flip = side === 3 ? -1 : 1;
      sc.add(p.dz, (c) => {
        c.save();
        c.translate(p.x + jx, p.y);
        c.scale(p.s * flip, p.s);
        if (b.tall) drawBuilding(c, b.seed, b.w, b.h, b.color, side, sky.lights);
        else drawHouse(c, b.seed, b.w, b.h, b.color, side, sky.lights);
        // A shop cuts its own front onto the ground floor, sign and all, so the
        // street tells you which building is worth walking up to.
        if (b.shop) drawShopFront(c, b.shop, b.w, b.seed, sky.lights);
        c.restore();
      });
    }

    for (const t of this.tufts) {
      const p = projectAt(cam, t.x, t.z, 0);
      if (!p || p.dz > 1250 * far) continue;
      if (p.x < -140 || p.x > VIEW_W + 140) continue;
      const jx = (hash(this.tick * 5.7 + t.seed * 13.1) - 0.5) * 2.4;
      sc.add(p.dz, (c) => {
        c.save();
        c.translate(p.x + jx, p.y);
        c.scale(p.s * t.s, p.s * t.s);
        drawTuft(c, t.seed);
        c.restore();
      });
    }

    for (const prop of this.props) {
      const p = projectAt(cam, prop.x, prop.z, 0);
      if (!p || p.dz > 1450 * far) continue;
      if (p.x < -340 || p.x > VIEW_W + 340) continue;
      const jx = (hash(this.tick * 4.3 + prop.seed * 7.7) - 0.5) * 2 * REG_JITTER;
      const side = viewSide(cam.x, cam.z, prop.x, prop.z, hash(prop.seed * 3.7) * TAU);
      // Foliage is a flat paper disc, so it thins out when you look along its edge.
      const foliage = prop.kind === 'tree' || prop.kind === 'palm' || prop.kind === 'bush';
      const squash = foliage && side !== 0 && side !== 2 ? 0.72 : 1;
      const flip = side === 3 && prop.kind !== 'sign' && prop.kind !== 'signal' ? -1 : 1;
      const ps = prop.seed + side * 31;
      // Palms and trees bend with the squall, each at its own pace.
      const sway = Math.sin(this.clock * 1.6 + prop.seed * 0.7);
      const bend = (lean * 0.13 + sway * (0.012 + 0.05 * Math.abs(lean))) * flip;
      sc.add(p.dz, (c) => {
        c.save();
        c.translate(p.x + jx, p.y);
        c.scale(p.s * squash * flip, p.s);
        if (prop.kind === 'tree') drawTree(c, ps, bend);
        else if (prop.kind === 'palm') drawPalm(c, ps, bend);
        else if (prop.kind === 'bush') drawBush(c, ps);
        else if (prop.kind === 'crate') drawCrate(c, ps);
        else if (prop.kind === 'rock') drawRock(c, ps);
        else if (prop.kind === 'lamp') drawLamp(c, ps, sky.lights);
        else if (prop.kind === 'signal') {
          const st = lightState(nearestRoad(prop.x), nearestRoad(prop.z), this.clock, prop.axis ?? 0);
          drawSignal(c, ps, st);
        } else drawSign(c, prop.seed);
        c.restore();
      });
    }

    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      const p = projectAt(cam, d.x, d.z, d.y);
      if (!p || p.dz > 1200) continue;
      sc.add(p.dz, (c) => {
        c.save();
        c.globalAlpha = Math.min(1, d.life * 1.6);
        c.translate(p.x, p.y);
        c.rotate(d.rot);
        c.scale(p.s * d.size, p.s * d.size * (d.settled ? 0.4 : 1));
        drawLoosePart(c, d.kind, d.look, i);
        c.restore();
      });
    }

    // people the cars have thrown down the road
    for (const r of this.ragdolls) {
      const p = projectAt(cam, r.x, r.z, r.y);
      if (!p || p.dz > 1300) continue;
      sc.add(p.dz, (c) => {
        c.save();
        c.globalAlpha = Math.min(1, r.life * 1.6);
        c.translate(p.x, p.y);
        c.rotate(r.rot);
        c.scale(p.s * r.size, p.s * r.size);
        drawEnemy(
          c,
          { look: r.look, walk: 0, headAng: 0, legs: 0, state: 'recover', hpFrac: 0, size: r.size, night: sky.night },
          null,
        );
        c.restore();
      });
    }

    // the rounds that buried themselves in a wall
    for (const h of this.holes) {
      if (Math.abs(h.x - cam.x) > 1000 || Math.abs(h.z - cam.z) > 1000) continue;
      const hp = projectAt(cam, h.x, h.z, h.h);
      if (!hp || hp.dz > 900) continue;
      sc.add(hp.dz, (c) => {
        // It pops in over a frame or two, the way a fresh tear in paper would.
        const pop = Math.min(1, h.age * 16);
        c.save();
        c.translate(hp.x, hp.y);
        c.scale(hp.s, hp.s);
        // Pale torn rim first, then the dark of the wall showing through.
        paperEllipse(c, 0, 0.9, 3.0 * pop, 2.5 * pop, 'rgba(255,250,238,0.55)', h.seed, 0.7, 9, {
          shadow: 0,
          stroke: null,
        });
        paperEllipse(c, 0, 0, 1.9 * pop, 1.7 * pop, '#241f1b', h.seed + 3, 0.5, 9, {
          shadow: 0,
          stroke: null,
        });
        c.restore();
      });
    }

    // smoke: off the tyres, and off whatever is on fire
    for (const p of this.puffs) {
      const pp = projectAt(cam, p.x, p.z, p.y);
      if (!pp || pp.dz > 1000) continue;
      sc.add(pp.dz, (c) => {
        c.save();
        c.globalAlpha = Math.max(0, Math.min(1, p.life)) * (p.blood ? 0.9 : 0.6);
        c.translate(pp.x, pp.y);
        c.scale(pp.s, pp.s);
        paperEllipse(c, 0, 0, p.r, p.r * 0.78, p.blood ? '#8f1d23' : p.dark ? '#57504a' : '#ded6c6', p.seed, 1.4, 12, {
          shadow: 0,
          stroke: null,
        });
        c.restore();
      });
    }

    // the gold marker for whatever job is live
    if (this.mission && goal) {
      const mp = projectAt(cam, goal.x, goal.z, 0);
      if (mp && mp.dz > 30 && mp.x > -300 && mp.x < VIEW_W + 300) {
        sc.add(mp.dz, (c) => {
          c.save();
          c.translate(mp.x, mp.y);
          c.scale(mp.s, mp.s);
          drawObjective(c, this.mission!.title, this.clock);
          c.restore();
        });
      }
    }

    for (const l of this.loot) {
      if (Math.abs(l.x - cam.x) > 1200 * far || Math.abs(l.z - cam.z) > 1200 * far) continue;
      const lp = projectAt(cam, l.x, l.z, 0);
      if (!lp || lp.dz > 1000 * far) continue;
      if (lp.x < -200 || lp.x > VIEW_W + 200) continue;
      const ld = ITEMS[l.def];
      sc.add(lp.dz, (c) => {
        c.save();
        c.translate(lp.x, lp.y);
        c.scale(lp.s, lp.s);
        drawLootCard(c, ld, l.seed);
        c.restore();
      });
    }

    for (const v of this.vehicles) {
      if (Math.abs(v.x - cam.x) > 1700 * far || Math.abs(v.z - cam.z) > 1700 * far) continue;
      const p = projectAt(cam, v.x, v.z, 0);
      if (!p || p.dz > 1500 * far) continue;
      if (p.x < -400 || p.x > VIEW_W + 400) continue;
      const hx = Math.sin(v.yaw);
      const hz = Math.cos(v.yaw);
      const vx = cam.x - v.x;
      const vz = cam.z - v.z;
      const l = Math.hypot(vx, vz) || 1;
      const dot = (hx * vx + hz * vz) / l;
      const view: 'front' | 'rear' | 'side' = dot > 0.55 ? 'front' : dot < -0.55 ? 'rear' : 'side';
      const flip = hx * Math.cos(cam.yaw) - hz * Math.sin(cam.yaw) < 0;
      sc.add(p.dz, (c) => {
        c.save();
        c.translate(p.x, p.y);
        c.scale(p.s, p.s);
        drawVehicle(c, v.color, v.kind, v.seed, view, flip, v.wrecked ? 1 : 1 - v.hp / 100, this.clock);
        c.restore();
      });
    }

    // Your own cutout. It joins the scene at its own depth, so walking behind a
    // tower hides you exactly the way it hides everybody else.
    if (this.third && !this.driving && !this.talkNpc) {
      const p = projectAt(cam, this.cam.x, this.cam.z, 0);
      if (p) {
        const side = viewSide(cam.x, cam.z, this.cam.x, this.cam.z, this.pFace);
        const jx = (hash(this.tick * 4.9 + 2.3) - 0.5) * 2 * REG_JITTER;
        const air = Math.min(1, this.hopY / HOP_PEAK);
        // Swimming, her body is under the sheet: she is drawn sunk so her
        // shoulders ride the waterline, and clipped to the part above it.
        const sink = 34 * this.swim;
        sc.add(p.dz, (c) => {
          c.save();
          if (sink > 1) {
            // A pale ring of disturbed water where she went in.
            c.globalAlpha = 0.55;
            paperEllipse(c, p.x, p.y, 74 * p.s, 20 * p.s, '#dceff3', 990, 1.2, 18, {
              shadow: 0,
              stroke: null,
            });
            c.globalAlpha = 1;
            c.beginPath();
            c.rect(-400, -800, VIEW_W + 800, p.y + 800);
            c.clip();
          }
          c.translate(p.x + jx, p.y + sink * p.s);
          // A crouched doll squashes down instead of shrinking all over.
          c.scale(p.s, p.s * (1 - 0.26 * this.crouch));
          drawEnemy(
            c,
            {
              look: this.look,
              walk: this.pWalk,
              headAng: Math.sin(this.bob * 1.7) * 0.06,
              legs: this.pLegs,
              state: 'chase',
              hpFrac: 1,
              size: 1,
              air,
              gait: this.pGait,
              night: sky.night,
            },
            null,
            side >= 2,
          );
          // The hip gun rides with the body it is held by, but it stays stowed
          // in the water, where both hands are busy.
          if (this.swim < 0.5) {
            c.translate(0, -air * AIR_LIFT);
            drawHeldGun(c, this.loadout.current.color, side >= 2);
          }
          c.restore();
        });
      }
    }

    for (const n of this.npcs) {
      const p = projectAt(cam, n.x, n.z, 0);
      if (!p || p.dz > 1600) continue;
      if (p.x < -420 || p.x > VIEW_W + 420) continue;
      const side = viewSide(cam.x, cam.z, n.x, n.z, n.face);
      sc.add(p.dz, (c) => {
        c.save();
        c.translate(p.x, p.y);
        c.scale(p.s, p.s);
        drawEnemy(
          c,
          {
            look: n.def.look,
            walk: this.clock * 0.6 + n.seed,
            headAng: Math.sin(this.clock * 1.4 + n.seed) * 0.07,
            legs: 0,
            state: 'chase',
            hpFrac: 1,
            size: 1,
            night: sky.night,
          },
          null,
          side >= 2,
        );
        c.restore();
      });
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const p = projectAt(cam, e.x, e.z, 0);
      if (!p || p.dz > 1500) continue;
      if (p.x < -420 || p.x > VIEW_W + 420) continue;
      const jx = (hash(this.tick * 3.7 + i * 11.3) - 0.5) * 2 * REG_JITTER;
      const side = viewSide(cam.x, cam.z, e.x, e.z, e.face);
      sc.add(p.dz, (c) => {
        c.save();
        c.translate(p.x + jx, p.y);
        c.scale(p.s * e.size, p.s * e.size);
        drawEnemy(
          c,
          {
            look: e.look,
            walk: e.walk,
            headAng: e.headAng,
            legs: e.legs,
            state: e.state,
            hpFrac: e.hp / e.maxHp,
            size: e.size,
            night: sky.night,
          },
          e.flash > 0.3 ? PAL.paper : null,
          side >= 2,
        );
        c.restore();
      });
    }

    sc.render(ctx);

    // One coloured gel over the whole set, the way a paper theatre is lit. It
    // goes on after the world so every cutout is darkened by the same light.
    const gelA = sky.gelA * (this.flashlightOn ? 0.55 : 1);
    if (gelA > 0.002) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = gelA;
      ctx.fillStyle = sky.gel;
      fillPitched(ctx);
      ctx.restore();
    }

    // A torch in the hand, if the phone put one there.
    if (this.flashlightOn && sky.night > 0.15) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.lightPool(ctx, cam, cam.x + Math.sin(cam.yaw) * 120, cam.z + Math.cos(cam.yaw) * 120, 210, 255, 236, 186, 0.09 * sky.night);
      ctx.restore();
    }

    // A muzzle flash throws a short warm light on the paper ahead of you: a
    // wide spill and a hot core near the feet, both fading out on the floor.
    if (this.flash > 0.01) {
      const k = this.flash * (0.35 + 0.65 * sky.night);
      const fx = Math.sin(cam.yaw);
      const fz = Math.cos(cam.yaw);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.lightPool(ctx, cam, cam.x + fx * 175, cam.z + fz * 175, 300, 255, 198, 128, 0.14 * k);
      this.lightPool(ctx, cam, cam.x + fx * 115, cam.z + fz * 115, 135, 255, 228, 172, 0.24 * k);
      ctx.restore();
    }

    // Then the light sources, added back on top of the gel.
    if (sky.lights > 0.03) this.nightLights(ctx, cam, sky);
    this.burnFx(ctx, cam, sky);

    for (const n of this.npcs) {
      const p = projectAt(cam, n.x, n.z, 138);
      if (!p || p.dz > 420) continue;
      if (p.x < -200 || p.x > VIEW_W + 200) continue;
      drawNameTag(ctx, n.def.name, p.x, p.y);
    }

    // Layer 1 closes. Everything below is taped to the glass and must not take
    // the slide, or a cut-out would drag the gun and the reticle with it.
    ctx.restore();

    // The inside of the car is a cutout taped over the lens, like the gun: in
    // front of the gel so the dash keeps its own colours at midnight.
    if (this.driving && !this.third && this.driving.kind !== 'boat') {
      drawCockpit(ctx, this.cockpitState(this.driving));
    }

          // The screens that are not the run — the title card, a death — still get
      // the same glow over the same world, so the film does not switch looks
      // the moment the game starts.
      if (SETTINGS.hdr && this.mode !== 'playing' && this.mode !== 'paused') this.hdr.apply(ctx, dt, this.hour);

      if ((this.mode === 'playing' || this.mode === 'paused') && !this.talkNpc) {
      if (!this.driving && !this.third && this.swim <= 0.5) {
        const gun: GunState = {
          swayX: this.swayX,
          swayY: this.swayY,
          recoil: this.recoil,
          flash: this.flash,
          bob: Math.sin(this.bob) * 3.4,
          reload: this.reloadT > 0 ? 1 - this.reloadT / RELOAD_TIME : 0,
          shirt: this.look.shirt,
          kind: this.loadout.current.id,
          tone: this.loadout.current.color,
        };
        drawGun(ctx, gun);
      } else if (!this.driving && !this.third) {
        // In the water the gun is stowed: the cut-out on the lens is your own
        // two arms, and the sea sheeted over them.
        drawSwim(ctx, {
          stroke: this.stroke,
          dive: this.dive,
          breath: this.breath,
          skin: this.look.skin,
          shirt: this.look.shirt,
          time: this.clock,
        });
      }
      // In third person the doll sits under the centre line, so the reticle is
      // lifted to hang just above its head instead of across its face.
      if (!this.driving && this.swim <= 0.5)
        drawCrosshair(ctx, VIEW_W / 2, HORIZON + (this.third ? 30 : 0), this.hot);

      // Low health closes the edges in, quietly.
      if (this.health <= 30) {
        const a = 0.16 + Math.sin(this.clock * 4.2) * 0.06;
        const low = ctx.createRadialGradient(
          VIEW_W / 2,
          VIEW_H / 2,
          VIEW_H * 0.28,
          VIEW_W / 2,
          VIEW_H / 2,
          VIEW_H * 0.82,
        );
        low.addColorStop(0, 'rgba(120,16,14,0)');
        low.addColorStop(1, `rgba(120,16,14,${a.toFixed(3)})`);
        ctx.fillStyle = low;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      }

      // The handset rings in the corner instead of taking over the screen.
      if (this.incoming && !this.phoneOpen && !this.mapOpen) this.drawRingChip(ctx);

      // Layer 3 opens: the flare and the squall belong to the sky, so they ride
      // the same slide even though they pass in front of the gun.
      ctx.save();
      ctx.translate(0, pitch);

      // Flare ghosts ride over the finished picture, sitting under the HUD.
      if (flare > 0.02) drawFlareOverlay(ctx, cam.yaw, sky, flare);

      // The squall comes over the top of the world and under the HUD.
      this.weather.draw(ctx, cam);
      // Layer 3 closes; layer 4 below is paper on top of the picture.
      ctx.restore();

      // HDR goes over the world and under the HUD: the glow belongs to the
      // sun and the muzzle flash, not to the numbers taped to the lens.
      if (SETTINGS.hdr) this.hdr.apply(ctx, dt, this.hour);

      drawHud(ctx, {
        health: this.health,
        ammo: this.ammo,
        maxAmmo: this.maxAmmo,
        heat: this.heat,
        reload: this.reloadT > 0 ? 1 : 0,
        driving: !!this.driving,
        phone: this.phoneOpen,
        crouched: this.crouch > 0.5,
        wave: this.run === 'wave' ? this.wave : 0,
        waveLeft: this.enemies.length,
        waveTotal: this.waveTotal,
      });

      // In the cockpit the dashboard already carries the speed and the body,
      // so the HUD card only belongs in the chase camera.
      if (this.driving && (this.third || this.driving.kind === 'boat')) {
        const car = this.driving;
        const ground = Math.hypot(car.vx, car.vz);
        const mph = Math.round(ground / 9);
        const sx = VIEW_W - 214;
        const sy = VIEW_H - 104;
        plate(ctx, sx, sy, 190, 82, 940, 0.86);
        paperText(ctx, String(mph), sx + 16, sy + 40, 30, PAL.black, { shadow: 0, stroke: null });
        paperText(ctx, 'MPH', sx + 174, sy + 40, 11, PAL.kraftDark, {
          align: 'right',
          shadow: 0,
          stroke: null,
        });
        const frac = car.hp / 100;
        paperRect(ctx, sx + 16, sy + 50, 158, 5, 'rgba(43,39,36,0.2)', 941, 0.2, { shadow: 0, stroke: null });
        if (frac > 0.01) {
          paperRect(
            ctx,
            sx + 16,
            sy + 50,
            158 * frac,
            5,
            frac > 0.5 ? '#5b8546' : frac > 0.25 ? PAL.mustard : PAL.red,
            942,
            0.2,
            { shadow: 0, stroke: null },
          );
        }
        const brake = car.kind === 'boat' ? 'SPACE  BRAKE' : 'SPACE  HANDBRAKE';
        paperText(ctx, brake, sx + 16, sy + 73, 9, PAL.ink, {
          shadow: 0,
          stroke: null,
        });
        if (car.kind !== 'boat' && Math.abs(car.slip) > 0.3 && ground > 110) {
          plate(ctx, sx, sy - 34, 84, 26, 944, 0.9, PAL.mustard);
          paperText(ctx, 'DRIFT', sx + 42, sy - 16, 12, PAL.black, {
            align: 'center',
            shadow: 0,
            stroke: null,
          });
        }
      }

      if (SETTINGS.minimap) {
        const blips: { x: number; z: number; cop: boolean; gold?: boolean }[] = this.enemies.map((e) => ({
          x: e.x,
          z: e.z,
          cop: e.kind === 'cop',
        }));
        if (goal) blips.push({ x: goal.x, z: goal.z, cop: false, gold: true });
        drawMinimap(ctx, 24, 22, 190, { x: cam.x, z: cam.z, yaw: cam.yaw }, blips);
      }
      // District name tucked onto the bottom edge of the map.
      ctx.save();
      ctx.globalAlpha = 0.8;
      paperRect(ctx, 24, 192, 190, 24, '#1b1712', 905, 0.6, { shadow: 0.16, stroke: null });
      ctx.restore();
      paperText(ctx, this.districtName, 34, 209, 10, PAL.cream, { shadow: 0, stroke: null });

      if (this.mission && goal) {
        const left = Math.max(0, Math.ceil(this.mission.left));
        const d = Math.round(Math.hypot(goal.x - cam.x, goal.z - cam.z));
        const frac = Math.max(0, Math.min(1, this.mission.left / this.mission.limit));
        const label = `${this.mission.title}   ·   ${d}M   ·   ${left}S`;
        ctx.save();
        ctx.font = '900 11px "Arial Black", "Arial Bold", Impact, sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.restore();
        const bw = Math.max(260, tw + 76);
        const bx = VIEW_W / 2 - bw / 2;
        plate(ctx, bx, 22, bw, 36, 921, 0.9);
        paperRect(ctx, bx + 12, 30, 8, 8, PAL.mustard, 922, 0.3, { shadow: 0, edge: 1 });
        paperText(ctx, label, bx + bw / 2 + 6, 45, 11, PAL.black, {
          align: 'center',
          shadow: 0,
          stroke: null,
        });
        paperRect(ctx, bx + 14, 50, bw - 28, 3, 'rgba(43,39,36,0.18)', 923, 0.2, { shadow: 0, stroke: null });
        paperRect(ctx, bx + 14, 50, Math.max(2, (bw - 28) * frac), 3, PAL.mustard, 924, 0.2, {
          shadow: 0,
          stroke: null,
        });
      }

      if (this.hintT > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.hintT / 2);
        const hint = this.driving
          ? 'P  PHONE      V  CHASE CAM      M  MAP'
          : this.swim > 0.5
            ? 'P  PHONE      V  VIEW      M  MAP      HOLD  SPACE  DIVE      LET  GO  SURFACE'
            : 'P  PHONE      V  VIEW      TAB  WHEEL      M  MAP      SPACE  JUMP      CTRL  CROUCH';
        plate(ctx, 26, VIEW_H - 46, hint.length * 7.1 + 26, 24, 930, 0.5);
        paperText(ctx, hint, 39, VIEW_H - 29, 10, PAL.black, { shadow: 0, stroke: null });
        ctx.restore();
      }

      // Money and the time, top right, the way an open-world HUD keeps them.
      // The phone sits in that corner, so the whole stack steps aside for it.
      const rEdge = VIEW_W - 24;
      const px0 = VIEW_W - 236;
      if (!this.phoneOpen) {
        plate(ctx, px0, 22, 212, 44, 907, 0.9);
        paperRect(ctx, px0 + 12, 34, 20, 14, '#5b8546', 908, 0.4, { shadow: 0, edge: 1.1 });
        paperRect(ctx, px0 + 16, 38, 12, 4, PAL.cream, 909, 0.2, { shadow: 0, stroke: null });

        // The payout is written inside the wallet card, left of the new total, so
        // it is legible over sky, road or burning wreck without its own furniture.
        const cashTxt = formatMoney(this.cash);
        const gain = `+${formatMoney(this.cashDelta)}`;
        const flashing = this.cashFlash > 0;
        paperText(ctx, cashTxt, rEdge - 12, 54, 24, flashing ? '#3f6b34' : PAL.black, {
          align: 'right',
          shadow: 0,
          stroke: null,
        });
        if (flashing) {
          ctx.save();
          ctx.font = '900 24px "Arial Black", "Arial Bold", Impact, sans-serif';
          const cashW = ctx.measureText(cashTxt).width;
          ctx.font = '900 15px "Arial Black", "Arial Bold", Impact, sans-serif';
          const gainW = ctx.measureText(gain).width;
          ctx.restore();
          const gx = Math.max(px0 + 46, rEdge - 12 - cashW - 10 - gainW) + gainW;
          ctx.save();
          ctx.globalAlpha = Math.min(1, this.cashFlash);
          paperText(ctx, gain, Math.min(gx, rEdge - 12 - cashW - 10), 52, 15, '#3f6b34', {
            align: 'right',
            shadow: 0,
            stroke: null,
          });
          ctx.restore();
        }

        const hh = Math.floor(this.hour);
        const mm = Math.floor((this.hour - hh) * 60);
        const stamp = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        plate(ctx, px0, 72, 212, 30, 910, 0.82);
        if (sky.night > 0.5) {
          paperEllipse(ctx, px0 + 22, 87, 8, 8, PAL.cream, 911, 0.4, 12, { shadow: 0, edge: 1 });
          paperEllipse(ctx, px0 + 26, 84, 7, 7, PAL.kraftDark, 912, 0.4, 12, { shadow: 0, stroke: null });
        } else {
          paperEllipse(ctx, px0 + 22, 87, 8, 8, '#e8b23c', 911, 0.4, 12, { shadow: 0, edge: 1 });
        }
        paperText(ctx, stamp, rEdge - 12, 94, 16, PAL.black, { align: 'right', shadow: 0, stroke: null });
      }

      if (this.bannerT > 0 && !this.phoneOpen) drawBanner(ctx, this.bannerText, this.bannerT);

      let prompt = '';
      if (this.driving) {
        prompt = 'GET OUT';
      } else {
        const npcNear = this.nearestNpc();
        const shopNear = this.nearestShop();
        if (shopNear?.shop) {
          prompt = `ENTER  ${SHOPS[shopNear.shop].sign}`;
        } else if (npcNear) {
          prompt = `TALK TO  ${npcNear.def.name}`;
        } else {
          const veh = this.nearestVehicle();
          if (veh && this.canBoard(veh)) {
            prompt = veh.kind === 'boat' ? 'BOARD' : 'DRIVE';
          } else {
            const near = this.nearestLoot();
            if (near) prompt = `TAKE  ${ITEMS[near.def].name}`;
          }
        }
      }
      if (prompt && !this.wheelOpen) {
        ctx.save();
        ctx.font = '900 13px "Arial Black", "Arial Bold", Impact, sans-serif';
        const tw = ctx.measureText(prompt).width;
        ctx.restore();
        const w = 60 + tw;
        const px = VIEW_W / 2 - w / 2;
        // In the cockpit, lift the chip off the steering wheel onto the dash.
        const py = this.driving && !this.third && this.driving.kind !== 'boat' ? 546 : VIEW_H - 122;
        plate(ctx, px, py, w, 38, 920, 0.9);
        paperRect(ctx, px + 10, py + 8, 22, 22, PAL.black, 921, 0.4, { shadow: 0, edge: 1 });
        paperText(ctx, 'E', px + 21, py + 25, 12, PAL.cream, { align: 'center', shadow: 0, stroke: null });
        paperText(ctx, prompt, px + 44, py + 25, 13, PAL.black, { shadow: 0, stroke: null });
      }
    }

    if (this.mode === 'title') {
      const offer = this.resumable;
      drawTitle(
        ctx,
        this.clock,
        {
          bestWave: CAREER.bestWave,
          bestScore: CAREER.bestScore,
          bodies: CAREER.bodies,
          guns: CAREER.guns.length,
        },
        offer
          ? { wave: offer.wave, open: offer.loop === 'open', score: offer.score, cash: offer.cash }
          : undefined,
      );
    }
    if (this.mode === 'customize') {
      const st: CustomizeState = {
        look: this.look,
        sel: this.sel,
        row: this.row,
        run: this.run,
      };
      drawCustomize(ctx, st, this.clock);
    }
    if (this.mode === 'paused') {
      if (this.settingsOpen) drawOptions(ctx, this.optPage, this.optRow, this.mouseX, this.mouseY);
      else drawPauseMenu(ctx, this.menuSel, this.mouseX, this.mouseY, this.score, this.kills);
    }
    if (this.mode === 'over') {
      drawDeath(ctx, {
        t: this.deathT,
        score: this.score,
        bodies: this.kills,
        bill: this.medBill,
        place: this.districtName,
        career: { bestScore: CAREER.bestScore, bestWave: CAREER.bestWave },
      });
    }
    if (this.talkNpc) drawDialogue(ctx, this.talkNpc, this.talkLine);
    if (this.phoneOpen) drawPhone(ctx, this.phoneView(), this.clock);
    if (this.mapOpen) drawMapScreen(ctx, this.mapView());

    ctx.restore();

    // Construction paper laid over the whole sheet, last of all, so every
    // screen touches the same stock. Full-screen panels get a lighter pass so
    // their small type stays readable.
    const uiOpen =
      this.mode !== 'playing' || this.phoneOpen || this.mapOpen || this.wheelOpen || !!this.talkNpc;
    if (SETTINGS.grain) drawPaperTexture(ctx, sky.night, uiOpen);

    // The weapon wheel sits over everything: the live frame goes soft behind it
    // and the ring stays crisp, so it reads as a paused reel rather than a menu.
    if (this.wheelT > 0.01) {
      ctx.save();
      // The filter works in backing-store pixels, so the radius follows the
      // render scale and the defocus looks the same at every resolution.
      const blurPx = 7 * this.wheelT * (ctx.canvas.width / VIEW_W);
      ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
      ctx.drawImage(ctx.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height, 0, 0, VIEW_W, VIEW_H);
      ctx.restore();
      drawWeaponWheel(ctx, {
        slots: this.loadout.slots,
        sel: this.wheelSel,
        equipped: this.loadout.sel,
        open: this.wheelT,
        time: this.clock,
      });
    }
  }

}
