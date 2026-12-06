// The squall you can hear: rain and thunder synthesised from noise, so the game
// stays one bundle with no audio files. The handset ring and the weather share
// one AudioContext; main.ts unlocks it on the click that starts the run.

import { audioContext, noiseBuffer, out } from './ring';

/** Where the rain bed sits at a full downpour: audible, not deafening. */
const RAIN_LEVEL = 0.15;
/** The fine patter on the road, on top of the bed. */
const PATTER_LEVEL = 0.05;

export class WeatherAudio {
  private bed: GainNode | null = null;
  private patter: GainNode | null = null;
  /** Last level asked for, so the bed is not re-automated every frame. */
  private level = 0;
  /** Strikes still sounding, so the intro can cut one rather than play over it. */
  private live = new Set<AudioScheduledSourceNode>();

  /** Called every frame with the current 0..1 rain: the bed follows the squall. */
  setRain(rain: number): void {
    const c = audioContext();
    if (!c) return;
    const wet = rain > 0.02;
    if (!this.bed) {
      if (!wet) return;
      this.open(c);
    }
    const bed = this.bed;
    const patter = this.patter;
    if (!bed || !patter) return;
    const target = wet ? RAIN_LEVEL * rain : 0;
    if (Math.abs(target - this.level) < 0.004) return;
    this.level = target;
    const now = c.currentTime;
    bed.gain.setTargetAtTime(target, now, 0.4);
    patter.gain.setTargetAtTime(wet ? PATTER_LEVEL * rain * rain : 0, now, 0.4);
  }

  /** Cut every strike still ringing, now — the reel must not open on one. */
  silence(): void {
    for (const n of this.live) n.stop();
    this.live.clear();
  }

  /** A strike: the crack up in the clouds, then the low roll across the county. */
  thunder(): void {
    const c = audioContext();
    if (!c) return;
    const t = c.currentTime + 0.1;

    const crack = c.createBufferSource();
    crack.buffer = noiseBuffer(c, 1.2);
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1300;
    band.Q.value = 0.7;
    const crackGain = c.createGain();
    crackGain.gain.setValueAtTime(0.0001, t);
    crackGain.gain.exponentialRampToValueAtTime(0.24, t + 0.015);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    crack.connect(band).connect(crackGain).connect(out(c, 'ambience'));
    crack.start(t);
    crack.stop(t + 1.2);

    const roll = c.createBufferSource();
    roll.buffer = noiseBuffer(c, 2.8);
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 170;
    const rollGain = c.createGain();
    rollGain.gain.setValueAtTime(0.0001, t);
    rollGain.gain.exponentialRampToValueAtTime(0.38, t + 0.3);
    rollGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    roll.connect(low).connect(rollGain).connect(out(c, 'ambience'));
    roll.start(t);
    roll.stop(t + 2.8);

    // Hold both until they end, so a strike can be cut if the reel takes over.
    for (const n of [crack, roll]) {
      this.live.add(n);
      n.onended = () => this.live.delete(n);
    }
  }

  /** Build the looping rain bed once, on the first frame worth hearing. */
  private open(c: AudioContext): void {
    const buf = noiseBuffer(c, 2.4);

    const bed = c.createGain();
    bed.gain.value = 0;
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 2400;
    const body = c.createBufferSource();
    body.buffer = buf;
    body.loop = true;
    body.connect(low).connect(bed).connect(out(c, 'ambience'));
    body.start();

    const patter = c.createGain();
    patter.gain.value = 0;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 5200;
    band.Q.value = 0.8;
    const drops = c.createBufferSource();
    drops.buffer = buf;
    drops.loop = true;
    drops.connect(band).connect(patter).connect(out(c, 'ambience'));
    drops.start();

    this.bed = bed;
    this.patter = patter;
  }
}
