/**
 * Plays the soundtrack with WebAudio. Notes are scheduled a little ahead on the audio clock, so the game's speed and frame rate do not touch
 * the tempo; the samples of a piece are computed one at a time between frames, before it starts. An audio context of its own: the effects
 * keep their levels and their limiter, and either can be off without the other. Silent until the first tap, and while the page is hidden.
 */
import { onPlayed, type SoundLevel } from "../engine";
import { arrange, type Arrangement, type NoteEvent } from "./arrange";
import { Director, type MusicScene } from "./director";
import { INSTRUMENTS, SAMPLE_RATE, synthesizeNote, type InstrumentName } from "./instruments";
import { MUSIC_GAIN, roomImpulse, sampleKey, sampleOf, soundingFor, TOP_HZ } from "./mix";
import { PIECES, type PieceId } from "./pieces";

const LEVELS: Record<SoundLevel, number> = { off: 0, low: 0.5, normal: 1 };
/** Seconds of notes handed to the audio clock ahead of time: a long frame is not heard. */
const AHEAD = 0.7;
const TICK_MS = 150;
/** Under these effects the music steps back, for this many seconds. */
const DUCKS: Record<string, number> = { fanfare: 2.6, alarm: 1.8, steamWhistle: 2 };
const DUCKED = 0.45;

/** One piece sounding (or fading away). */
interface Deck {
  id: PieceId;
  arrangement: Arrangement;
  keys: string[];
  trim: number;
  out: GainNode;
  echo: GainNode;
  buses: Map<InstrumentName, GainNode>;
  /** Audio-clock time of the piece's first beat; null until its samples are ready. */
  start: number | null;
  next: number;
}

let level: SoundLevel = "off";
let ctx: AudioContext | null = null;
let volume: GainNode;
let top: BiquadFilterNode;
let duck: GainNode;
let room: ConvolverNode;
let unlocked = false;
let hidden = false;
let timer: number | null = null;
let decks: Deck[] = [];
let scene: (() => MusicScene) | null = null;
let duckedUntil = 0;
const buffers = new Map<string, AudioBuffer>();
const arrangements = new Map<PieceId, Arrangement>();

function arrangementOf(id: PieceId): Arrangement {
  let a = arrangements.get(id);
  if (!a) arrangements.set(id, (a = arrange(PIECES[id])));
  return a;
}

const director = new Director((id) => arrangementOf(id).length + 2);

function context(): AudioContext | null {
  if (level === "off" || !unlocked) return null;
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor({ latencyHint: "playback" });
  volume = ctx.createGain();
  volume.gain.value = LEVELS[level];
  duck = ctx.createGain();
  top = ctx.createBiquadFilter();
  top.type = "lowpass";
  top.frequency.value = TOP_HZ;
  top.Q.value = -3; // dB: a flat shoulder, as in the offline mix
  top.connect(duck).connect(volume).connect(ctx.destination);
  room = ctx.createConvolver();
  room.normalize = false;
  const [l, r] = roomImpulse(ctx.sampleRate);
  const impulse = ctx.createBuffer(2, l.length, ctx.sampleRate);
  impulse.getChannelData(0).set(l);
  impulse.getChannelData(1).set(r);
  room.buffer = impulse;
  room.connect(top);
  return ctx;
}

function applyState(): void {
  const c = context();
  if (c && level !== "off" && !hidden) {
    volume.gain.setTargetAtTime(LEVELS[level], c.currentTime, 0.1);
    if (c.state !== "running") void c.resume().catch(() => {});
    if (timer === null && scene) timer = window.setInterval(tick, TICK_MS);
    return;
  }
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  if (ctx?.state === "running") void ctx.suspend().catch(() => {});
  if (level === "off") {
    for (const deck of decks) drop(deck);
    decks = [];
    buffers.clear();
    director.reset();
  }
}

export function setMusicLevel(next: SoundLevel): void {
  level = next;
  applyState();
}

/** Call once, with how to find out what the game is showing. */
export function initMusic(getScene: () => MusicScene): void {
  scene = getScene;
  const unlock = (): void => {
    if (unlocked) return;
    unlocked = true;
    applyState();
  };
  for (const type of ["pointerdown", "pointerup", "keydown"])
    window.addEventListener(type, unlock, { capture: true });
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    applyState();
  });
  onPlayed((name, volume) => {
    const seconds = DUCKS[name];
    if (!seconds || volume < 0.5 || !ctx || ctx.state !== "running") return;
    duckedUntil = Math.max(duckedUntil, ctx.currentTime + seconds);
    duck.gain.cancelScheduledValues(ctx.currentTime);
    duck.gain.setTargetAtTime(DUCKED, ctx.currentTime, 0.08);
    duck.gain.setTargetAtTime(1, duckedUntil, 0.5);
  });
}

function drop(deck: Deck): void {
  deck.out.disconnect();
  deck.echo.disconnect();
}

function deckFor(c: AudioContext, id: PieceId, fade: number): Deck {
  const out = c.createGain();
  const echo = c.createGain();
  out.gain.value = 0;
  echo.gain.value = 0;
  out.connect(top);
  echo.connect(room);
  const arrangement = arrangementOf(id);
  const keys = [...new Set(arrangement.notes.map((n) => sampleKey(n.inst, n.midi)))];
  for (const g of [out.gain, echo.gain]) {
    g.setValueAtTime(0, c.currentTime);
    g.linearRampToValueAtTime(1, c.currentTime + Math.max(0.05, fade));
  }
  const deck: Deck = {
    id,
    arrangement,
    keys,
    trim: PIECES[id].trim,
    out,
    echo,
    buses: new Map(),
    start: null,
    next: 0,
  };
  window.setTimeout(() => prepare(c, deck), 0);
  return deck;
}

/** Computes the missing samples one at a time, leaving the game its frames; then the piece begins. */
function prepare(c: AudioContext, deck: Deck): void {
  if (!decks.includes(deck)) return;
  const missing = deck.keys.find((k) => !buffers.has(k));
  if (missing === undefined) {
    deck.start = c.currentTime + 0.25;
    return;
  }
  const [inst, root] = missing.split(":") as [InstrumentName, string];
  const data = synthesizeNote(inst, Number(root));
  const buffer = c.createBuffer(1, data.length, SAMPLE_RATE);
  buffer.getChannelData(0).set(data);
  buffers.set(missing, buffer);
  window.setTimeout(() => prepare(c, deck), 16);
}

function fadeOut(c: AudioContext, deck: Deck, seconds: number): void {
  for (const g of [deck.out.gain, deck.echo.gain]) {
    g.cancelScheduledValues(c.currentTime);
    g.setValueAtTime(g.value, c.currentTime);
    g.linearRampToValueAtTime(0, c.currentTime + seconds);
  }
  window.setTimeout(
    () => {
      decks = decks.filter((d) => d !== deck);
      drop(deck);
      // Only what is still to be played is kept: a phone's memory is small.
      const wanted = new Set(decks.flatMap((d) => d.keys));
      for (const key of buffers.keys()) if (!wanted.has(key)) buffers.delete(key);
    },
    seconds * 1000 + 300,
  );
}

function busOf(c: AudioContext, deck: Deck, name: InstrumentName): GainNode {
  let bus = deck.buses.get(name);
  if (bus) return bus;
  const inst = INSTRUMENTS[name];
  bus = c.createGain();
  bus.gain.value = inst.gain * deck.trim * MUSIC_GAIN;
  let tail: AudioNode = bus;
  if (c.createStereoPanner) {
    const pan = c.createStereoPanner();
    pan.pan.value = inst.pan;
    tail = bus.connect(pan);
  }
  tail.connect(deck.out);
  const send = c.createGain();
  send.gain.value = inst.reverb;
  tail.connect(send).connect(deck.echo);
  deck.buses.set(name, bus);
  return bus;
}

function playNote(c: AudioContext, deck: Deck, n: NoteEvent, at: number): void {
  const buffer = buffers.get(sampleKey(n.inst, n.midi));
  if (!buffer) return;
  const { attack } = INSTRUMENTS[n.inst];
  const { hold, release } = soundingFor(n);
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = sampleOf(n).rate;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(n.vel, at + Math.min(attack, hold));
  gain.gain.setValueAtTime(n.vel, at + hold);
  gain.gain.linearRampToValueAtTime(0, at + hold + release);
  source.connect(gain).connect(busOf(c, deck, n.inst));
  source.onended = () => gain.disconnect();
  source.start(at);
  source.stop(at + hold + release + 0.02);
}

function tick(): void {
  const c = context();
  if (!c || hidden || !scene || c.state !== "running") return;
  const change = director.step(scene(), c.currentTime);
  if (change) {
    for (const deck of decks) fadeOut(c, deck, Math.max(0.3, change.fade));
    if (change.start) {
      decks.push(deckFor(c, change.start, change.fade));
    }
  }
  for (const deck of decks) {
    if (deck.start === null) continue;
    const notes = deck.arrangement.notes;
    while (deck.next < notes.length) {
      const n = notes[deck.next] as NoteEvent;
      const at = deck.start + n.time;
      if (at > c.currentTime + AHEAD) break;
      deck.next++;
      // A note whose moment has passed (a stalled tab) is left out rather than played in a heap.
      if (at > c.currentTime - 0.05) playNote(c, deck, n, Math.max(at, c.currentTime));
    }
  }
}

/** For tests: what the soundtrack is doing. */
export function musicState(): {
  level: SoundLevel;
  state: string;
  piece: PieceId | null;
  notes: number;
  ducked: boolean;
  bufferBytes: number;
} {
  return {
    level,
    state: ctx?.state ?? "none",
    piece: director.piece,
    notes: decks.reduce((sum, d) => sum + d.next, 0),
    ducked: (ctx?.currentTime ?? 0) < duckedUntil,
    bufferBytes: [...buffers.values()].reduce((sum, b) => sum + b.length * 4, 0),
  };
}
