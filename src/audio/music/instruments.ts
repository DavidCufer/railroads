/**
 * The instruments of the soundtrack, computed as samples like the sounds of `synth.ts`. A note is made once for a few root pitches and played
 * a little faster or slower for the notes between, so the whole band fits in a few megabytes.
 */

export type InstrumentName =
  | "guitar"
  | "banjo"
  | "piano"
  | "epiano"
  | "vibes"
  | "harmonium"
  | "harmonica"
  | "fiddle"
  | "cello"
  | "clarinet"
  | "bass"
  | "brush";

export const SAMPLE_RATE = 22050;

const TAU = Math.PI * 2;

export interface Instrument {
  /** Loudness in the mix; the samples themselves are all equally strong. */
  gain: number;
  pan: number;
  reverb: number;
  /** Seconds to rise and to die away after the key is let go. */
  attack: number;
  release: number;
  /** Length of the computed sample. A held note must be shorter. */
  seconds: number;
}

export const INSTRUMENTS: Record<InstrumentName, Instrument> = {
  guitar: { gain: 0.55, pan: -0.3, reverb: 0.25, attack: 0.002, release: 0.25, seconds: 2.2 },
  banjo: { gain: 0.4, pan: -0.3, reverb: 0.2, attack: 0.002, release: 0.15, seconds: 1.4 },
  piano: { gain: 0.6, pan: -0.1, reverb: 0.25, attack: 0.003, release: 0.3, seconds: 2.6 },
  epiano: { gain: 0.6, pan: -0.15, reverb: 0.3, attack: 0.005, release: 0.35, seconds: 3.2 },
  vibes: { gain: 0.55, pan: 0.2, reverb: 0.35, attack: 0.004, release: 0.5, seconds: 3.2 },
  harmonium: { gain: 0.3, pan: 0.1, reverb: 0.35, attack: 0.18, release: 0.3, seconds: 4.2 },
  harmonica: { gain: 0.38, pan: 0.15, reverb: 0.35, attack: 0.06, release: 0.15, seconds: 4.2 },
  fiddle: { gain: 0.38, pan: 0.2, reverb: 0.35, attack: 0.09, release: 0.18, seconds: 4.2 },
  cello: { gain: 0.55, pan: 0, reverb: 0.4, attack: 0.14, release: 0.3, seconds: 4.2 },
  clarinet: { gain: 0.42, pan: 0.2, reverb: 0.35, attack: 0.05, release: 0.15, seconds: 4.2 },
  bass: { gain: 0.6, pan: 0, reverb: 0.08, attack: 0.006, release: 0.12, seconds: 2 },
  brush: { gain: 0.14, pan: 0.25, reverb: 0.25, attack: 0.02, release: 0.08, seconds: 0.6 },
};

export function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Roots are four semitones apart, so no note is shifted by more than two. */
export function rootOf(midi: number): number {
  return Math.round(midi / 4) * 4;
}

function noise(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}

/** A plucked string (Karplus-Strong): a burst of noise going round a delay line, duller every time round. */
function pluck(x: Float32Array, rate: number, f: number, bright: number, ring: number): void {
  const period = rate / f;
  // The averaging filter delays by (1 - bright) of a sample; the all-pass makes up the fraction, so the string is in tune.
  const length = Math.floor(period - (1 - bright) - 0.1);
  const frac = period - (1 - bright) - length;
  const c = (1 - frac) / (1 + frac);
  const line = new Float32Array(length);
  const rnd = noise(1000 + Math.round(f));
  let soft = 0;
  let mean = 0;
  for (let i = 0; i < length; i++) {
    soft += bright * (rnd() - soft);
    line[i] = soft;
    mean += soft / length;
  }
  for (let i = 0; i < length; i++) (line[i] as number) -= mean;
  const loss = 10 ** (-3 / (ring * f));
  let previous = 0;
  let passIn = 0;
  let passOut = 0;
  for (let i = 0, p = 0; i < x.length; i++, p = (p + 1) % length) {
    const v = line[p] as number;
    x[i] = v;
    const low = loss * (bright * v + (1 - bright) * previous);
    previous = v;
    passOut = c * low + passIn - c * passOut;
    passIn = low;
    line[p] = passOut;
  }
}

/** Partials [number, strength, seconds to fall to a third]; anything above 5.5 kHz is left out. */
function struck(
  x: Float32Array,
  rate: number,
  f: number,
  partials: ReadonlyArray<readonly [number, number, number]>,
): void {
  for (const [n, amp, tau] of partials) {
    const freq = f * n;
    if (freq > 5500) continue;
    // A rotating phasor: far cheaper than a sine a sample.
    const step = (TAU * freq) / rate;
    const cos = Math.cos(step);
    const sin = Math.sin(step);
    const fall = Math.exp(-1 / (tau * rate));
    let re = 0;
    let im = amp;
    for (let i = 0; i < x.length; i++) {
      (x[i] as number) += re;
      const next = (re * cos + im * sin) * fall;
      im = (im * cos - re * sin) * fall;
      re = next;
    }
  }
}

/** A held tone: harmonics with a vibrato that comes in after a moment, and a little breath or bow noise. */
function held(
  x: Float32Array,
  rate: number,
  f: number,
  o: {
    harmonics: readonly number[];
    vibrato: number;
    depth: number;
    noise: number;
    /** A second pipe this far out of tune: the slow beat of a reed organ. */
    detune?: number;
  },
): void {
  const pipes = o.detune ? [1, 1 + o.detune] : [1];
  const table = 2048;
  const wave = new Float32Array(table + 1);
  o.harmonics.forEach((a, h) => {
    if (f * (h + 1) > 5000) return;
    for (let i = 0; i <= table; i++)
      (wave[i] as number) += a * Math.sin((TAU * (h + 1) * i) / table);
  });
  for (const tune of pipes) {
    let phase = tune === 1 ? 0 : 0.37;
    let bend = 1;
    for (let i = 0; i < x.length; i++) {
      if (i % 32 === 0) {
        const t = i / rate;
        const come = Math.min(1, Math.max(0, (t - 0.18) / 0.5));
        bend = 1 + o.depth * come * Math.sin(TAU * o.vibrato * t);
      }
      phase = (phase + (f * tune * bend) / rate) % 1;
      const at = phase * table;
      const k = at | 0;
      const a = wave[k] as number;
      (x[i] as number) += a + ((wave[k + 1] as number) - a) * (at - k);
    }
  }
  if (o.noise > 0) {
    const rnd = noise(77);
    const w = Math.min(0.9, (TAU * f * 2) / rate);
    let low = 0;
    let lower = 0;
    for (let i = 0; i < x.length; i++) {
      low += w * (rnd() - low);
      lower += w * 0.3 * (low - lower);
      (x[i] as number) += o.noise * (low - lower);
    }
  }
}

const RECIPES: Record<InstrumentName, (x: Float32Array, rate: number, f: number) => void> = {
  guitar: (x, r, f) => pluck(x, r, f, 0.55, 2.4),
  banjo: (x, r, f) => pluck(x, r, f, 0.72, 1.1),
  piano: (x, r, f) => {
    const tau = 1.3 * Math.sqrt(262 / f);
    const partials: Array<[number, number, number]> = [];
    // Each partial a hair sharp, and the two strings of a key a hair apart.
    [1, 0.42, 0.2, 0.12, 0.07, 0.035].forEach((a, i) => {
      const n = (i + 1) * Math.sqrt(1 + 0.0004 * (i + 1) ** 2);
      partials.push(
        [n, a, tau / (1 + i * 0.6)],
        [n * 1.0015, a * 0.6, (tau * 1.5) / (1 + i * 0.6)],
      );
    });
    struck(x, r, f, partials);
  },
  epiano: (x, r, f) => {
    // Two-operator FM, the brightness dying away faster than the note.
    const tau = 1.6 * Math.sqrt(262 / f);
    for (let i = 0; i < x.length; i++) {
      const t = i / r;
      const index = 1.3 * Math.exp(-t / 0.5) + 0.2;
      const tine = 0.12 * Math.exp(-t / 0.08) * Math.sin(TAU * f * 7 * t);
      const tone = Math.sin(TAU * f * t + index * Math.sin(TAU * f * t));
      x[i] = Math.exp(-t / tau) * (tone + (f * 7 < 5500 ? tine : 0));
    }
  },
  vibes: (x, r, f) => {
    struck(x, r, f, [
      [1, 1, 1.5],
      [4, 0.22, 0.4],
      [9.9, 0.05, 0.12],
    ]);
    for (let i = 0; i < x.length; i++) (x[i] as number) *= 1 + 0.16 * Math.sin((TAU * 4.8 * i) / r);
  },
  harmonium: (x, r, f) =>
    held(x, r, f, {
      harmonics: [1, 0.5, 0.36, 0.2, 0.14, 0.08, 0.05],
      vibrato: 0,
      depth: 0,
      noise: 0.02,
      detune: 0.004,
    }),
  harmonica: (x, r, f) =>
    held(x, r, f, {
      harmonics: [1, 0.55, 0.5, 0.2, 0.18, 0.07, 0.04],
      vibrato: 5,
      depth: 0.004,
      noise: 0.12,
      detune: 0.002,
    }),
  fiddle: (x, r, f) =>
    held(x, r, f, {
      harmonics: [1, 0.55, 0.36, 0.22, 0.16, 0.1, 0.07, 0.04],
      vibrato: 5.4,
      depth: 0.006,
      noise: 0.08,
    }),
  cello: (x, r, f) =>
    held(x, r, f, {
      harmonics: [1, 0.7, 0.45, 0.28, 0.18, 0.1, 0.06],
      vibrato: 4.8,
      depth: 0.005,
      noise: 0.06,
    }),
  clarinet: (x, r, f) =>
    held(x, r, f, {
      harmonics: [1, 0.04, 0.34, 0.06, 0.14, 0.03, 0.05],
      vibrato: 4.6,
      depth: 0.003,
      noise: 0.04,
    }),
  bass: (x, r, f) => {
    // The second and third partials carry the line on a phone's speaker.
    const tau = 0.9;
    struck(x, r, f, [
      [1, 1, tau],
      [2, 0.55, tau * 0.6],
      [3, 0.25, tau * 0.35],
      [4, 0.1, tau * 0.2],
    ]);
  },
  brush: (x, r, f) => {
    // A swish (the low "note") or a light tap (the high one). Band-passed noise, soft at the top.
    const tap = f > 400;
    const rnd = noise(tap ? 5 : 3);
    let low = 0;
    let lower = 0;
    let soft = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / r;
      low += 0.75 * (rnd() - low);
      lower += 0.3 * (low - lower);
      soft += 0.8 * (low - lower - soft);
      const env = tap ? Math.exp(-t / 0.045) : Math.min(1, t / 0.12) * Math.exp(-t / 0.18);
      x[i] = soft * env;
    }
  },
};

/** One note of an instrument: no offset, ends in silence, and as strong as every other (loudness of its first half second). */
export function synthesizeNote(
  name: InstrumentName,
  midi: number,
  rate = SAMPLE_RATE,
): Float32Array {
  const x = new Float32Array(Math.ceil(INSTRUMENTS[name].seconds * rate));
  RECIPES[name](x, rate, frequencyOf(midi));
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += (x[i] as number) / x.length;
  const head = Math.min(x.length, Math.round(rate * 0.5));
  let square = 0;
  let peak = 1e-9;
  for (let i = 0; i < x.length; i++) {
    const v = (x[i] as number) - mean;
    x[i] = v;
    if (i < head) square += (v * v) / head;
    peak = Math.max(peak, Math.abs(v));
  }
  const scale = Math.min(0.2 / Math.sqrt(square || 1), 0.9 / peak);
  const rise = Math.round(rate * 0.0015);
  const fall = Math.round(rate * 0.03);
  for (let i = 0; i < x.length; i++) {
    const edge = Math.min(1, i / rise, (x.length - 1 - i) / fall);
    (x[i] as number) *= scale * edge;
  }
  return x;
}
