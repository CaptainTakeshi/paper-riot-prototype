// The handset's ring, synthesised so the game stays one bundle with no audio
// files. Browsers only allow sound after a real gesture, so the click that
// starts the run unlocks the context before any call can ring.
let ctx: AudioContext | null = null;

/** The one audio context the game shares: the handset ring and the weather. */
export function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

/** The shared context if one has been made, without making one. */
export function existingContext(): AudioContext | null {
  return ctx;
}

/** The context, waking it if the browser has suspended it; null if there is none. */
function ready(): AudioContext | null {
  const c = audioContext();
  if (!c || c.state === 'closed') return null;
  if (c.state === 'suspended') void c.resume();
  return c;
}

/** Called from a real click so the browser will let the ring through later. */
export function unlockAudio(): void {
  ready();
}

/** Which of the game's volume settings a sound answers to. */
export type Bus = 'fx' | 'ambience' | 'music';

interface Mixer {
  master: GainNode;
  fx: GainNode;
  ambience: GainNode;
  music: GainNode;
}

/** Volumes held as 0..1, so the mixer can be built before any settings arrive. */
const level = { master: 1, fx: 1, ambience: 1, music: 1 };
let mixer: Mixer | null = null;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * The four volumes, 0..1. Safe to call before a context exists — the numbers are
 * kept and the mixer is built with them when the first sound asks for a bus.
 */
export function setVolumes(master: number, fx: number, ambience: number, music: number): void {
  level.master = clamp01(master);
  level.fx = clamp01(fx);
  level.ambience = clamp01(ambience);
  level.music = clamp01(music);
  const c = ctx;
  if (!c || !mixer) return;
  // Set outright rather than ramped: an automated value is applied on the audio
  // thread and a param written that way was not moving here, while the same
  // write to .value took effect at once. The steps are 5%, so a jump is fine.
  mixer.master.gain.value = level.master;
  mixer.fx.gain.value = level.fx;
  mixer.ambience.gain.value = level.ambience;
  mixer.music.gain.value = level.music;
}

/**
 * The node a sound connects to instead of the speakers: one master fader, with
 * effects, ambience and music under it. 'master' is the fader itself, for a
 * preview that should be heard even with the three under it at zero. Built once,
 * on the first sound.
 */
export function out(c: AudioContext, kind: Bus | 'master'): GainNode {
  if (!mixer) {
    const master = c.createGain();
    master.gain.value = level.master;
    master.connect(c.destination);
    const group = (v: number): GainNode => {
      const g = c.createGain();
      g.gain.value = v;
      g.connect(master);
      return g;
    };
    mixer = { master, fx: group(level.fx), ambience: group(level.ambience), music: group(level.music) };
  }
  return mixer[kind];
}

/** Pinkish noise: white shifted down, so it reads as a roar or a patter. */
export function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * seconds)), c.sampleRate);
  const data = buf.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    brown = brown * 0.985 + white * 0.015;
    data[i] = brown * 3 + white * 0.3;
  }
  return buf;
}

/** One short dry tick, straight into `dest`: the menu's little sound. */
function blip(c: AudioContext, at: number, freq: number, len: number, peak: number, dest: AudioNode): void {
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(peak, at + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, at + len);
  osc.connect(env).connect(dest);
  osc.start(at);
  osc.stop(at + len + 0.02);
}

/** Attack, hold and release on one gain: the shape of a swell or a pad. */
function swell(g: GainNode, at: number, peak: number, up: number, hold: number, end: number): void {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + up);
  g.gain.setValueAtTime(peak, at + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + end);
}

/**
 * How soon a channel may preview again. A held arrow repeats about thirty times
 * a second, and the long beds would pile into a mush: each kind keeps its own
 * gap, short for a tick and a bed's length for a bed.
 */
const GAP: Record<Bus | 'master', number> = { master: 0.1, fx: 0.1, ambience: 0.95, music: 0.95 };
const startedAt = new Map<Bus | 'master', number>();

/** The ambience preview's noise, built once: a fresh buffer on every press is waste. */
let previewNoise: AudioBuffer | null = null;

/**
 * The quietest a preview plays, as a fraction of the channel at full. Below this
 * the dial stops changing what is heard — at 5% a channel is 26 dB down and the
 * preview is too faint to set by ear. Above it the preview follows the dial.
 */
const PREVIEW_FLOOR = 0.25;

/**
 * Where a preview feeds: its bus, or a boosted gain in front of it when the dial
 * is low enough that the honest level would be inaudible. Null at zero, since a
 * muted channel should not preview at all.
 */
function previewTarget(c: AudioContext, kind: Bus | 'master'): AudioNode | null {
  const total = level.master * (kind === 'master' ? 1 : level[kind]);
  if (total <= 0) return null;
  const bus = out(c, kind);
  const boost = PREVIEW_FLOOR / total;
  if (boost <= 1) return bus;
  const g = c.createGain();
  g.gain.value = boost;
  g.connect(bus);
  return g;
}

/**
 * A preview of one volume: what that bus sounds like at its current level, so a
 * slider can be set by ear. Effects are a tick because the bus carries ticks and
 * shots; ambience and music are held for about a second, because those buses
 * carry beds and a blip would read as louder than the bed it stands for. Under
 * PREVIEW_FLOOR it stops following the dial rather than go unheard.
 */
export function previewBus(kind: Bus | 'master'): void {
  const c = ready();
  if (!c) return;
  const last = startedAt.get(kind) ?? -Infinity;
  if (c.currentTime - last < GAP[kind]) return;
  const dest = previewTarget(c, kind);
  if (!dest) return;
  startedAt.set(kind, c.currentTime);
  const t = c.currentTime + 0.02;

  if (kind === 'ambience') {
    // A pass of rain: broadband noise, close to the bed's own level.
    const src = c.createBufferSource();
    const band = c.createBiquadFilter();
    const env = c.createGain();
    src.buffer = previewNoise ?? (previewNoise = noiseBuffer(c, 1.1));
    band.type = 'bandpass';
    band.frequency.value = 1500;
    // Broad, like rain: a narrow band would hiss at the same peak while
    // carrying far less of the bed's body.
    band.Q.value = 0.4;
    swell(env, t, 0.17, 0.1, 0.45, 0.95);
    src.connect(band).connect(env).connect(dest);
    src.start(t);
    src.stop(t + 1.05);
    return;
  }

  if (kind === 'music') {
    // Two notes held like a pad, low and round, so the bus is judged as the bed
    // it is rather than as a blip that reads quieter than the music.
    const pad = (freq: number, at: number, up: number, hold: number, peak: number): void => {
      const osc = c.createOscillator();
      const env = c.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      swell(env, t + at, peak, up, hold, hold + 0.3);
      osc.connect(env).connect(dest);
      osc.start(t + at);
      osc.stop(t + hold + 0.35);
    };
    pad(392, 0, 0.08, 0.55, 0.06);
    pad(523.25, 0.12, 0.1, 0.42, 0.05);
    return;
  }

  // Two dry ticks, the same shape as the menu's other little sounds, at the
  // level a pistol actually lands on the bus. The old peaks (0.049, 0.041) were
  // matched to a shot reading diluted by its own noise bed, twelve decibels low.
  blip(c, t, 660, 0.07, 0.205, dest);
  blip(c, t + 0.09, 990, 0.07, 0.175, dest);
}

/** One ring cycle: two bright chirps, the way the handset does it. */
export function ringSound(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + 0.02;
  const bus = out(c, 'fx');
  blip(c, t, 880, 0.16, 0.05, bus);
  blip(c, t + 0.2, 660, 0.16, 0.05, bus);
}
