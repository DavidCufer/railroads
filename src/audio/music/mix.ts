/**
 * How the band is mixed: the numbers the player (WebAudio) and the offline renderer (`tools/audio/renderMusic.ts`) share, the room's echo,
 * and the offline mixer itself.
 */
import type { Arrangement, NoteEvent } from "./arrange";
import {
  INSTRUMENTS,
  rootOf,
  SAMPLE_RATE,
  synthesizeNote,
  type InstrumentName,
} from "./instruments";

/** Loudness of the whole soundtrack at "Normal", chosen so it sits under the game's effects. */
export const MUSIC_GAIN = 0.47;
/** Nothing above this: it stays soft on a phone's speaker. */
export const TOP_HZ = 6000;

export function playbackRate(midi: number): number {
  return 2 ** ((midi - rootOf(midi)) / 12);
}

export function sampleKey(inst: InstrumentName, midi: number): string {
  return `${inst}:${inst === "brush" ? midi : rootOf(midi)}`;
}

/** The root and rate to play a note with. A brush has no pitch: its two "notes" are two strokes. */
export function sampleOf(n: NoteEvent): { root: number; rate: number } {
  return n.inst === "brush"
    ? { root: n.midi, rate: 1 }
    : { root: rootOf(n.midi), rate: playbackRate(n.midi) };
}

/** Seconds a note sounds, with its release, no longer than its sample. */
export function soundingFor(n: NoteEvent): { hold: number; release: number } {
  const { attack, release, seconds } = INSTRUMENTS[n.inst];
  const whole = seconds / sampleOf(n).rate;
  const hold = Math.max(attack, Math.min(n.dur, whole - release));
  return { hold, release };
}

/** A small room: dying noise, different in each ear, its top taken off. */
export function roomImpulse(rate: number): [Float32Array, Float32Array] {
  const side = (seed: number): Float32Array => {
    let s = seed;
    const x = new Float32Array(Math.round(rate * 1.1));
    let low = 0;
    const from = Math.round(rate * 0.012);
    for (let i = from; i < x.length; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      low += 0.35 * ((s >>> 0) / 2147483648 - 1 - low);
      x[i] =
        low * Math.exp(-(i - from) / (rate * 0.28)) * Math.min(1, (x.length - i) / (rate * 0.1));
    }
    let energy = 0;
    for (const v of x) energy += v * v;
    const scale = 0.7 / Math.sqrt(energy);
    for (let i = 0; i < x.length; i++) (x[i] as number) *= scale;
    return x;
  };
  return [side(9127), side(40503)];
}

/** Equal-power panning, as a StereoPannerNode does it for a mono source. */
export function panGains(pan: number): [number, number] {
  const a = ((pan + 1) / 2) * (Math.PI / 2);
  return [Math.cos(a), Math.sin(a)];
}

function fft(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = i; k < i + len / 2; k++) {
        const m = k + len / 2;
        const vr = (re[m] as number) * cr - (im[m] as number) * ci;
        const vi = (re[m] as number) * ci + (im[m] as number) * cr;
        re[m] = (re[k] as number) - vr;
        im[m] = (im[k] as number) - vi;
        (re[k] as number) += vr;
        (im[k] as number) += vi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

/** Adds `x` convolved with `ir` into `out` (overlap-add). */
function convolveInto(out: Float32Array, x: Float32Array, ir: Float32Array): void {
  let n = 1;
  while (n < ir.length * 2) n <<= 1;
  const block = n - ir.length + 1;
  const hr = new Float32Array(n);
  const hi = new Float32Array(n);
  hr.set(ir);
  fft(hr, hi, false);
  for (let from = 0; from < x.length; from += block) {
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    re.set(x.subarray(from, Math.min(x.length, from + block)));
    fft(re, im, false);
    for (let i = 0; i < n; i++) {
      const r = (re[i] as number) * (hr[i] as number) - (im[i] as number) * (hi[i] as number);
      im[i] = (re[i] as number) * (hi[i] as number) + (im[i] as number) * (hr[i] as number);
      re[i] = r;
    }
    fft(re, im, true);
    for (let i = 0; i < n && from + i < out.length; i++)
      (out[from + i] as number) += (re[i] as number) / n;
  }
}

/** The second-order low-pass of a BiquadFilterNode (Q 0.7). */
function lowpass(x: Float32Array, rate: number, freq: number): void {
  const w = (2 * Math.PI * freq) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / 1.4;
  const b = (1 - cos) / 2 / (1 + alpha);
  const a1 = (-2 * cos) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number;
    const y = b * (v + 2 * x1 + x2) - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, v, y1, y];
    x[i] = y;
  }
}

export interface Rendered {
  left: Float32Array;
  right: Float32Array;
  rate: number;
}

/** A whole piece as the player would sound it, for the tool and the tests. `samples` may be shared between calls. */
export function renderPiece(
  arrangement: Arrangement,
  trim: number,
  rate = 44100,
  samples = new Map<string, Float32Array>(),
): Rendered {
  const length = Math.ceil((arrangement.length + 2.5) * rate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const send = [new Float32Array(length), new Float32Array(length)] as const;
  for (const n of arrangement.notes) {
    const inst = INSTRUMENTS[n.inst];
    const { root, rate: speed } = sampleOf(n);
    const key = sampleKey(n.inst, n.midi);
    let data = samples.get(key);
    if (!data) samples.set(key, (data = synthesizeNote(n.inst, root)));
    const { hold, release } = soundingFor(n);
    const [gl, gr] = panGains(inst.pan);
    const peak = inst.gain * n.vel * trim * MUSIC_GAIN;
    const from = Math.round(n.time * rate);
    const count = Math.round((hold + release) * rate);
    for (let i = 0; i < count && from + i < length; i++) {
      const t = i / rate;
      const env =
        Math.min(1, t / inst.attack) * Math.min(1, Math.max(0, (hold + release - t) / release));
      const at = t * speed * SAMPLE_RATE;
      const k = at | 0;
      if (k + 1 >= data.length) break;
      const a = data[k] as number;
      const v = (a + ((data[k + 1] as number) - a) * (at - k)) * env * peak;
      (left[from + i] as number) += v * gl;
      (right[from + i] as number) += v * gr;
      (send[0][from + i] as number) += v * gl * inst.reverb;
      (send[1][from + i] as number) += v * gr * inst.reverb;
    }
  }
  const ir = roomImpulse(rate);
  convolveInto(left, send[0], ir[0]);
  convolveInto(right, send[1], ir[1]);
  lowpass(left, rate, TOP_HZ);
  lowpass(right, rate, TOP_HZ);
  return { left, right, rate };
}
