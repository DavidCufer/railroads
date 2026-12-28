/**
 * The soundtrack, written out: original tunes for the title, for five ages of the railway and for money trouble. One motif returns in all of
 * them: up a fourth, up a third, down a step ("D G B A").
 */
import type { InstrumentName } from "./instruments";

export type PieceId = "title" | "parlour" | "ballad" | "rag" | "swing" | "modern" | "trouble";

export type Comp =
  "waltz" | "arpeggio" | "roll" | "stride" | "swing" | "keys" | "ostinato" | "none";
export type BassLine = "waltz" | "two" | "walk" | "hold";

export interface Section {
  /** Bars separated by "|". */
  chords: string;
  /** Left out for an introduction without a tune. */
  melody?: string;
}

export interface Part {
  section: string;
  lead?: InstrumentName;
  comp: Comp;
  bass: BassLine;
  /** A second voice under the tune, on chord notes. */
  harmony?: InstrumentName;
  /** Held chords behind. */
  pad?: InstrumentName;
  /** Loudness of this part against the others; 1 if left out. */
  level?: number;
}

export interface Piece {
  id: PieceId;
  title: string;
  bpm: number;
  /** Beats in a bar. */
  meter: 3 | 4;
  /** Where the off-beat eighth falls: 0.5 straight, more swings. */
  swing?: number;
  brushes?: boolean;
  /** The instrument that plays the accompaniment's chords. */
  chordInstrument: InstrumentName;
  /** Evens out the loudness between pieces (measured with tools/audio/renderMusic.ts). */
  trim: number;
  sections: Record<string, Section>;
  form: Part[];
}

const title: Piece = {
  id: "title",
  title: "Homeward Platform",
  bpm: 84,
  meter: 3,
  chordInstrument: "guitar",
  trim: 1.0,
  sections: {
    intro: { chords: "G | Em | C | D7" },
    a: {
      chords: "G | G | Am | Em | C | G | Am:2 D7:1 | D | G | G | C | C | G/D | Em | D7 | G",
      melody: `D4 G4:1.5 B4:0.5 | A4:2 G4 | E4 A4:1.5 C5:0.5 | B4:2 G4 |
        C5:1.5 B4:0.5 A4 | D5:2 B4 | C5 B4 A4 | A4:2 r |
        D4 G4:1.5 B4:0.5 | A4:2 G4 | E4 G4:1.5 C5:0.5 | E5:2 D5 |
        D5:1.5 B4:0.5 G4 | G4:2 B4 | A4 C5 F#4 | G4:2 r`,
    },
    b: {
      chords: "C | D | Bm | Em | Am | D7 | G | D7",
      melody: `E5:2 C5 | D5:2 A4 | B4 D5 F#5 | E5:2 B4 |
        C5:1.5 B4:0.5 A4 | A4 B4 C5 | B4:2 G4 | A4:2 r`,
    },
    coda: { chords: "C | G/D | D7 | G", melody: "E5:2 C5 | D4 G4 B4 | A4:3 | G4:3" },
  },
  form: [
    { section: "intro", comp: "waltz", bass: "waltz", level: 0.8 },
    { section: "a", lead: "clarinet", comp: "waltz", bass: "waltz" },
    { section: "b", lead: "fiddle", comp: "waltz", bass: "waltz", pad: "harmonium" },
    { section: "a", lead: "fiddle", comp: "waltz", bass: "waltz", harmony: "clarinet" },
    { section: "coda", lead: "clarinet", comp: "waltz", bass: "waltz", pad: "harmonium" },
  ],
};

const parlour: Piece = {
  id: "parlour",
  title: "The Kitchen Lamp",
  bpm: 92,
  meter: 4,
  chordInstrument: "guitar",
  trim: 0.97,
  sections: {
    intro: { chords: "D | G | D | A7" },
    a: {
      chords: "D | G | D | A7 | D | G | Em:2 A7:2 | D",
      melody: `A4 D5 F#5:1.5 E5:0.5 | D5:1.5 B4:0.5 G4 B4 | A4:1.5 B4:0.5 A4 F#4 | E4:2 G4 A4 |
        F#4 A4 D5:1.5 F#5:0.5 | G5:1.5 F#5:0.5 E5 D5 | E5 B4 C#5 E5 | D5:3 r`,
    },
    b: {
      chords: "Bm | G | D | A | Bm | G | Em7 | A7",
      melody: `F#5:2 D5 B4 | G5:2 D5 B4 | F#5:1.5 E5:0.5 D5 A4 | C#5:2 E5 r |
        D5 C#5 B4 F#4 | B4:1.5 C#5:0.5 D5 G5 | G5:1.5 F#5:0.5 E5 B4 | C#5:2 A4 r`,
    },
    end: { chords: "G:2 A7:2 | D", melody: "B4 D5 C#5 E5 | D5:4" },
  },
  form: [
    { section: "intro", comp: "arpeggio", bass: "two", level: 0.8 },
    { section: "a", lead: "fiddle", comp: "arpeggio", bass: "two" },
    { section: "a", lead: "fiddle", comp: "arpeggio", bass: "two", pad: "harmonium" },
    { section: "b", lead: "harmonium", comp: "arpeggio", bass: "two" },
    { section: "a", lead: "fiddle", comp: "arpeggio", bass: "two", harmony: "harmonium" },
    { section: "b", lead: "fiddle", comp: "arpeggio", bass: "two", pad: "harmonium" },
    { section: "a", lead: "fiddle", comp: "arpeggio", bass: "two", harmony: "harmonium" },
    { section: "end", lead: "fiddle", comp: "arpeggio", bass: "two" },
  ],
};

const ballad: Piece = {
  id: "ballad",
  title: "Long Grade West",
  bpm: 84,
  meter: 4,
  chordInstrument: "banjo",
  trim: 1.02,
  sections: {
    intro: { chords: "A | D | A | E7" },
    a: {
      chords: "A | A | D | A | F#m | D | E7 | A",
      melody: `E4 A4 C#5:1.5 B4:0.5 | A4:3 r | F#4 A4 D5:1.5 C#5:0.5 | C#5:2 A4 r |
        C#5 C#5:0.5 D5:0.5 E5:2 | D5:1.5 C#5:0.5 B4 A4 | B4:1.5 C#5:0.5 B4 G#4 | A4:3 r`,
    },
    b: {
      chords: "D | A | E | A | D | A | B7 | E7",
      melody: `A4:2 D5 F#5 | E5:2 C#5 A4 | B4 G#4 B4 E5 | C#5:3 r |
        F#5:1.5 E5:0.5 D5 A4 | C#5:1.5 B4:0.5 A4 E4 | F#4:2 A4 B4 | D5 B4 G#4 r`,
    },
    end: { chords: "D:2 E7:2 | A", melody: "F#4 A4 G#4 B4 | A4:4" },
  },
  form: [
    { section: "intro", comp: "roll", bass: "two", level: 0.8 },
    { section: "a", lead: "harmonica", comp: "roll", bass: "two" },
    { section: "a", lead: "harmonica", comp: "roll", bass: "two", harmony: "guitar" },
    { section: "b", lead: "fiddle", comp: "roll", bass: "two" },
    { section: "a", lead: "guitar", comp: "roll", bass: "two", pad: "harmonium" },
    { section: "b", lead: "harmonica", comp: "roll", bass: "two", pad: "harmonium" },
    { section: "a", lead: "harmonica", comp: "roll", bass: "two", harmony: "guitar" },
    { section: "end", lead: "harmonica", comp: "roll", bass: "two" },
  ],
};

const rag: Piece = {
  id: "rag",
  title: "Signal Box Rag",
  bpm: 84,
  meter: 4,
  swing: 0.56,
  chordInstrument: "piano",
  trim: 0.82,
  sections: {
    intro: { chords: "C | A7 | D7 | G7" },
    a: {
      chords: "C | A7 | D7 | G7 | C | F | D7:2 G7:2 | C",
      melody: `G4:0.5 C5 E5:0.5 D5:0.5 C5:0.5 E5 | C#5:0.5 E5 G5:0.5 E5 C#5 |
        F#5:0.5 A5 F#5:0.5 D5 C5 | F5:1.5 D5:0.5 B4 G4 |
        G4:0.5 C5 E5:0.5 D5:0.5 C5:0.5 G5 | A5:1.5 F5:0.5 C5 D5 |
        F#5:0.5 D5 A4:0.5 B4:0.5 D5 G4:0.5 | C5:2 r:2`,
    },
    b: {
      chords: "F | F | C | C | D7 | G7 | C:2 A7:2 | D7:2 G7:2",
      melody: `C5:0.5 F5 A5:0.5 G5 F5 | A5:1.5 F5:0.5 C5:2 | G4:0.5 C5 E5:0.5 G5 E5 | E5:3 r |
        A4:0.5 D5 F#5:0.5 A5 F#5 | F5:1.5 G5:0.5 D5 B4 | E5:0.5 G5 E5:0.5 C#5 E5 |
        D5 F#5 F5 D5`,
    },
    end: { chords: "F:2 G7:2 | C", melody: "A4 C5 B4 D5 | C5:4" },
  },
  form: [
    { section: "intro", comp: "stride", bass: "two", level: 0.8 },
    { section: "a", lead: "piano", comp: "stride", bass: "two" },
    { section: "a", lead: "piano", comp: "stride", bass: "two", harmony: "piano" },
    { section: "b", lead: "clarinet", comp: "stride", bass: "two" },
    { section: "a", lead: "piano", comp: "stride", bass: "two" },
    { section: "b", lead: "piano", comp: "stride", bass: "two", pad: "clarinet" },
    { section: "a", lead: "clarinet", comp: "stride", bass: "two", harmony: "piano" },
    { section: "end", lead: "piano", comp: "stride", bass: "two" },
  ],
};

const swing: Piece = {
  id: "swing",
  title: "Night Mail",
  bpm: 96,
  meter: 4,
  swing: 0.64,
  brushes: true,
  chordInstrument: "piano",
  trim: 0.84,
  sections: {
    intro: { chords: "F6 | Dm7 | Gm7 | C7" },
    a: {
      chords: "F6 | Dm7 | Gm7 | C7 | Am7 | Dm7 | Gm7:2 C7:2 | F6",
      melody: `C4 F4 A4:1.5 G4:0.5 | F4:3 r | D4 G4 Bb4:1.5 A4:0.5 | G4:2 E4 r |
        E4 A4 C5:1.5 A4:0.5 | C5:1.5 A4:0.5 F4:2 | Bb4 D5 C5 E4 | F4:3 r`,
    },
    b: {
      chords: "Bb6 | Bbm6 | Am7 | D7 | Gm7 | G7 | Gm7 | C7",
      melody: `D5:2 Bb4 F4 | Db5:2 Bb4 F4 | C5:1.5 A4:0.5 E4 G4 | F#4:2 A4 C5 |
        Bb4:3 G4 | B4:1.5 A4:0.5 G4 F4 | D5 C5 Bb4 G4 | Bb4 G4 E4 r`,
    },
    end: { chords: "Gm7:2 C7:2 | F6", melody: "Bb4 A4 G4 E4 | F4:4" },
  },
  form: [
    { section: "intro", comp: "swing", bass: "walk", level: 0.8 },
    { section: "a", lead: "vibes", comp: "swing", bass: "walk" },
    { section: "a", lead: "clarinet", comp: "swing", bass: "walk" },
    { section: "b", lead: "vibes", comp: "swing", bass: "walk" },
    { section: "a", lead: "clarinet", comp: "swing", bass: "walk", harmony: "vibes" },
    { section: "b", lead: "clarinet", comp: "swing", bass: "walk" },
    { section: "a", lead: "vibes", comp: "swing", bass: "walk", harmony: "clarinet" },
    { section: "end", lead: "vibes", comp: "swing", bass: "walk" },
  ],
};

const modern: Piece = {
  id: "modern",
  title: "Open Line",
  bpm: 76,
  meter: 4,
  swing: 0.54,
  brushes: true,
  chordInstrument: "epiano",
  trim: 0.75,
  sections: {
    intro: { chords: "Bb6 | Gm7 | Ebmaj7 | F7" },
    a: {
      chords: "Bb6 | Gm7 | Ebmaj7 | F | Bb6 | Gm7 | Cm7:2 F7:2 | Bb6",
      melody: `F4 Bb4 D5:1.5 C5:0.5 | Bb4:3 r | G4 Bb4 D5:2 | C5:2 A4 r |
        F4 Bb4 D5:1.5 F5:0.5 | F5:2 D5 Bb4 | Eb5 G4 A4 C5 | Bb4:3 r`,
    },
    b: {
      chords: "Ebmaj7 | Dm7 | Cm7 | F7 | Ebmaj7 | Dm7 | Gm7 | Cm7:2 F7:2",
      melody: `G5:2 D5:2 | F5:2 C5:2 | Eb5:1.5 D5:0.5 C5 G4 | A4:3 r |
        Bb4 D5 G5:2 | F5:1.5 D5:0.5 A4:2 | Bb4:1.5 C5:0.5 D5 F5 | Eb5:2 C5 r`,
    },
    end: { chords: "Cm7:2 F7:2 | Bb6", melody: "Eb5 D5 C5 A4 | Bb4:4" },
  },
  form: [
    { section: "intro", comp: "keys", bass: "hold", level: 0.8 },
    { section: "a", lead: "epiano", comp: "keys", bass: "two" },
    { section: "b", lead: "epiano", comp: "keys", bass: "two" },
    { section: "a", lead: "vibes", comp: "keys", bass: "two" },
    { section: "b", lead: "epiano", comp: "keys", bass: "two", harmony: "vibes" },
    { section: "a", lead: "epiano", comp: "keys", bass: "two", harmony: "vibes" },
    { section: "end", lead: "epiano", comp: "keys", bass: "hold" },
  ],
};

const trouble: Piece = {
  id: "trouble",
  title: "Red Signal",
  bpm: 72,
  meter: 4,
  chordInstrument: "guitar",
  trim: 0.81,
  sections: {
    a: {
      chords: "Em | Em | C | B7 | Em | Am | C:2 B7:2 | Em",
      melody: `B3 E4 G4:1.5 F#4:0.5 | E4:3 r | E4 G4 C5:2 | B4:2 A4 F#4 |
        B3 E4 G4:1.5 B4:0.5 | C5:2 A4 E4 | G4 E4 D#4 F#4 | E4:3 r`,
    },
  },
  form: [
    { section: "a", lead: "cello", comp: "ostinato", bass: "hold" },
    { section: "a", lead: "cello", comp: "ostinato", bass: "hold", pad: "harmonium" },
  ],
};

export const PIECES: Record<PieceId, Piece> = {
  title,
  parlour,
  ballad,
  rag,
  swing,
  modern,
  trouble,
};

export const PIECE_IDS = Object.keys(PIECES) as PieceId[];
