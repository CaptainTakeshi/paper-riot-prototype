import { hash } from './paper';

export type EnemyKind = 'walker' | 'runner' | 'bruiser' | 'civilian' | 'cop';

export interface Look {
  skin: string;
  skinDark: string;
  hair: string;
  shirt: string;
  pants: string;
  hairStyle: number;
}

export const LOOKS: Record<EnemyKind, Look> = {
  walker: { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#5b3c2a', shirt: '#c8493d', pants: '#3d4e69', hairStyle: 1 },
  runner: { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#2b2724', shirt: '#3f80b2', pants: '#2b2724', hairStyle: 2 },
  bruiser: { skin: '#cf9a6b', skinDark: '#b07f52', hair: '#8a5b3a', shirt: '#e0ad3c', pants: '#4a4237', hairStyle: 3 },
  civilian: { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#2b2724', shirt: '#7fa8c9', pants: '#4a4237', hairStyle: 3 },
  cop: { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#2b2724', shirt: '#2f5d86', pants: '#2b2724', hairStyle: 1 },
};

// A few civilian outfits so the street does not look cloned.
export const CIV_LOOKS: Look[] = [
  // the reference sheet, walking around Sweatport: curls in the pink set, and
  // the lad in the balaclava and track gear
  { skin: '#6b4433', skinDark: '#553528', hair: '#1f1a1b', shirt: '#f2ebdc', pants: '#3d5a7a', hairStyle: 4 },
  { skin: '#d9a184', skinDark: '#bd8468', hair: '#2a2d33', shirt: '#23252b', pants: '#6b4b3f', hairStyle: 5 },
  { skin: '#c98d63', skinDark: '#ab7350', hair: '#8a5b3a', shirt: '#d9d3c5', pants: '#5b6e4a', hairStyle: 0 },
  { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#5b3c2a', shirt: '#6b4b8a', pants: '#2b2724', hairStyle: 1 },
];

export interface Enemy {
  kind: EnemyKind;
  look: Look;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  size: number;
  dmg: number;
  walk: number;
  /** Leg pose, advanced on threes so the limbs pop slower than the body. */
  legs: number;
  step: number;
  headAng: number;
  headVel: number;
  state: 'chase' | 'windup' | 'recover';
  timer: number;
  flash: number;
  /** Civilians wander and bolt; cops come for you. */
  ai: 'chase' | 'wander' | 'flee';
  tx: number;
  tz: number;
  /** Which way they are looking, so chasers show a face and fleers a back. */
  face: number;
  /** What the cop is carrying. Armed cops hold a firing line instead of rushing. */
  gun: string | null;
  /** Set by the game each frame: is there a clear run to the player? */
  los: boolean;
}

const STATS: Record<EnemyKind, { hp: number; speed: number; radius: number; size: number; dmg: number }> = {
  walker: { hp: 60, speed: 62, radius: 22, size: 1, dmg: 9 },
  runner: { hp: 40, speed: 108, radius: 19, size: 0.85, dmg: 7 },
  bruiser: { hp: 150, speed: 42, radius: 28, size: 1.35, dmg: 18 },
  civilian: { hp: 40, speed: 44, radius: 20, size: 1, dmg: 0 },
  cop: { hp: 80, speed: 88, radius: 22, size: 1.05, dmg: 11 },
};

export function makeEnemy(kind: EnemyKind, x: number, z: number): Enemy {
  const s = STATS[kind];
  return {
    kind,
    look: LOOKS[kind],
    x,
    z,
    hp: s.hp,
    maxHp: s.hp,
    speed: s.speed,
    radius: s.radius,
    size: s.size,
    dmg: s.dmg,
    walk: Math.random() * 10,
    legs: Math.random() * 10,
    step: 0,
    headAng: 0,
    headVel: 0,
    state: 'chase',
    timer: 0,
    flash: 0,
    ai: kind === 'civilian' ? 'wander' : 'chase',
    tx: x,
    tz: z,
    face: 0,
    gun: null,
    los: true,
  };
}

/** Returns true on the frame the enemy lands an attack. */
export function updateEnemy(e: Enemy, px: number, pz: number, dt: number, tick: number): boolean {
  const dx = px - e.x;
  const dz = pz - e.z;
  const dist = Math.hypot(dx, dz) || 1;

  // Chasers look at you, fleers look away, wanderers look where they are going.
  if (e.ai === 'wander') {
    if (dist < 240) e.face = Math.atan2(-dx, -dz);
    else if (Math.hypot(e.tx - e.x, e.tz - e.z) > 1) e.face = Math.atan2(e.tx - e.x, e.tz - e.z);
  } else {
    e.face = Math.atan2(dx, dz);
  }

  e.walk += dt * (e.speed / 26);
  e.flash = Math.max(0, e.flash - dt * 4.5);

  // Limbs move on threes and sometimes hold a pose, so the legs pop at roughly a
  // third of the body rate. That mismatch is how hand-shot cutouts really move.
  if (tick % 3 === 0 && hash(tick * 0.917 + 5.3) > 0.17) {
    e.legs += dt * 3 * (e.speed / 26);
  }

  // The flappy head is a paper piece on a spring: it sways while walking,
  // flaps hard on each footfall, and snaps back after a hit.
  const target = Math.sin(e.walk * 1.7) * 0.07 + (e.state === 'windup' ? -0.3 : 0);
  e.headVel += (target - e.headAng) * 150 * dt;
  e.headVel *= 1 - Math.min(1, 7 * dt);
  e.headAng += e.headVel * dt;
  e.headAng = Math.max(-0.75, Math.min(0.75, e.headAng));

  const st = Math.floor(e.walk / 1.9);
  if (st !== e.step) {
    e.step = st;
    e.headVel += 3.4;
  }

  if (e.ai === 'wander') {
    // Civilians drift around and bolt when you get close.
    const dpx = px - e.x;
    const dpz = pz - e.z;
    const pd = Math.hypot(dpx, dpz) || 1;
    if (pd < 240) {
      e.x -= (dpx / pd) * e.speed * dt * 1.6;
      e.z -= (dpz / pd) * e.speed * dt * 1.6;
      e.legs += dt * 3 * (e.speed / 26);
      return false;
    }
    const tdx = e.tx - e.x;
    const tdz = e.tz - e.z;
    const td = Math.hypot(tdx, tdz);
    if (td < 40) {
      e.tx = e.x + (Math.random() - 0.5) * 1000;
      e.tz = e.z + (Math.random() - 0.5) * 1000;
    } else {
      e.x += (tdx / td) * e.speed * dt;
      e.z += (tdz / td) * e.speed * dt;
    }
    return false;
  }

  // Armed cops do not close the way the crowd does. They want a firing line:
  // walk in if they are out of range, back off if you crowd them, and shoot
  // from the gap. Corner one and the rifle becomes a club.
  const gun = e.gun;
  const hold = gun === 'rifle' ? 560 : gun === 'double' ? 330 : 410;

  if (e.state === 'chase') {
    // No clear shot means no firing line: they come around to find one.
    if (gun && e.los && dist > 110) {
      if (dist > hold + 80) {
        e.x += (dx / dist) * e.speed * dt;
        e.z += (dz / dist) * e.speed * dt;
      } else if (dist < hold - 80) {
        e.x -= (dx / dist) * e.speed * dt * 0.7;
        e.z -= (dz / dist) * e.speed * dt * 0.7;
      } else {
        e.state = 'windup';
        e.timer = gun === 'rifle' ? 0.45 : 0.6;
        e.headVel -= 5;
      }
    } else if (dist > e.radius + 44) {
      e.x += (dx / dist) * e.speed * dt;
      e.z += (dz / dist) * e.speed * dt;
    } else {
      e.state = 'windup';
      e.timer = 0.4;
      e.headVel -= 5;
    }
  } else if (e.state === 'windup') {
    e.timer -= dt;
    if (e.timer <= 0) {
      e.state = 'recover';
      e.timer = gun ? (gun === 'rifle' ? 1.05 : gun === 'double' ? 1.5 : 0.85) : 0.8;
      return true;
    }
  } else {
    e.timer -= dt;
    if (e.timer <= 0) e.state = 'chase';
  }
  return false;
}

export type PartKind = 'head' | 'body' | 'arm' | 'leg';

export interface Debris {
  kind: PartKind;
  look: Look;
  size: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  rot: number;
  vrot: number;
  settled: boolean;
  life: number;
}

/** Blow a cutout apart into its paper pieces. */
export function makeDebris(e: Enemy): Debris[] {
  const parts: PartKind[] = ['head', 'body', 'arm', 'arm', 'leg', 'leg'];
  const out: Debris[] = [];
  for (let i = 0; i < parts.length; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 190;
    out.push({
      kind: parts[i],
      look: e.look,
      size: e.size,
      x: e.x,
      z: e.z,
      y: 26 + Math.random() * 52,
      vx: Math.cos(a) * sp,
      vz: Math.sin(a) * sp,
      vy: 120 + Math.random() * 200,
      rot: (Math.random() - 0.5) * 0.5,
      vrot: (Math.random() - 0.5) * 11,
      settled: false,
      life: 1,
    });
  }
  return out;
}

export function updateDebris(d: Debris, dt: number): void {
  if (d.settled) {
    d.life -= dt * 0.22;
    return;
  }
  d.vy -= 980 * dt;
  d.y += d.vy * dt;
  d.x += d.vx * dt;
  d.z += d.vz * dt;
  d.rot += d.vrot * dt;

  if (d.y <= 0) {
    d.y = 0;
    d.vy = -d.vy * 0.32;
    d.vrot *= 0.45;
    d.vx *= 0.45;
    d.vz *= 0.45;
    if (Math.abs(d.vy) < 40) {
      d.vy = 0;
      d.vrot = 0;
      d.vx *= 0.12;
      d.vz *= 0.12;
      d.settled = true;
      // Pieces lie flat on the floor, so squash them into the ground plane.
      d.rot = (Math.random() - 0.5) * 0.35;
    }
  }
  d.life -= dt * 0.09;
}

/**
 * A whole person, still in one piece, thrown by a car. They tumble through the
 * air, bounce once, and end up flat on the paper.
 */
export interface Ragdoll {
  look: Look;
  size: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  rot: number;
  vrot: number;
  landed: boolean;
  life: number;
}

/** `speed` is the horizontal launch speed in world units per second. */
export function makeRagdoll(e: Enemy, dx: number, dz: number, speed: number): Ragdoll {
  return {
    look: e.look,
    size: e.size,
    x: e.x,
    z: e.z,
    y: 12,
    vx: dx * speed + (Math.random() - 0.5) * 70,
    vz: dz * speed + (Math.random() - 0.5) * 70,
    vy: 380 + Math.random() * 320,
    rot: 0,
    vrot: (Math.random() - 0.5) * 16,
    landed: false,
    life: 1,
  };
}

export function updateRagdoll(r: Ragdoll, dt: number): void {
  if (r.landed) {
    r.life -= dt * 0.22;
    return;
  }
  r.vy -= 980 * dt;
  r.y += r.vy * dt;
  r.x += r.vx * dt;
  r.z += r.vz * dt;
  r.rot += r.vrot * dt;

  if (r.y <= 0) {
    r.y = 0;
    if (Math.abs(r.vy) > 190) {
      r.vy = -r.vy * 0.34;
      r.vrot *= 0.55;
      r.vx *= 0.5;
      r.vz *= 0.5;
    } else {
      r.vy = 0;
      r.vrot = 0;
      r.vx = 0;
      r.vz = 0;
      r.landed = true;
      // flat on the ground, head to one side
      r.rot = (Math.random() > 0.5 ? 1 : -1) * (1.3 + Math.random() * 0.16);
    }
  }
  r.life -= dt * 0.1;
}
