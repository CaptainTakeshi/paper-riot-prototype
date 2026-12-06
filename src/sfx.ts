// The run's own sound: shots, impacts, reloads, boots on the sheet, water, the
// wheel, a paid job, a kill and an explosion — plus the engine and tyre bed
// under a car. All of it is noise and sines through the one audio context the
// handset ring and the weather already share, so the game stays a single bundle
// with no audio files. main.ts unlocks the context on the click that starts the
// run; nothing here has to ask for that again.
import { audioContext, existingContext, noiseBuffer, out } from './ring';
import { SETTINGS } from './settings';

/** Where the effects as a whole sit against the rain bed. */
const LEVEL = 0.55;

export type WaterSound = 'in' | 'under' | 'stroke';

/** The moving parts of the car bed, kept so one car can be swapped for another. */
interface Drive {
  low: OscillatorNode;
  high: OscillatorNode;
  filter: BiquadFilterNode;
  tone: GainNode;
  rumble: GainNode;
  squeal: GainNode;
}

export class Sfx {
  /** One master bus, so the whole set has a single place to be balanced. */
  private bus: GainNode | null = null;
  /** One noise bed, shared by every burst and started at a random offset. */
  private bed: AudioBuffer | null = null;
  /** The car bed, opened the first time a car is worth hearing. */
  private motor: Drive | null = null;
  /** Last levels asked of the car bed, so it is not re-automated every frame. */
  private revs = 0;
  private slip = 0;
  private quiet = true;
  /** Whether the bed has been played once, to upload it before a burst needs it. */
  private warm = false;

  /** The context, if there is one and the player wants to hear it. */
  private ready(): AudioContext | null {
    if (!SETTINGS.sound) return null;
    const c = audioContext();
    if (!c || c.state === 'closed') return null;
    // A refused resume is normal outside a gesture: let it go, the next click
    // that starts the run arms it anyway.
    if (c.state === 'suspended') c.resume().catch(() => undefined);
    return c;
  }

  /**
   * The effects bus, with a limiter on it: a burst of fire landing with a splash
   * and a sting must not clip, and one gain is easier to balance than twenty.
   */
  private out(c: AudioContext): GainNode {
    if (this.bus) return this.bus;
    const bus = c.createGain();
    bus.gain.value = LEVEL;
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.knee.value = 10;
    limit.ratio.value = 8;
    limit.attack.value = 0.002;
    limit.release.value = 0.15;
    bus.connect(limit).connect(out(c, 'fx'));
    this.bus = bus;
    return bus;
  }

  /** Three seconds of noise, reused: every burst is a different window of it. */
  private noise(c: AudioContext): AudioBuffer {
    if (!this.bed) this.bed = noiseBuffer(c, 3);
    return this.bed;
  }

  /**
   * Play the bed once at no gain, so the audio thread has its samples before a
   * burst needs them. The first playback of a buffer stalls the audio thread
   * while three seconds of noise are uploaded, which was enough to swallow the
   * opening of the run's first shot: a burst is only five milliseconds out.
   * Called every frame from main.ts, so it happens as soon as sound is unlocked.
   */
  warmUp(): void {
    if (this.warm || !SETTINGS.sound) return;
    const c = existingContext();
    if (!c || c.state !== 'running') return;
    this.warm = true;
    const src = c.createBufferSource();
    src.buffer = this.noise(c);
    const mute = c.createGain();
    mute.gain.value = 0;
    src.connect(mute).connect(this.out(c));
    src.start();
    src.stop(c.currentTime + 0.25);
  }

  /** Filtered noise, which is the body of every paper sound in the game. */
  private noiseAt(
    c: AudioContext,
    at: number,
    freq: number,
    gain: number,
    decay: number,
    kind: BiquadFilterType = 'bandpass',
    q = 1,
    sweepTo = 0,
  ): void {
    const src = c.createBufferSource();
    src.buffer = this.noise(c);
    const band = c.createBiquadFilter();
    band.type = kind;
    band.Q.value = q;
    band.frequency.setValueAtTime(freq, at);
    if (sweepTo > 0) band.frequency.exponentialRampToValueAtTime(sweepTo, at + decay);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    src.connect(band).connect(env).connect(this.out(c));
    src.start(at, Math.random() * 2);
    src.stop(at + decay + 0.03);
  }

  /** A tone under the noise, with an optional glide down into the body. */
  private toneAt(
    c: AudioContext,
    at: number,
    type: OscillatorType,
    freq: number,
    gain: number,
    decay: number,
    glideTo = 0,
  ): void {
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (glideTo > 0) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(env).connect(this.out(c));
    osc.start(at);
    osc.stop(at + decay + 0.03);
  }

  /**
   * A round leaving the barrel. Each gun has its own voice: the pistol cracks,
   * the SMG chatters, the shotgun pushes air and the rifle snaps.
   */
  shot(kind: string): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.005;
    const pitch = 0.95 + Math.random() * 0.1;
    if (kind === 'shotgun') {
      this.noiseAt(c, t, 900 * pitch, 0.42, 0.26, 'lowpass', 0.8);
      this.noiseAt(c, t, 2600 * pitch, 0.2, 0.1);
      this.toneAt(c, t, 'sine', 120, 0.3, 0.22, 44);
    } else if (kind === 'rifle') {
      this.noiseAt(c, t, 2500 * pitch, 0.3, 0.12);
      this.noiseAt(c, t, 700 * pitch, 0.2, 0.16, 'lowpass', 0.7);
      this.toneAt(c, t, 'sine', 150, 0.24, 0.14, 52);
    } else if (kind === 'smg') {
      this.noiseAt(c, t, 1800 * pitch, 0.22, 0.07);
      this.toneAt(c, t, 'sine', 210, 0.16, 0.07, 95);
    } else if (kind === 'uzi') {
      this.noiseAt(c, t, 2200 * pitch, 0.14, 0.05);
      this.toneAt(c, t, 'square', 260, 0.08, 0.04, 140);
    } else if (kind === 'revolver') {
      this.noiseAt(c, t, 1300 * pitch, 0.36, 0.15);
      this.toneAt(c, t, 'sine', 120, 0.28, 0.18, 38);
    } else if (kind === 'double') {
      this.noiseAt(c, t, 800 * pitch, 0.5, 0.3, 'lowpass', 0.75);
      this.noiseAt(c, t, 2200 * pitch, 0.24, 0.12);
      this.toneAt(c, t, 'sine', 104, 0.34, 0.26, 40);
    } else if (kind === 'lever') {
      this.noiseAt(c, t, 2000 * pitch, 0.32, 0.13);
      this.toneAt(c, t, 'sine', 138, 0.26, 0.15, 48);
    } else {
      this.noiseAt(c, t, 1400 * pitch, 0.28, 0.1);
      this.toneAt(c, t, 'sine', 180, 0.2, 0.09, 70);
    }
  }

  /** The round landing: a flat thwack off paper, a body or a car door. */
  hit(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.004;
    this.noiseAt(c, t, 520 * (0.9 + Math.random() * 0.2), 0.14, 0.06, 'lowpass', 0.9);
  }

  /** A body going down: the sheet taking the weight, and the paper crinkling. */
  kill(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.005;
    this.noiseAt(c, t, 240, 0.2, 0.17, 'lowpass', 0.8);
    this.noiseAt(c, t + 0.02, 1900, 0.11, 0.13, 'bandpass', 1.2);
    this.toneAt(c, t, 'sine', 96, 0.14, 0.15, 44);
  }

  /** A tank going up: the crack, the push of air, and the debris coming down. */
  boom(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.01;
    this.noiseAt(c, t, 900, 0.5, 0.9, 'lowpass', 0.9, 90);
    this.noiseAt(c, t, 2200, 0.32, 0.18);
    this.toneAt(c, t, 'sine', 92, 0.45, 0.9, 26);
    this.noiseAt(c, t + 0.24, 2600, 0.1, 0.7, 'highpass', 0.7);
  }

  /** The magazine out. The seat click comes from reloadSeat, when it lands. */
  reload(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.01;
    this.noiseAt(c, t, 2100, 0.12, 0.035);
    this.toneAt(c, t, 'square', 240, 0.05, 0.03, 150);
  }

  /**
   * The slide home, called by the sim at the moment the gun is full again — not
   * scheduled ahead, so putting the gun away mid-reload leaves no stray click.
   */
  reloadSeat(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.005;
    this.noiseAt(c, t, 1500, 0.14, 0.05);
    this.toneAt(c, t, 'square', 190, 0.06, 0.045, 120);
  }

  /** A boot on the sheet: low, soft, and a little different every stride. */
  step(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.004;
    this.noiseAt(c, t, 620 * (0.85 + Math.random() * 0.3), 0.06, 0.055, 'bandpass', 0.9);
  }

  /** Water: going in, going under, and the arm coming over on the stroke. */
  splash(kind: WaterSound): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.005;
    if (kind === 'under') {
      this.noiseAt(c, t, 700, 0.3, 0.5, 'bandpass', 0.7, 220);
      this.toneAt(c, t, 'sine', 190, 0.14, 0.4, 60);
    } else if (kind === 'stroke') {
      this.noiseAt(c, t, 1100, 0.1, 0.2, 'bandpass', 0.8, 600);
    } else {
      this.noiseAt(c, t, 1300, 0.3, 0.34, 'bandpass', 0.7, 380);
      this.toneAt(c, t, 'sine', 320, 0.12, 0.18, 90);
    }
  }

  /** The wheel passing a spoke: a paper tick, no more. */
  tick(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.003;
    this.noiseAt(c, t, 3000, 0.05, 0.02);
    this.toneAt(c, t, 'square', 900, 0.03, 0.025, 700);
  }

  /** A job paid: three notes up, the way a cheap cash register says it. */
  sting(): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + 0.01;
    [523.25, 659.25, 783.99].forEach((hz, i) =>
      this.toneAt(c, t + i * 0.085, 'triangle', hz, 0.12, 0.26),
    );
    this.toneAt(c, t + 0.255, 'triangle', 1046.5, 0.08, 0.5);
  }

  /**
   * The car bed: an engine whose note follows the road speed, road rumble under
   * it, and a squeal from the tyres while the car is sideways. Called every
   * frame, so it only re-automates when a level has actually moved.
   */
  drive(revs: number, slip: number): void {
    const silent = revs < 0.02 && slip < 0.02;
    // Nothing to start and nothing to fade: walking around must not open a
    // context of its own.
    if (!this.motor && (silent || !SETTINGS.sound)) return;
    const c = audioContext();
    if (!c || c.state === 'closed') return;
    if (!SETTINGS.sound || silent) {
      this.quietDrive(c);
      return;
    }
    const d = this.motor ?? this.openDrive(c);
    if (Math.abs(revs - this.revs) < 0.01 && Math.abs(slip - this.slip) < 0.02) return;
    this.revs = revs;
    this.slip = slip;
    this.quiet = false;
    const now = c.currentTime;
    const hz = 42 + 120 * revs;
    d.low.frequency.setTargetAtTime(hz, now, 0.08);
    d.high.frequency.setTargetAtTime(hz * 2.37, now, 0.08);
    d.filter.frequency.setTargetAtTime(420 + 1400 * revs, now, 0.1);
    d.tone.gain.setTargetAtTime(0.05 + 0.16 * revs, now, 0.1);
    d.rumble.gain.setTargetAtTime(0.04 + 0.1 * revs, now, 0.12);
    d.squeal.gain.setTargetAtTime(0.16 * slip, now, 0.06);
  }

  /** Fade the car bed away but keep the nodes: the next car reuses them. */
  private quietDrive(c: AudioContext): void {
    const d = this.motor;
    if (!d || this.quiet) return;
    this.quiet = true;
    this.revs = 0;
    this.slip = 0;
    const now = c.currentTime;
    d.tone.gain.setTargetAtTime(0, now, 0.1);
    d.rumble.gain.setTargetAtTime(0, now, 0.12);
    d.squeal.gain.setTargetAtTime(0, now, 0.06);
  }

  /** Build the car bed once: two oscillators for the engine style, noise for
   *  the road and the tyres. It runs silent until a car asks for it. */
  private openDrive(c: AudioContext): Drive {
    const bus = this.out(c);
    const low = c.createOscillator();
    low.type = 'sawtooth';
    low.frequency.value = 42;
    const high = c.createOscillator();
    high.type = 'square';
    high.frequency.value = 100;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 5;
    const tone = c.createGain();
    tone.gain.value = 0;
    low.connect(filter);
    high.connect(filter);
    filter.connect(tone).connect(bus);
    low.start();
    high.start();

    const noise = c.createBufferSource();
    noise.buffer = this.noise(c);
    noise.loop = true;
    const road = c.createBiquadFilter();
    road.type = 'lowpass';
    road.frequency.value = 260;
    const rumble = c.createGain();
    rumble.gain.value = 0;
    noise.connect(road).connect(rumble).connect(bus);
    noise.start();

    const tread = c.createBufferSource();
    tread.buffer = noise.buffer;
    tread.loop = true;
    const narrow = c.createBiquadFilter();
    narrow.type = 'bandpass';
    narrow.frequency.value = 2400;
    narrow.Q.value = 7;
    const squeal = c.createGain();
    squeal.gain.value = 0;
    tread.connect(narrow).connect(squeal).connect(bus);
    tread.start();

    const d: Drive = { low, high, filter, tone, rumble, squeal };
    this.motor = d;
    return d;
  }
}
