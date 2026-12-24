/**
 * Every sound of the game, computed as samples (SPEC §1: no audio files; Phase 103). Pure functions of the sample rate, so each can be measured
 * in a test; `engine.ts` plays them. Built from decaying partials (iron, bells), filtered noise (steam, wind) and rich tones (whistles, horns).
 */

export type SoundName =
  | "click"
  | "build"
  | "station"
  | "bulldoze"
  | "refuse"
  | "coin"
  | "telegraph"
  | "alarm"
  | "fanfare"
  | "steamWhistle"
  | "steamToot"
  | "dieselHorn"
  | "electricHorn"
  | "chuffA"
  | "chuffB"
  | "clack"
  | "churchBell"
  | "birdA"
  | "birdB"
  | "birdC"
  | "dieselLoop"
  | "electricLoop"
  | "windLoop"
  | "wavesLoop";

const TAU = Math.PI * 2;

/** Repeatable white noise in [-1, 1]. */
function noiseSource(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}

type FilterKind = "low" | "high" | "band";

/** A second-order filter (RBJ cookbook), run in place. */
function filter(x: Float32Array, rate: number, kind: FilterKind, freq: number, q = 0.7): void {
  const w = (TAU * Math.min(freq, rate * 0.45)) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  let b0: number;
  let b1: number;
  if (kind === "band") {
    b0 = alpha;
    b1 = 0;
  } else {
    b1 = kind === "low" ? 1 - cos : -(1 + cos);
    b0 = Math.abs(b1) / 2;
  }
  const b2 = kind === "band" ? -alpha : b0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number;
    const y = (b0 * v + b1 * x1 + b2 * x2 + 2 * cos * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
}

/** Seconds of sound being mixed. */
class Track {
  readonly data: Float32Array;
  constructor(
    readonly rate: number,
    seconds: number,
  ) {
    this.data = new Float32Array(Math.ceil(rate * seconds));
  }

  add(at: number, seconds: number, f: (t: number) => number): this {
    const from = Math.floor(at * this.rate);
    const n = Math.min(Math.ceil(seconds * this.rate), this.data.length - from);
    for (let i = 0; i < n; i++) (this.data[from + i] as number) += f(i / this.rate);
    return this;
  }

  /** Filtered noise with its own loudness curve. */
  noise(
    at: number,
    seconds: number,
    seed: number,
    kind: FilterKind,
    freq: number,
    q: number,
    env: (t: number) => number,
  ): this {
    const x = new Float32Array(Math.ceil(seconds * this.rate));
    const rnd = noiseSource(seed);
    for (let i = 0; i < x.length; i++) x[i] = rnd();
    filter(x, this.rate, kind, freq, q);
    return this.add(at, seconds, (t) => (x[Math.round(t * this.rate)] ?? 0) * env(t));
  }

  /** Struck metal or wood: partials that die away, the high ones first. */
  struck(at: number, seconds: number, partials: ReadonlyArray<[number, number]>, gain = 1): this {
    for (const [freq, amp] of partials) {
      const tau = (seconds / 7) * Math.sqrt((partials[0] as [number, number])[0] / freq);
      this.add(at, seconds, (t) => {
        const attack = Math.min(1, t / 0.0015);
        return gain * amp * attack * Math.exp(-t / tau) * Math.sin(TAU * freq * t);
      });
    }
    return this;
  }

  filter(kind: FilterKind, freq: number, q = 0.7): this {
    filter(this.data, this.rate, kind, freq, q);
    return this;
  }

  /** The sound coming back from the hills: a few duller, quieter repeats. */
  echo(delays: ReadonlyArray<[number, number]>): this {
    const wet = this.data.slice();
    filter(wet, this.rate, "low", 1400);
    for (const [seconds, gain] of delays) {
      const d = Math.round(seconds * this.rate);
      for (let i = this.data.length - 1; i >= d; i--)
        (this.data[i] as number) += (wet[i - d] as number) * gain;
    }
    return this;
  }

  /** Peak at 0.9, no offset, and no click at either end. */
  done(): Float32Array {
    const x = this.data;
    const fade = Math.min(x.length, Math.round(this.rate * 0.008));
    for (let i = 0; i < fade; i++) (x[x.length - 1 - i] as number) *= i / fade;
    return level(x);
  }

  /** The same for a loop: its last `cross` seconds are blended into its start, so it repeats without a seam. */
  loop(cross: number): Float32Array {
    const n = Math.round(cross * this.rate);
    const len = this.data.length - n;
    const out = this.data.slice(0, len);
    for (let i = 0; i < n; i++) {
      const k = i / n;
      out[i] =
        (this.data[i] as number) * Math.sqrt(k) + (this.data[len + i] as number) * Math.sqrt(1 - k);
    }
    return level(out);
  }
}

function level(x: Float32Array): Float32Array {
  let peak = 1e-6;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < x.length; i++) (x[i] as number) *= 0.9 / peak;
  return x;
}

/** Rises in `a`, holds, and falls away over the last `r` of `len` seconds. */
function swell(t: number, len: number, a: number, r: number): number {
  const up = Math.min(1, t / a);
  const down = Math.min(1, Math.max(0, (len - t) / r));
  return up * up * (3 - 2 * up) * down * down * (3 - 2 * down);
}

const IRON: ReadonlyArray<[number, number]> = [
  [1180, 1],
  [2070, 0.7],
  [3310, 0.45],
  [4690, 0.25],
];

function bellPartials(f: number): Array<[number, number]> {
  return [
    [f * 0.5, 0.35],
    [f, 1],
    [f * 1.19, 0.5],
    [f * 1.5, 0.35],
    [f * 2, 0.45],
    [f * 2.74, 0.2],
    [f * 3.76, 0.1],
  ];
}

function hammer(t: Track, at: number, gain: number, pitch: number): void {
  t.struck(
    at,
    0.22,
    IRON.map(([f, a]) => [f * pitch, a * 0.5]),
    gain,
  );
  t.noise(
    at,
    0.05,
    7 + Math.round(at * 100),
    "band",
    2600,
    0.8,
    (s) => gain * Math.exp(-s / 0.008),
  );
  t.struck(at, 0.12, [[170, 0.6]], gain);
}

/** A whistle or a horn: pipes that sound together. */
function pipes(
  t: Track,
  at: number,
  len: number,
  notes: readonly number[],
  o: {
    harmonics: readonly number[];
    attack: number;
    release: number;
    bend: number;
    breath: number;
  },
): void {
  notes.forEach((f, n) => {
    const own = f * (1 + (n - 1) * 0.0012); // never quite in tune
    let phase = n * 1.7;
    let last = 0;
    t.add(at, len, (s) => {
      // The pitch climbs as the steam comes up, and sags as it is shut off.
      const up = 1 - o.bend * Math.exp(-s / (o.attack * 0.6));
      const down = 1 - o.bend * 0.6 * Math.max(0, 1 - (len - s) / o.release) ** 2;
      const wobble = 1 + 0.0025 * Math.sin(TAU * 5.3 * s + n);
      phase += TAU * own * up * down * wobble * (s - last);
      last = s;
      let v = 0;
      o.harmonics.forEach((a, h) => (v += a * Math.sin(phase * (h + 1))));
      return (v / notes.length) * swell(s, len, o.attack, o.release);
    });
  });
  if (o.breath > 0)
    t.noise(at, len, 91, "band", (notes[notes.length - 1] as number) * 3, 0.6, (s) => {
      const hiss = 1 + 1.5 * Math.exp(-s / 0.05);
      return o.breath * hiss * swell(s, len, o.attack * 0.4, o.release);
    });
}

const STEAM_NOTES = [349, 440, 523, 622]; // a four-chime whistle
const STEAM_PIPE = { harmonics: [1, 0.22, 0.1, 0.03], attack: 0.09, bend: 0.12, breath: 0.35 };
const HILLS: ReadonlyArray<[number, number]> = [
  [0.21, 0.28],
  [0.37, 0.18],
  [0.61, 0.1],
];

function chuff(rate: number, seed: number, bright: number): Float32Array {
  const t = new Track(rate, 0.3);
  t.noise(0, 0.3, seed, "low", bright, 0.9, (s) => Math.min(1, s / 0.012) * Math.exp(-s / 0.06));
  t.noise(0, 0.2, seed + 1, "band", bright * 2.4, 0.7, (s) => 0.35 * Math.exp(-s / 0.03));
  t.add(0, 0.2, (s) => 0.35 * Math.min(1, s / 0.01) * Math.exp(-s / 0.05) * Math.sin(TAU * 72 * s));
  return t.done();
}

/** A short whistled phrase: [start, length, from Hz, to Hz]. */
function bird(rate: number, notes: ReadonlyArray<[number, number, number, number]>): Float32Array {
  const end = notes.reduce((m, [at, len]) => Math.max(m, at + len), 0);
  const t = new Track(rate, end + 0.5);
  for (const [at, len, from, to] of notes) {
    let phase = 0;
    let last = 0;
    t.add(at, len, (s) => {
      const f = from + (to - from) * (s / len) + 60 * Math.sin(TAU * 28 * s);
      phase += TAU * f * (s - last);
      last = s;
      return Math.sin(phase) * swell(s, len, len * 0.3, len * 0.5);
    });
  }
  return t
    .echo([
      [0.09, 0.25],
      [0.17, 0.15],
    ])
    .done();
}

const RECIPES: Record<SoundName, (rate: number) => Float32Array> = {
  click: (r) =>
    new Track(r, 0.05)
      .struck(0, 0.04, [
        [900, 1],
        [2100, 0.35],
      ])
      .done(),
  build: (r) => {
    const t = new Track(r, 0.85);
    hammer(t, 0, 0.8, 1);
    hammer(t, 0.19, 0.95, 1.03);
    hammer(t, 0.4, 1, 0.98);
    return t.done();
  },
  station: (r) => {
    const t = new Track(r, 1.9);
    hammer(t, 0, 0.6, 0.8);
    hammer(t, 0.17, 0.7, 0.84);
    t.struck(0.42, 1.4, bellPartials(784), 0.6);
    return t.done();
  },
  bulldoze: (r) => {
    const t = new Track(r, 0.75);
    [0, 0.07, 0.16, 0.22, 0.33, 0.46].forEach((at, i) =>
      t.noise(at, 0.2, 31 + i, "band", 380 + 170 * (i % 3), 0.8, (s) => {
        return (1 - i * 0.12) * Math.min(1, s / 0.004) * Math.exp(-s / 0.045);
      }),
    );
    t.struck(0, 0.4, [[110, 0.22]]);
    return t.done();
  },
  refuse: (r) => {
    const t = new Track(r, 0.36);
    for (const at of [0, 0.13])
      t.struck(at, 0.2, [
        [165, 1],
        [410, 0.3],
        [730, 0.12],
      ]);
    return t.done();
  },
  coin: (r) => {
    const t = new Track(r, 0.7);
    const ping: Array<[number, number]> = [
      [1, 1],
      [2.32, 0.35],
      [3.9, 0.12],
    ];
    t.struck(
      0,
      0.3,
      ping.map(([f, a]): [number, number] => [f * 1319, a * 0.6]),
    );
    t.struck(
      0.075,
      0.6,
      ping.map(([f, a]): [number, number] => [f * 1760, a]),
    );
    return t.done();
  },
  telegraph: (r) => {
    // "R", then "R": received. A sounder makes a click when the key goes down and a duller clack when it comes up.
    const t = new Track(r, 1.1);
    const dot = 0.055;
    let at = 0;
    for (const sign of [1, 3, 1, 0, 1, 3, 1]) {
      if (sign === 0) {
        at += dot * 2;
        continue;
      }
      t.struck(at, 0.05, [
        [2350, 1],
        [3900, 0.5],
        [640, 0.5],
      ]);
      t.struck(at + dot * sign, 0.05, [
        [1500, 0.7],
        [2700, 0.3],
        [420, 0.5],
      ]);
      at += dot * (sign + 1);
    }
    return t.done();
  },
  alarm: (r) => {
    const t = new Track(r, 1.5);
    for (const at of [0, 0.24, 0.48]) t.struck(at, 1, bellPartials(622), 0.8);
    return t.done();
  },
  fanfare: (r) => {
    const t = new Track(r, 2.4);
    const brass = { harmonics: [1, 0.7, 0.5, 0.32, 0.2, 0.12, 0.07], bend: 0.02, breath: 0 };
    const play = (at: number, len: number, notes: readonly number[]): void =>
      pipes(t, at, len, notes, { ...brass, attack: 0.03, release: Math.min(0.5, len * 0.5) });
    play(0, 0.16, [392, 294]);
    play(0.17, 0.16, [392, 294]);
    play(0.34, 0.2, [523, 392]);
    play(0.56, 1.3, [659, 523, 392]);
    return t.filter("low", 3200).echo(HILLS).done();
  },
  steamWhistle: (r) => {
    const t = new Track(r, 2.5);
    pipes(t, 0, 0.45, STEAM_NOTES, { ...STEAM_PIPE, release: 0.12 });
    pipes(t, 0.58, 1.1, STEAM_NOTES, { ...STEAM_PIPE, release: 0.35 });
    return t.echo(HILLS).done();
  },
  steamToot: (r) => {
    const t = new Track(r, 1.3);
    pipes(t, 0, 0.42, STEAM_NOTES, { ...STEAM_PIPE, release: 0.16 });
    return t.echo(HILLS).done();
  },
  dieselHorn: (r) => {
    const t = new Track(r, 1.7);
    pipes(t, 0, 0.85, [311, 370, 466], {
      harmonics: [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12],
      attack: 0.05,
      release: 0.12,
      bend: 0.03,
      breath: 0.05,
    });
    return t.filter("low", 2400).echo(HILLS).done();
  },
  electricHorn: (r) => {
    const t = new Track(r, 1.5);
    const o = { harmonics: [1, 0.5, 0.35, 0.15, 0.08], attack: 0.03, bend: 0.01, breath: 0.03 };
    pipes(t, 0, 0.3, [494, 622], { ...o, release: 0.06 });
    pipes(t, 0.32, 0.42, [392, 494], { ...o, release: 0.12 });
    return t.filter("low", 2600).echo(HILLS).done();
  },
  chuffA: (r) => chuff(r, 11, 950),
  chuffB: (r) => chuff(r, 23, 720),
  clack: (r) => {
    const t = new Track(r, 0.26);
    for (const [at, g] of [
      [0, 1],
      [0.085, 0.75],
    ] as const) {
      t.noise(at, 0.08, 41, "band", 750, 1.2, (s) => 1.4 * g * Math.exp(-s / 0.012));
      t.struck(at, 0.1, [[150, 0.6]], g);
    }
    return t.done();
  },
  churchBell: (r) => {
    const t = new Track(r, 4.6);
    t.struck(0, 3, bellPartials(415), 1);
    t.struck(1.5, 3, bellPartials(415), 0.9);
    return t.filter("low", 1800).echo(HILLS).done();
  },
  birdA: (r) =>
    bird(r, [
      [0, 0.12, 3300, 3900],
      [0.17, 0.1, 3900, 3300],
      [0.31, 0.16, 3100, 4200],
    ]),
  birdB: (r) =>
    bird(r, [
      [0, 0.07, 4300, 3700],
      [0.1, 0.07, 4300, 3700],
      [0.2, 0.07, 4300, 3700],
      [0.3, 0.2, 3500, 2900],
    ]),
  birdC: (r) =>
    bird(r, [
      [0, 0.24, 2700, 2500],
      [0.32, 0.3, 2150, 2050],
    ]),
  dieselLoop: (r) => {
    const t = new Track(r, 2.25);
    const rnd = noiseSource(5);
    // Each firing stroke is a little stronger or weaker than the last.
    const strokes = Array.from({ length: 120 }, () => 0.8 + 0.2 * rnd());
    t.add(0, 2.25, (s) => {
      const k = s * 40;
      const x = k % 1;
      return (strokes[Math.floor(k) % 80] as number) * Math.exp(-x * 5) * Math.sin(TAU * x * 2.5);
    });
    // A phone's speaker plays nothing below 300 Hz: the clatter of each stroke carries the engine there.
    t.noise(0, 2.25, 6, "band", 620, 0.8, (s) => 1.6 * Math.exp(-((s * 40) % 1) * 4));
    return t.filter("low", 1500).filter("high", 45).loop(0.25);
  },
  electricLoop: (r) => {
    const t = new Track(r, 2.25);
    [
      [100, 0.5],
      [200, 0.5],
      [400, 0.4],
      [600, 0.3],
      [820, 0.2],
    ].forEach(([f, a]) => t.add(0, 2.25, (s) => (a as number) * Math.sin(TAU * (f as number) * s)));
    t.noise(0, 2.25, 8, "band", 900, 0.6, () => 0.25);
    return t.loop(0.25);
  },
  windLoop: (r) => {
    const t = new Track(r, 9);
    t.noise(0, 9, 13, "low", 420, 0.6, (s) => 0.7 + 0.3 * Math.sin((TAU * s) / 8));
    t.noise(0, 9, 14, "band", 700, 0.8, (s) => 0.25 + 0.2 * Math.sin((TAU * s) / 4 + 1));
    return t.loop(1);
  },
  wavesLoop: (r) => {
    const t = new Track(r, 10);
    // Two swells per loop; each breaks quickly and drains slowly.
    const wave = (s: number): number => {
      const x = (s % 4.5) / 4.5;
      return 0.18 + (x < 0.3 ? (x / 0.3) ** 2 : Math.exp(-(x - 0.3) * 4.5));
    };
    t.noise(0, 10, 17, "low", 900, 0.5, wave);
    t.noise(0, 10, 18, "band", 2400, 0.5, (s) => 0.35 * wave(s) ** 2);
    return t.loop(1);
  },
};

export const SOUND_NAMES = Object.keys(RECIPES) as SoundName[];

export function synthesize(name: SoundName, rate: number): Float32Array {
  return RECIPES[name](rate);
}
