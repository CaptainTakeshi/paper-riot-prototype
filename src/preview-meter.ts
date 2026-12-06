// Dev-only meter for the AUDIO tab's volume previews. Open /preview-meter.html
// on the dev server and press the button: it plays each bus's reference sound
// and each preview, measures both, and prints the gap. The method is the one in
// the tuning write-up — K-weighted loudness over each sound's active span — so
// the numbers here are directly comparable with those.
//
// It renders in isolation rather than driving the game: no loop to reset the
// rain or the reel's clock, no gameplay to contaminate a bus. Nothing imports
// this file, and `vite build` does not treat the page as an entry.
import { CUT } from './intro';
import { IntroAudio } from './intro-audio';
import { audioContext, out, previewBus, setVolumes } from './ring';
import { SETTINGS } from './settings';
import { Sfx } from './sfx';
import { WeatherAudio } from './weather-audio';

/** One sound: its loudness, plus the two figures that show it was the right sound. */
interface Level {
  kDb: number;
  /** Peak sample: the tick sits near 0.2 like a shot, the beds near 0.1. */
  peak: number;
  /** How long it sounded: ~160 ms tick, ~1.4 s beds, ~600 ms shot. */
  activeMs: number;
}

/** BS.1770 K-weighting at 48 kHz, as two biquads. */
const SHELF_B = [1.53512485958697, -2.69169618940638, 1.19839281085285];
const SHELF_A = [1, -1.69065929318241, 0.73248077421585];
const HP_B = [1, -2, 1];
const HP_A = [1, -1.99004745483398, 0.99007225036621];

/** The measurement gate: samples within 2% of the peak. */
const GATE = 0.02;
/** How close a preview has to sit to its reference to count as matched. */
const TOLERANCE = 0.4;
/** Long enough for the rain bed: a 1.5 s capture at 48 kHz. */
const BUFFER = 96000;

const WORKLET = `
class PreviewMeterProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(${BUFFER});
    this.n = 0;
    this.recording = false;
    this.port.onmessage = (event) => {
      if (event.data === 'start') {
        this.recording = true;
        this.n = 0;
        return;
      }
      this.recording = false;
      this.port.postMessage(this.samples.slice(0, this.n));
      this.n = 0;
    };
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (this.recording && channel) {
      for (let i = 0; i < channel.length && this.n < this.samples.length; i++) {
        this.samples[this.n++] = channel[i];
      }
    }
    return true;
  }
}
registerProcessor('preview-meter', PreviewMeterProcessor);
`;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The meter module, installed once per page: a second addModule with the same
 * processor name throws, which used to make a second run do nothing at all. */
let installed: Promise<void> | null = null;

function installMeter(c: AudioContext): Promise<void> {
  installed ??= c.audioWorklet.addModule(
    URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' })),
  );
  return installed;
}

/** A page element this page always has; missing means the markup and script disagree. */
function need<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const yi = b[0] * xi + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    x2 = x1;
    x1 = xi;
    y2 = y1;
    y1 = yi;
    y[i] = yi;
  }
  return y;
}

/**
 * Loudness over the sound's own active span: first-to-last sample above the
 * gate, so trailing silence in the capture window cannot dilute a short tick.
 */
function level(samples: Float32Array, rate: number): Level {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] < 0 ? -samples[i] : samples[i];
    if (v > peak) peak = v;
  }
  if (peak === 0) return { kDb: -120, peak: 0, activeMs: 0 };

  const gate = peak * GATE;
  let first = -1;
  let last = -1;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] < 0 ? -samples[i] : samples[i];
    if (v > gate) {
      if (first < 0) first = i;
      last = i;
    }
  }

  const weighted = biquad(biquad(samples, SHELF_B, SHELF_A), HP_B, HP_A);
  let sum = 0;
  for (let i = first; i <= last; i++) sum += weighted[i] * weighted[i];
  const n = last - first + 1;
  return {
    kDb: -0.691 + 10 * Math.log10(Math.max(1e-15, sum / n)),
    peak,
    activeMs: Math.round((n / rate) * 1000),
  };
}

/** Record one sound off a bus: connect, start, fire, wait, collect. */
async function capture(
  rec: AudioWorkletNode,
  node: AudioNode,
  ms: number,
  fire?: () => void,
): Promise<Level> {
  node.connect(rec);
  rec.port.postMessage('start');
  fire?.();
  await wait(ms);
  node.disconnect(rec);
  const samples = await new Promise<Float32Array>((resolve) => {
    rec.port.onmessage = (event: MessageEvent) => resolve(event.data as Float32Array);
    rec.port.postMessage('stop');
  });
  return level(samples, rec.context.sampleRate);
}

interface Row {
  bus: string;
  reference: string;
  ref: Level;
  preview: Level;
  /** The shot's own spread, when one capture is not the whole story. */
  lo?: number;
  hi?: number;
}

const button = need<HTMLButtonElement>('run');
const status = need('status');
const output = need('out');

function say(text: string): void {
  status.textContent = text;
}

/**
 * The middle of three shots: a shot is a random draw of noise, so one capture
 * can land several dB off the next and flip the verdict on its own.
 */
function median(sounds: Level[]): Level {
  return [...sounds].sort((a, b) => a.kDb - b.kDb)[Math.floor(sounds.length / 2)];
}

function describe(sound: Level): string {
  return `${sound.kDb.toFixed(1)} dB · peak ${sound.peak.toFixed(3)} · ${sound.activeMs} ms`;
}

function cell(text: string, tag = 'td'): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function show(rows: Row[]): void {
  output.replaceChildren();
  const table = document.createElement('table');
  const head = document.createElement('tr');
  for (const name of ['bus', 'reference', 'level', 'preview', 'gap']) {
    head.append(cell(name, 'th'));
  }
  table.append(head);

  for (const row of rows) {
    const lo = row.lo ?? row.ref.kDb;
    const hi = row.hi ?? row.ref.kDb;
    const level = row.preview.kDb;
    const onTarget = level >= lo - TOLERANCE && level <= hi + TOLERANCE;
    const gap = level < lo ? level - lo : level - hi;
    const tr = document.createElement('tr');
    if (!onTarget) tr.className = 'off';
    tr.append(
      cell(row.bus),
      cell(lo === hi ? row.reference : `${row.reference} ${lo.toFixed(1)}…${hi.toFixed(1)}`),
      cell(describe(row.ref)),
      cell(describe(row.preview)),
      cell(
        lo === hi
          ? `${gap > 0 ? '+' : ''}${gap.toFixed(1)} dB${onTarget ? ' ✓' : ''}`
          : onTarget
            ? 'in range ✓'
            : `${gap > 0 ? '+' : ''}${gap.toFixed(1)} dB out`,
      ),
    );
    table.append(tr);
  }
  output.append(table);
}

async function run(): Promise<void> {
  const c = audioContext();
  if (!c) {
    say('No audio context in this browser.');
    return;
  }
  await c.resume();
  // The references are played by the game's own sound code, which stays quiet
  // while sound is off; and every dial is measured at the top.
  SETTINGS.sound = true;
  setVolumes(1, 1, 1, 1);

  const fx = out(c, 'fx');
  const amb = out(c, 'ambience');
  const mus = out(c, 'music');
  const sfx = new Sfx();
  const weather = new WeatherAudio();
  const reel = new IntroAudio();

  // Built inside the try, so a worklet that fails to install reports its error
  // instead of vanishing into an unhandled rejection.
  let stop: (() => void) | null = null;
  try {
    await installMeter(c);
    const rec = new AudioWorkletNode(c, 'preview-meter');
    const sink = c.createGain();
    sink.gain.value = 0;
    rec.connect(sink).connect(c.destination);
    stop = () => {
      rec.disconnect();
      sink.disconnect();
    };

    // The bed is warmed before any shot, the way the game does it on its first
    // frame: the page's very first burst has to measure like the five after it.
    // A first shot that reads twelve decibels low means that warm-up is gone.
    sfx.warmUp();
    await wait(150);

    say('Pistol shots…');
    const shots: Level[] = [];
    for (let i = 0; i < 6; i++) {
      shots.push(await capture(rec, fx, 600, () => sfx.shot('pistol')));
      await wait(300);
    }

    const shot = median(shots);
    const shotLo = Math.min(...shots.map((s) => s.kDb));
    const shotHi = Math.max(...shots.map((s) => s.kDb));

    say('Rain at 0.75…');
    weather.setRain(0.75);
    await wait(2200);
    const rain = await capture(rec, amb, 1500);
    weather.setRain(0);
    await wait(1300);

    say("Reel's score bed…");
    reel.sync(CUT.later + 1);
    await wait(800);
    const score = await capture(rec, mus, 1600);
    reel.sync(null);
    await wait(700);

    say('Previewing effects…');
    const fxPreview = await capture(rec, fx, 650, () => previewBus('fx'));
    await wait(150);

    say('Previewing ambience…');
    const ambPreview = await capture(rec, amb, 1400, () => previewBus('ambience'));
    await wait(150);

    say('Previewing music…');
    const musPreview = await capture(rec, mus, 1400, () => previewBus('music'));

    show([
      { bus: 'effects', reference: 'pistol', ref: shot, preview: fxPreview, lo: shotLo, hi: shotHi },
      { bus: 'ambience', reference: 'rain 0.75', ref: rain, preview: ambPreview },
      { bus: 'music', reference: 'score bed', ref: score, preview: musPreview },
    ]);
    say('Done. Dials at 100%, floor not engaged.');
  } catch (err) {
    say(err instanceof Error ? err.message : 'Measurement failed.');
  } finally {
    stop?.();
  }
}

button.addEventListener('click', () => {
  button.disabled = true;
  void run().finally(() => {
    button.disabled = false;
  });
});
