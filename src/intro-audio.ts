// The reel's soundtrack: a bed under each scene — the projector room tone, wind
// down the street, a siren washing over the bust, the diesel and the tyres as
// the cruiser pulls away, then a quiet score for the back half — plus a murmur
// under the couple's lines, the thump as the stamp lands and the sting as the
// title does. The score is a low drone
// that stops on the title cut, so PAPER RIOT lands out of a beat of silence and
// the pad above it comes in with the sting. Synthesised on the game's single
// AudioContext, so nothing ships as a file. main.ts hands it the reel's clock
// every frame; the first click arms it, since browsers refuse sound before one.

import { COUPLE_LINES, CUT, END, STAMP_AT, TITLE_AT } from './intro';
import { hash } from './paper';
import { audioContext, noiseBuffer, out } from './ring';
import { SETTINGS } from './settings';

/** A projector hum you only notice when it stops. */
const ROOM_LEVEL = 0.07;
/** Wind moving down an empty street, under the sign. */
const WIND_LEVEL = 0.06;
/** A siren a couple of blocks over, washing across the bust. */
const SIREN_LEVEL = 0.05;
/** The idle sitting behind the mesh divider. */
const ENGINE_LEVEL = 0.1;
/** Road roar as the cruiser pulls away. */
const TYRE_LEVEL = 0.08;
/** The drone under the cruiser and the six-months card. */
const SCORE_LEVEL = 0.06;
/** The pad above it, under the title and the crawl. */
const TAIL_LEVEL = 0.035;

type Bed = 'room' | 'wind' | 'siren' | 'engine' | 'tyres' | 'score' | 'tail';

/** One looping bed per scene: when it is up, how loud, and how it is built. */
type BedSpec = {
  at: number;
  until: number;
  level: number;
  open: (c: AudioContext) => GainNode;
  /** Optional swell across the scene, 0..1 of the level. */
  shape?: (u: number) => number;
};

const BEDS: Record<Bed, BedSpec> = {
  room: { at: 0, until: CUT.street, level: ROOM_LEVEL, open: openRoom },
  wind: { at: CUT.street, until: CUT.couple, level: WIND_LEVEL, open: openWind },
  siren: { at: CUT.bust, until: CUT.cruiser, level: SIREN_LEVEL, open: openSiren },
  engine: { at: CUT.cruiser, until: CUT.later, level: ENGINE_LEVEL, open: openEngine },
  tyres: {
    at: CUT.cruiser,
    until: CUT.later,
    level: TYRE_LEVEL,
    open: openTyres,
    // Pulling away: the road noise swells through the shot. The scene is over
    // before this reaches 1, so it needs no clamp.
    shape: (u) => 0.3 + 0.7 * (u / (CUT.later - CUT.cruiser)),
  },
  // The score runs to the title cut, leaving the beat before the sting empty.
  score: { at: CUT.cruiser, until: CUT.title, level: SCORE_LEVEL, open: openScore },
  // Then the pad comes in with the sting and runs out with the picture, which
  // is already fading to black by then.
  tail: { at: CUT.title + TITLE_AT, until: END - 1.2, level: TAIL_LEVEL, open: openTail },
};
const BED_KINDS = Object.keys(BEDS) as Bed[];

/** A bed's own gain: silent until the reel fades it up. */
function bedGain(c: AudioContext): GainNode {
  const g = c.createGain();
  g.gain.value = 0;
  return g;
}

/** A looping noise source, ready to be shaped by a filter. */
function loopNoise(c: AudioContext, seconds: number): AudioBufferSourceNode {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, seconds);
  src.loop = true;
  src.start();
  return src;
}

/** One slow oscillator nudging a parameter up and down: a gust, a sway, an idle. */
function wobble(c: AudioContext, hz: number, depth: number, ...targets: AudioParam[]): void {
  const lfo = c.createOscillator();
  lfo.frequency.value = hz;
  const amount = c.createGain();
  amount.gain.value = depth;
  for (const target of targets) amount.connect(target);
  lfo.connect(amount);
  lfo.start();
}

/** The lamps of a projector and the room they sit in. */
function openRoom(c: AudioContext): GainNode {
  const g = bedGain(c);

  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 420;
  loopNoise(c, 2.2).connect(low).connect(g).connect(out(c, 'music'));

  const hum = c.createOscillator();
  hum.type = 'sine';
  hum.frequency.value = 56;
  const humLevel = c.createGain();
  humLevel.gain.value = 0.35;
  hum.connect(humLevel).connect(g);
  hum.start();

  return g;
}

/** Wind: noise through a band that opens and closes like a gust. */
function openWind(c: AudioContext): GainNode {
  const g = bedGain(c);

  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 480;
  band.Q.value = 0.6;
  loopNoise(c, 3).connect(band).connect(g).connect(out(c, 'music'));
  wobble(c, 0.23, 220, band.frequency);

  return g;
}

/** A siren: one wailing tone, filtered down, with the air it moves. */
function openSiren(c: AudioContext): GainNode {
  const g = bedGain(c);

  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 720;
  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 1500;
  osc.connect(low).connect(g).connect(out(c, 'music'));
  osc.start();
  wobble(c, 0.42, 180, osc.frequency);

  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 900;
  band.Q.value = 0.9;
  const air = c.createGain();
  air.gain.value = 0.25;
  loopNoise(c, 2.4).connect(band).connect(air).connect(g);

  return g;
}

/** The diesel under the cruiser: two detuned saws with a rough idle. */
function openEngine(c: AudioContext): GainNode {
  const g = bedGain(c);

  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 260;
  low.Q.value = 2;
  const a = c.createOscillator();
  a.type = 'sawtooth';
  a.frequency.value = 49;
  const b = c.createOscillator();
  b.type = 'sawtooth';
  b.frequency.value = 73.5;
  a.connect(low);
  b.connect(low);
  low.connect(g).connect(out(c, 'music'));
  a.start();
  b.start();
  wobble(c, 3.1, 1.6, a.frequency, b.frequency);

  // Tyre hiss on the tarmac, so it is not just a sine.
  const hiss = c.createGain();
  hiss.gain.value = 0.12;
  loopNoise(c, 2.4).connect(hiss).connect(g);

  return g;
}

/** Under the cruiser and the six-months card: the score's root, low and slow. */
function openScore(c: AudioContext): GainNode {
  const g = bedGain(c);

  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 400;
  const root = c.createOscillator();
  root.type = 'triangle';
  root.frequency.value = 55;
  const fifth = c.createOscillator();
  fifth.type = 'triangle';
  fifth.frequency.value = 82.5;
  root.connect(low);
  fifth.connect(low);
  low.connect(g).connect(out(c, 'music'));
  root.start();
  fifth.start();
  // A slow breath on the filter, so a held drone is not a still frame.
  wobble(c, 0.06, 120, low.frequency);

  return g;
}

/** Tyres on tarmac: a low roll with grit over the top of it. */
function openTyres(c: AudioContext): GainNode {
  const g = bedGain(c);

  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 900;
  loopNoise(c, 2.6).connect(low).connect(g).connect(out(c, 'music'));

  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 2600;
  band.Q.value = 0.8;
  const grit = c.createGain();
  grit.gain.value = 0.35;
  loopNoise(c, 2.1).connect(band).connect(grit).connect(g);

  return g;
}

/** Under the title and the crawl: the pad above the score's root, held soft. */
function openTail(c: AudioContext): GainNode {
  const g = bedGain(c);

  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 700;
  const a = c.createOscillator();
  a.type = 'triangle';
  a.frequency.value = 110;
  const b = c.createOscillator();
  b.type = 'triangle';
  // A hair flat of the true fifth (164.81), so the two drift against each other.
  b.frequency.value = 164.4;
  a.connect(low);
  b.connect(low);
  low.connect(g).connect(out(c, 'music'));
  a.start();
  b.start();

  return g;
}

/**
 * A line of dialogue through a wall: syllables of breath, no words. One vowel
 * per syllable, picked by the reel's own hash so a replay sounds the same.
 */
function mumble(c: AudioContext, syllables: number): AudioScheduledSourceNode[] {
  const at = c.currentTime + 0.01;
  const len = syllables * SYLLABLE;

  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, len + 0.2);
  const form = c.createBiquadFilter();
  form.type = 'bandpass';
  form.Q.value = 2.5;
  const dark = c.createBiquadFilter();
  dark.type = 'lowpass';
  dark.frequency.value = 1600;
  const env = c.createGain();
  env.gain.value = 0;
  src.connect(form).connect(dark).connect(env).connect(out(c, 'music'));
  src.start(at);
  src.stop(at + len + 0.15);

  for (let i = 0; i < syllables; i++) {
    const t0 = at + i * SYLLABLE;
    form.frequency.setValueAtTime(380 + hash(i * 3.7 + syllables) * 620, t0);
    env.gain.setTargetAtTime(MUMBLE_LEVEL, t0, 0.02);
    env.gain.setTargetAtTime(0.0001, t0 + SYLLABLE * 0.6, 0.035);
  }

  return [src];
}

/** The stamp: a dirty thump with a short tail, a beat after the light hits. */
function stampThump(c: AudioContext): AudioScheduledSourceNode[] {
  const at = c.currentTime + 0.01;

  const thud = c.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(180, at);
  thud.frequency.exponentialRampToValueAtTime(46, at + 0.22);
  const thudGain = c.createGain();
  thudGain.gain.setValueAtTime(0.0001, at);
  thudGain.gain.exponentialRampToValueAtTime(0.5, at + 0.01);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
  thud.connect(thudGain).connect(out(c, 'music'));
  thud.start(at);
  thud.stop(at + 0.55);

  const crack = c.createBufferSource();
  crack.buffer = noiseBuffer(c, 0.3);
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1100;
  band.Q.value = 0.8;
  const crackGain = c.createGain();
  crackGain.gain.setValueAtTime(0.0001, at);
  crackGain.gain.exponentialRampToValueAtTime(0.28, at + 0.005);
  crackGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
  crack.connect(band).connect(crackGain).connect(out(c, 'music'));
  crack.start(at);
  crack.stop(at + 0.3);

  return [thud, crack];
}

/** The title: card stock slapped once, over a sub that sinks away under it. */
function titleSting(c: AudioContext): AudioScheduledSourceNode[] {
  const at = c.currentTime + 0.01;

  // the slap: broadband card, gone in a tenth of a second
  const slap = c.createBufferSource();
  slap.buffer = noiseBuffer(c, 0.4);
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 2400;
  band.Q.value = 0.7;
  const slapGain = c.createGain();
  slapGain.gain.setValueAtTime(0.0001, at);
  slapGain.gain.exponentialRampToValueAtTime(0.34, at + 0.008);
  slapGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
  slap.connect(band).connect(slapGain).connect(out(c, 'music'));
  slap.start(at);
  slap.stop(at + 0.4);

  // the tail: under the paper, not over it
  const sub = c.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(62, at);
  sub.frequency.exponentialRampToValueAtTime(38, at + 0.9);
  const subGain = c.createGain();
  subGain.gain.setValueAtTime(0.0001, at);
  subGain.gain.exponentialRampToValueAtTime(0.3, at + 0.05);
  subGain.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
  sub.connect(subGain).connect(out(c, 'music'));
  sub.start(at);
  sub.stop(at + 1.5);

  return [slap, sub];
}

/** How late a cue may land and still be worth hearing, in seconds. */
const CUE_LATE = 0.25;
/** Pace of the couple's murmur, in seconds per syllable. */
const SYLLABLE = 0.24;
/** How loud two people are, heard through a wall. */
const MUMBLE_LEVEL = 0.08;
/** How far into a caption its voice comes in, in seconds. */
const VOICE_AT = 0.2;

/**
 * Sound that fires once as the reel crosses it, and again on a rewind. Each
 * shot hands back the sources it started, so a replay or a skip can cut it dead.
 */
const ONESHOTS: { at: number; fire: (c: AudioContext) => AudioScheduledSourceNode[] }[] = [
  { at: CUT.bust + STAMP_AT, fire: stampThump },
  { at: CUT.title + TITLE_AT, fire: titleSting },
  // The couple's lines, read from the same table as their captions: the voice
  // comes in a beat after each caption does, long for as many syllables as it is
  // worth.
  ...COUPLE_LINES.map((l) => ({
    at: CUT.couple + l.at + VOICE_AT,
    fire: (c: AudioContext) => mumble(c, l.syllables),
  })),
];

export class IntroAudio {
  /** One gain per bed, built the first time that bed is wanted. */
  private beds: Partial<Record<Bed, GainNode>> = {};
  /** Where each bed was last sent, so it is not re-automated every frame. */
  private levels: Record<Bed, number> = {
    room: 0,
    wind: 0,
    siren: 0,
    engine: 0,
    tyres: 0,
    score: 0,
    tail: 0,
  };
  /** Last reel time seen: cues fire as the clock crosses them, and a value
   * below it means the reel rewound, so anything sounding must be cut. */
  private lastT = -1;
  /** Sources the one-shots started, so a replay or a skip can stop them. */
  private sounding: AudioScheduledSourceNode[] = [];

  /** Called every frame with the reel's clock, or null once the reel is off. */
  sync(t: number | null): void {
    const prev = this.lastT;
    this.lastT = t ?? -1;
    // A replay rewinds the clock and the reel ending passes null; either way,
    // anything still sounding is cut rather than left to ring on.
    if (t === null || t < prev) this.cut();

    const c = audioContext();
    if (!c) return;
    // Silent until a gesture unlocks the context, and while sound is off.
    const live = c.state === 'running' && SETTINGS.sound;

    for (const kind of BED_KINDS) {
      const bed = BEDS[kind];
      const target =
        live && t !== null && t >= bed.at && t < bed.until
          ? bed.level * (bed.shape ? bed.shape(t - bed.at) : 1)
          : 0;
      this.fade(kind, c, target);
    }

    if (!live || t === null) return;
    for (const shot of ONESHOTS) {
      // Once, on the frame the reel crosses the cue. A longer jump is a frame the
      // tab spent asleep, where a thump would land in the wrong place — better
      // silent than late.
      const crossed = t >= shot.at && prev < shot.at;
      if (crossed && t - shot.at <= CUE_LATE) this.sounding.push(...shot.fire(c));
    }
  }

  /** Stop the one-shots in flight, now. */
  private cut(): void {
    for (const n of this.sounding) n.stop();
    this.sounding.length = 0;
  }

  /** Ride one bed's gain, building it the first time it is wanted. */
  private fade(kind: Bed, c: AudioContext, target: number): void {
    let node = this.beds[kind];
    if (!node) {
      if (target <= 0) return;
      node = this.beds[kind] = BEDS[kind].open(c);
    }
    if (Math.abs(target - this.levels[kind]) < 0.004) return;
    node.gain.setTargetAtTime(target, c.currentTime, 0.12);
    this.levels[kind] = target;
  }
}
