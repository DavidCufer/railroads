/** The written form of the music: notes as "F#4:1.5", chords as "Cm7" or "Am:2 D7:2", bars separated by "|". */

export interface Note {
  /** In beats from the start of the bar line it is written in. */
  at: number;
  beats: number;
  midi: number;
}

export interface Chord {
  at: number;
  beats: number;
  name: string;
  /** Pitch classes, the root first. */
  tones: number[];
  /** Pitch class in the bass (the root, or the note after a slash). */
  bass: number;
}

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const QUALITIES: Record<string, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  sus: [0, 5, 7],
  dim: [0, 3, 6],
};

function pitchClass(name: string): number {
  const base = LETTERS[name[0] as string];
  if (base === undefined) throw new Error(`no such note: ${name}`);
  const accidental = name[1] === "#" ? 1 : name[1] === "b" ? -1 : 0;
  return (base + accidental + 12) % 12;
}

export function midiOf(name: string): number {
  const m = /^([A-G][#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`no such note: ${name}`);
  const letter = m[1] as string;
  const accidental = letter[1] === "#" ? 1 : letter[1] === "b" ? -1 : 0;
  return 12 * (Number(m[2]) + 1) + (LETTERS[letter[0] as string] as number) + accidental;
}

export function parseChord(name: string): Pick<Chord, "name" | "tones" | "bass"> {
  const m = /^([A-G][#b]?)([a-z0-9]*)(?:\/([A-G][#b]?))?$/.exec(name);
  const quality = m ? QUALITIES[m[2] as string] : undefined;
  if (!m || !quality) throw new Error(`no such chord: ${name}`);
  const root = pitchClass(m[1] as string);
  return {
    name,
    tones: quality.map((i) => (root + i) % 12),
    bass: m[3] ? pitchClass(m[3]) : root,
  };
}

function bars(text: string): string[][] {
  return text.split("|").map((bar) => bar.trim().split(/\s+/));
}

/** The melody of a section; every bar must add up to the metre. "r" is a rest. */
export function parseMelody(text: string, meter: number): Note[][] {
  return bars(text).map((tokens, bar) => {
    let at = 0;
    const notes: Note[] = [];
    for (const token of tokens) {
      const [name, length] = token.split(":") as [string, string | undefined];
      const beats = length === undefined ? 1 : Number(length);
      if (name !== "r") notes.push({ at, beats, midi: midiOf(name) });
      at += beats;
    }
    if (Math.abs(at - meter) > 1e-9)
      throw new Error(`bar ${bar + 1} "${tokens.join(" ")}" has ${at} beats, not ${meter}`);
    return notes;
  });
}

/** One chord a bar, or several with their lengths ("Am:2 D7:1"). */
export function parseChords(text: string, meter: number): Chord[][] {
  return bars(text).map((tokens) => {
    let at = 0;
    const chords = tokens.map((token) => {
      const [name, length] = token.split(":") as [string, string | undefined];
      const beats = length === undefined ? meter / tokens.length : Number(length);
      const chord = { ...parseChord(name), at, beats };
      at += beats;
      return chord;
    });
    if (Math.abs(at - meter) > 1e-9) throw new Error(`chords "${tokens.join(" ")}" do not fill it`);
    return chords;
  });
}
