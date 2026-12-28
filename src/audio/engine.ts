/**
 * Plays the sounds of `synth.ts` with WebAudio (SPEC §13, Phase 103). Nothing happens before the player's first tap: browsers keep a page
 * silent until then. A sound is computed the first time it is needed and kept.
 */
import { synthesize, type SoundName } from "./synth";

export type SoundLevel = "off" | "low" | "normal";

const MASTER: Record<SoundLevel, number> = { off: 0, low: 0.6, normal: 1.8 };

/** How loud each sound plays, set from its measured loudness (A-weighted) so that no kind of event stands out. */
const GAIN: Record<SoundName, number> = {
  click: 0.05,
  build: 0.29,
  station: 0.19,
  bulldoze: 0.3,
  refuse: 0.36,
  coin: 0.09,
  telegraph: 0.2,
  alarm: 0.19,
  fanfare: 0.24,
  steamWhistle: 0.22,
  steamToot: 0.19,
  dieselHorn: 0.18,
  electricHorn: 0.15,
  chuffA: 0.28,
  chuffB: 0.27,
  clack: 0.19,
  churchBell: 0.056,
  birdA: 0.013,
  birdB: 0.012,
  birdC: 0.014,
  dieselLoop: 0.3,
  electricLoop: 0.095,
  windLoop: 0.022,
  wavesLoop: 0.026,
};

/** Shortest time (seconds) between two plays: a busy month at 8x must not become a rattle. */
const MIN_GAP: Partial<Record<SoundName, number>> = {
  click: 0.04,
  coin: 0.9,
  telegraph: 4,
  alarm: 4,
  refuse: 0.25,
  steamToot: 5,
  dieselHorn: 5,
  electricHorn: 5,
  churchBell: 40,
};
const MAX_VOICES = 24;

export interface PlayOptions {
  /** 0..1, on top of the sound's own level. */
  volume?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
  /** Playback speed; also shifts the pitch. */
  rate?: number;
  /** Start time on the audio clock; now if left out. */
  at?: number;
}

let level: SoundLevel = "off";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlocked = false;
let hidden = false;
let voices = 0;
const buffers = new Map<SoundName, AudioBuffer>();
const lastPlayed = new Map<SoundName, number>();
const loops = new Map<string, Loop>();

function context(): AudioContext | null {
  if (level === "off" || !unlocked) return null;
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = MASTER[level];
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.ratio.value = 6;
  master.connect(limiter).connect(ctx.destination);
  return ctx;
}

function applyState(): void {
  const c = context();
  if (c && master && level !== "off" && !hidden) {
    master.gain.setTargetAtTime(MASTER[level], c.currentTime, 0.05);
    if (c.state !== "running") void c.resume().catch(() => {});
  } else if (ctx?.state === "running") {
    void ctx.suspend().catch(() => {});
  }
}

export function setSoundLevel(next: SoundLevel): void {
  level = next;
  applyState();
}

/** Waits for the first tap or key, and goes quiet while the page is in the background. Call once. */
export function initAudio(): void {
  const unlock = (): void => {
    unlocked = true;
    applyState();
  };
  // Capture, so the very tap that unlocks the sound can already make one.
  for (const type of ["pointerdown", "pointerup", "keydown"])
    window.addEventListener(type, unlock, { capture: true });
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    applyState();
  });
}

/** The running audio clock, or null while there is no sound (off, not yet unlocked, page hidden). */
export function audioNow(): number | null {
  const c = context();
  return c && c.state === "running" ? c.currentTime : null;
}

function bufferOf(c: AudioContext, name: SoundName): AudioBuffer {
  let b = buffers.get(name);
  if (!b) {
    const data = synthesize(name, c.sampleRate);
    b = c.createBuffer(1, data.length, c.sampleRate);
    b.getChannelData(0).set(data);
    buffers.set(name, b);
  }
  return b;
}

interface Chain {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode | null;
}

function chain(c: AudioContext, name: SoundName): Chain {
  const source = c.createBufferSource();
  source.buffer = bufferOf(c, name);
  const gain = c.createGain();
  const pan = c.createStereoPanner ? c.createStereoPanner() : null;
  source.connect(gain);
  if (pan) gain.connect(pan).connect(master as GainNode);
  else gain.connect(master as GainNode);
  return { source, gain, pan };
}

/** Whether `name` may start at `at`, given when it last did. */
export function isTooSoon(name: SoundName, at: number, last: number | undefined): boolean {
  return last !== undefined && at - last < (MIN_GAP[name] ?? 0);
}

let listener: ((name: SoundName, volume: number) => void) | null = null;

/** The soundtrack listens, to step back under a fanfare or an alarm. */
export function onPlayed(f: (name: SoundName, volume: number) => void): void {
  listener = f;
}

export function play(name: SoundName, o: PlayOptions = {}): void {
  const c = context();
  if (!c || hidden) return;
  // The first tap's own sound: the clock starts with it.
  const at = Math.max(o.at ?? 0, c.currentTime);
  if (voices >= MAX_VOICES || isTooSoon(name, at, lastPlayed.get(name))) return;
  lastPlayed.set(name, at);
  listener?.(name, o.volume ?? 1);
  const { source, gain, pan } = chain(c, name);
  gain.gain.value = GAIN[name] * (o.volume ?? 1);
  if (pan) pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
  source.playbackRate.value = o.rate ?? 1;
  voices++;
  source.onended = () => {
    voices--;
    gain.disconnect();
    pan?.disconnect();
  };
  source.start(at);
}

interface Loop extends Chain {
  name: SoundName;
}

/** Keeps a looping sound going under `key`, at this volume, side and speed; a volume of 0 fades it out and ends it. */
export function setLoop(key: string, name: SoundName, volume: number, pan = 0, rate = 1): void {
  const c = context();
  if (!c) return;
  let loop = loops.get(key);
  if (loop && (loop.name !== name || volume <= 0.001)) {
    const old = loop;
    loops.delete(key);
    old.gain.gain.setTargetAtTime(0, c.currentTime, 0.12);
    old.source.stop(c.currentTime + 0.7);
    old.source.onended = () => {
      old.gain.disconnect();
      old.pan?.disconnect();
    };
    loop = undefined;
  }
  if (volume <= 0.001) return;
  if (!loop) {
    loop = { ...chain(c, name), name };
    loop.source.loop = true;
    loop.gain.gain.value = 0;
    loop.source.start();
    loops.set(key, loop);
  }
  loop.gain.gain.setTargetAtTime(GAIN[name] * volume, c.currentTime, 0.15);
  loop.source.playbackRate.setTargetAtTime(rate, c.currentTime, 0.2);
  loop.pan?.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), c.currentTime, 0.15);
}

/** For tests: what is sounding. */
export function audioState(): {
  level: SoundLevel;
  state: string;
  loops: string[];
  played: string[];
} {
  return {
    level,
    state: ctx?.state ?? "none",
    loops: [...loops.values()].map((l) => l.name),
    played: [...lastPlayed.keys()],
  };
}
