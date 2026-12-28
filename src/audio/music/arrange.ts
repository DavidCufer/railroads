/**
 * Turns a written piece into the notes that are played: the tune, a second voice, chords voiced so that each moves as little as it can from
 * the one before, a bass line, and brushes. Pure: the same piece always gives the same notes.
 */
import type { InstrumentName } from "./instruments";
import { parseChords, parseMelody, type Chord, type Note } from "./notation";
import type { BassLine, Comp, Part, Piece } from "./pieces";

export type Role = "lead" | "harmony" | "chord" | "pad" | "bass" | "brush";

export interface NoteEvent {
  /** Seconds from the start of the piece, and how long the key is held. */
  time: number;
  dur: number;
  /** The same in beats, for checking the writing. */
  beat: number;
  beats: number;
  midi: number;
  inst: InstrumentName;
  role: Role;
  /** 0..1, on top of the instrument's own level. */
  vel: number;
}

export interface Arrangement {
  notes: NoteEvent[];
  /** Seconds to the end of the last bar; notes may still ring after it. */
  length: number;
}

/** Chords sit between these, under the tune. */
const CHORD_LOW = 52;
const CHORD_HIGH = 67;
const BASS_LOW = 36;

/** Every way of laying the chord's notes (three of them: the root goes to the bass in a four-note chord) inside the range. */
function voicings(chord: Chord): number[][] {
  const tones = chord.tones.length > 3 ? chord.tones.slice(1) : chord.tones;
  let out: number[][] = [[]];
  for (const tone of tones) {
    const places: number[] = [];
    for (let m = CHORD_LOW; m <= CHORD_HIGH; m++) if (m % 12 === tone) places.push(m);
    out = out.flatMap((v) => places.map((m) => [...v, m]));
  }
  return out.map((v) => v.sort((a, b) => a - b));
}

/** The voicing nearest the last one, without two voices a semitone apart. */
export function voiceChord(chord: Chord, previous: readonly number[] | null): number[] {
  const from = previous ?? [55, 59, 64];
  let best: number[] = [];
  let bestCost = Infinity;
  for (const v of voicings(chord)) {
    let cost = v.reduce((sum, m, i) => sum + Math.abs(m - (from[i] ?? (from.at(-1) as number))), 0);
    for (let i = 1; i < v.length; i++) if ((v[i] as number) - (v[i - 1] as number) < 2) cost += 100;
    cost += Math.max(0, (v.at(-1) as number) - (v[0] as number) - 12) * 2;
    if (cost < bestCost) [best, bestCost] = [v, cost];
  }
  return best;
}

/** The lowest note of this pitch class from BASS_LOW upward. */
function low(pc: number, floor = BASS_LOW): number {
  return floor + ((((pc - floor) % 12) + 12) % 12);
}

interface Bar {
  start: number;
  chords: Chord[];
  melody: Note[];
  part: Part;
  next: Chord;
}

function barsOf(piece: Piece): Bar[] {
  const bars: Omit<Bar, "next">[] = [];
  for (const part of piece.form) {
    const section = piece.sections[part.section];
    if (!section) throw new Error(`${piece.id}: no section ${part.section}`);
    const chords = parseChords(section.chords, piece.meter);
    const melody = section.melody ? parseMelody(section.melody, piece.meter) : [];
    if (melody.length && melody.length !== chords.length)
      throw new Error(`${piece.id}/${part.section}: ${melody.length} bars of tune`);
    chords.forEach((c, i) =>
      bars.push({ start: bars.length * piece.meter, chords: c, melody: melody[i] ?? [], part }),
    );
  }
  return bars.map((bar, i) => ({ ...bar, next: (bars[i + 1] ?? bar).chords[0] as Chord }));
}

export function arrange(piece: Piece): Arrangement {
  const notes: NoteEvent[] = [];
  const beat = 60 / piece.bpm;
  const swing = piece.swing ?? 0.5;
  /** An off-beat eighth comes late when the piece swings. */
  const swung = (b: number): number => (Math.abs((b % 1) - 0.5) < 1e-6 ? b + swing - 0.5 : b);
  let count = 0;
  const add = (
    at: number,
    beats: number,
    midi: number,
    inst: InstrumentName,
    role: Role,
    vel: number,
  ): void => {
    const from = swung(at);
    const to = swung(at + beats);
    // No two notes quite as loud as each other.
    const human = 1 + 0.07 * Math.sin(++count * 2.399);
    notes.push({
      time: from * beat,
      dur: (to - from) * beat,
      beat: at,
      beats,
      midi,
      inst,
      role,
      vel: vel * human,
    });
  };

  let voicing: number[] | null = null;
  const bars = barsOf(piece);
  bars.forEach((bar, barIndex) => {
    const { part } = bar;
    const level = part.level ?? 1;
    const last = barIndex === bars.length - 1;

    if (part.lead)
      for (const n of bar.melody) {
        const strong = n.at === 0 || (piece.meter === 4 && n.at === 2);
        add(bar.start + n.at, n.beats, n.midi, part.lead, "lead", (strong ? 1 : 0.88) * level);
        if (part.harmony && n.beats >= 1) {
          const chord = bar.chords.filter((c) => c.at <= n.at).at(-1) as Chord;
          // Only under a note of the chord, on the next chord note at least a third down.
          if (chord.tones.includes(n.midi % 12)) {
            // Never one that rubs against another note of the chord (the B under a C major seventh).
            const rubs = (x: number): boolean =>
              chord.tones.some((t) => [1, 11].includes((x - t + 120) % 12));
            let m = n.midi - 3;
            while (!chord.tones.includes(m % 12) || rubs(m)) m--;
            add(bar.start + n.at, n.beats, m, part.harmony, "harmony", 0.45 * level);
          }
        }
      }

    for (const chord of bar.chords) {
      voicing = voiceChord(chord, voicing);
      const at = bar.start + chord.at;
      if (part.pad)
        for (const m of voicing) add(at, chord.beats * 0.98, m, part.pad, "pad", 0.3 * level);
      if (last) {
        for (const m of voicing) add(at, chord.beats, m, piece.chordInstrument, "chord", 0.6);
        add(at, chord.beats, low(chord.bass), "bass", "bass", 0.8);
        continue;
      }
      comp(part.comp, chord, voicing, at, level);
      bassLine(part.bass, chord, at, chord.at + chord.beats >= piece.meter, bar.next, level);
    }

    if (piece.brushes && part.comp !== "none" && !last) {
      for (let b = 0; b < piece.meter; b++) {
        add(bar.start + b, 0.9, 60, "brush", "brush", (b % 2 ? 0.8 : 0.45) * level);
        if (b % 2 === 1) add(bar.start + b + 0.5, 0.4, 72, "brush", "brush", 0.3 * level);
      }
    }
  });

  function comp(style: Comp, chord: Chord, v: number[], at: number, level: number): void {
    const inst = piece.chordInstrument;
    const [a, b, c] = v as [number, number, number];
    const strum = (from: number, beats: number, vel: number): void =>
      v.forEach((m, i) => add(from + i * 0.02, beats, m, inst, "chord", vel * level));
    switch (style) {
      case "waltz":
        for (let k = 1; k < chord.beats; k++) strum(at + k, 0.8, k === 1 ? 0.55 : 0.45);
        break;
      case "arpeggio": {
        const order = [a, b, c, b, a + 12, c, b, c];
        for (let k = 0; k < chord.beats * 2; k++)
          add(
            at + k * 0.5,
            0.9,
            order[k % 8] as number,
            inst,
            "chord",
            (k % 2 ? 0.42 : 0.6) * level,
          );
        break;
      }
      case "roll": {
        const order = [a, c, b, a + 12, c, b, a + 12, c];
        for (let k = 0; k < chord.beats * 2; k++)
          add(
            at + k * 0.5,
            0.6,
            order[k % 8] as number,
            inst,
            "chord",
            (k % 2 ? 0.35 : 0.52) * level,
          );
        break;
      }
      case "stride":
        for (let k = 1; k < chord.beats; k += 2) strum(at + k, 0.6, 0.5);
        break;
      case "swing":
        // The Charleston: one, and the "and" of two.
        for (let k = 0; k < chord.beats; k += 4) {
          strum(at + k, 0.6, 0.42);
          if (chord.beats > 1.5) strum(at + k + 1.5, 0.5, 0.34);
        }
        break;
      case "keys":
        strum(at, Math.min(chord.beats, 2.5), 0.55);
        if (chord.beats === 4) strum(at + 2.5, 1.5, 0.35);
        break;
      case "ostinato":
        for (let k = 0; k < chord.beats; k++)
          add(at + k, 0.5, k % 2 ? b : a, inst, "chord", (k % 2 ? 0.45 : 0.65) * level);
        break;
      case "none":
        break;
    }
  }

  function bassLine(
    style: BassLine,
    chord: Chord,
    at: number,
    endsBar: boolean,
    next: Chord,
    level: number,
  ): void {
    const root = low(chord.bass);
    const fifth = low(chord.tones[2] as number);
    const play = (from: number, beats: number, m: number, vel: number): void =>
      add(from, beats, m, "bass", "bass", vel * level);
    switch (style) {
      case "waltz":
        play(at, chord.beats > 1 ? 1.6 : 0.9, chord.beats < 3 || at % 6 < 3 ? root : fifth, 0.9);
        break;
      case "two":
        for (let k = 0; k < chord.beats; k += 2)
          play(at + k, 1.5, k % 4 === 0 ? root : fifth, k % 4 === 0 ? 0.9 : 0.75);
        break;
      case "hold":
        play(at, chord.beats * 0.95, root, 0.8);
        break;
      case "walk": {
        const third = low(chord.tones[1] as number, root);
        const goal = low(next.bass);
        const up = low(chord.tones[2] as number, root);
        // Root, up the chord, and a step into the next chord's root.
        const walk =
          chord.beats === 2 || !endsBar
            ? [root, third]
            : [root, third, up, goal + (goal > root ? -2 : 2)];
        for (let k = 0; k < chord.beats; k++)
          play(at + k, 0.92, walk[k % walk.length] as number, k === 0 ? 0.9 : 0.7);
        break;
      }
    }
  }

  notes.sort((x, y) => x.time - y.time);
  return { notes, length: bars.length * piece.meter * beat };
}
