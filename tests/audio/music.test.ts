import { describe, expect, it } from "vitest";
import { arrange, voiceChord, type NoteEvent } from "../../src/audio/music/arrange";
import { Director, playlist, QUIET_MAX, QUIET_MIN } from "../../src/audio/music/director";
import {
  INSTRUMENTS,
  synthesizeNote,
  type InstrumentName,
} from "../../src/audio/music/instruments";
import { renderPiece, sampleOf, soundingFor } from "../../src/audio/music/mix";
import { parseChord, parseChords, parseMelody } from "../../src/audio/music/notation";
import { PIECE_IDS, PIECES, type Piece } from "../../src/audio/music/pieces";

const bySection = (piece: Piece) =>
  Object.entries(piece.sections).flatMap(([name, s]) => {
    if (!s.melody) return [];
    const chords = parseChords(s.chords, piece.meter);
    const melody = parseMelody(s.melody, piece.meter);
    return [{ name, chords, melody }];
  });

describe("the written music", () => {
  for (const id of PIECE_IDS) {
    const piece = PIECES[id];
    const { notes, length } = arrange(piece);

    it(`${id} fills its bars and lasts the right time`, () => {
      for (const s of bySection(piece)) expect(s.melody.length).toBe(s.chords.length);
      // The trouble music is a short loop; the others are whole pieces.
      expect(length).toBeGreaterThanOrEqual(id === "trouble" ? 40 : 90);
      expect(length).toBeLessThanOrEqual(180);
    });

    it(`${id}: a note on a strong beat is in the chord, or moves on by step`, () => {
      const wrong: string[] = [];
      for (const s of bySection(piece)) {
        const tune = s.melody.flatMap((bar, i) =>
          bar.map((n) => ({
            ...n,
            bar: i,
            chord: s.chords[i]!.filter((c) => c.at <= n.at).at(-1)!,
          })),
        );
        tune.forEach((n, i) => {
          const strong = n.at === 0 || (piece.meter === 4 && n.at === 2);
          if (!strong || n.chord.tones.includes(n.midi % 12)) return;
          const next = tune[i + 1];
          if (!next || Math.abs(next.midi - n.midi) > 2)
            wrong.push(`${s.name} bar ${n.bar + 1}: ${n.midi} over ${n.chord.name}`);
        });
      }
      expect(wrong).toEqual([]);
    });

    it(`${id}: the tune carries the home motif and keeps to a singer's range`, () => {
      const tune = bySection(piece).flatMap((s) => s.melody.flat().map((n) => n.midi));
      const steps = tune.slice(1).map((m, i) => m - tune[i]!);
      // Up a fourth, up a third, down a step.
      const motif = steps.some(
        (s, i) => s === 5 && [3, 4].includes(steps[i + 1]!) && [-1, -2].includes(steps[i + 2]!),
      );
      expect(motif).toBe(true);
      expect(Math.min(...tune)).toBeGreaterThanOrEqual(59); // B3
      expect(Math.max(...tune)).toBeLessThanOrEqual(81); // A5
      for (const step of steps) expect(Math.abs(step)).toBeLessThanOrEqual(12);
    });

    it(`${id}: no held semitone clashes`, () => {
      const pitched = notes.filter((n) => n.role !== "brush");
      const clashes: string[] = [];
      for (let i = 0; i < pitched.length; i++)
        for (let j = i + 1; j < pitched.length; j++) {
          const [a, b] = [pitched[i]!, pitched[j]!];
          if (b.beat >= a.beat + a.beats) continue;
          const together = Math.min(a.beat + a.beats, b.beat + b.beats) - Math.max(a.beat, b.beat);
          const apart = Math.abs(a.midi - b.midi);
          if (together >= 0.75 && (apart === 1 || apart === 13))
            clashes.push(`beat ${b.beat}: ${a.role} ${a.midi} / ${b.role} ${b.midi}`);
        }
      expect(clashes).toEqual([]);
    });

    it(`${id}: tune and bass do not march in octaves`, () => {
      const at = (role: string) =>
        new Map(notes.filter((n) => n.role === role).map((n) => [n.beat, n.midi]));
      const [lead, bass] = [at("lead"), at("bass")];
      const beats = [...lead.keys()].filter((b) => bass.has(b)).sort((a, b) => a - b);
      let run = 0;
      let longest = 0;
      for (let i = 1; i < beats.length; i++) {
        const [p, q] = [beats[i - 1]!, beats[i]!];
        const parallel =
          (lead.get(p)! - bass.get(p)!) % 12 === 0 &&
          (lead.get(q)! - bass.get(q)!) % 12 === 0 &&
          lead.get(p) !== lead.get(q) &&
          Math.sign(lead.get(q)! - lead.get(p)!) === Math.sign(bass.get(q)! - bass.get(p)!);
        run = parallel ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      expect(longest).toBeLessThanOrEqual(1);
    });

    it(`${id}: ranges, sample lengths and voices suit the band`, () => {
      for (const n of notes) {
        if (n.role === "bass") expect(n.midi).toBeGreaterThanOrEqual(36);
        if (n.role === "bass") expect(n.midi).toBeLessThanOrEqual(55);
        if (n.role === "brush") continue;
        expect(n.midi).toBeLessThanOrEqual(84);
        // A held instrument's note must fit its sample.
        const { hold } = soundingFor(n);
        if (["harmonium", "harmonica", "fiddle", "cello", "clarinet"].includes(n.inst))
          expect(hold).toBeGreaterThan(n.dur - 0.45);
      }
      let most = 0;
      for (const n of notes) {
        const sounding = notes.filter((m) => {
          const s = soundingFor(m);
          return m.time <= n.time && m.time + s.hold + s.release > n.time;
        }).length;
        most = Math.max(most, sounding);
      }
      expect(most).toBeLessThanOrEqual(24);
    });
  }

  it("moves each chord voice only a little", () => {
    for (const id of PIECE_IDS) {
      let previous: number[] | null = null;
      for (const part of PIECES[id].form)
        for (const bar of parseChords(PIECES[id].sections[part.section]!.chords, PIECES[id].meter))
          for (const chord of bar) {
            const next = voiceChord(chord, previous);
            expect(next).toHaveLength(3);
            if (previous)
              next.forEach((m, i) => expect(Math.abs(m - previous![i]!)).toBeLessThanOrEqual(7));
            previous = next;
          }
    }
  });

  it("refuses a bar that does not add up", () => {
    expect(() => parseMelody("C4 D4", 4)).toThrow();
    expect(() => parseChord("H7")).toThrow();
  });
});

describe("the instruments", () => {
  for (const name of Object.keys(INSTRUMENTS) as InstrumentName[]) {
    it(`${name} is a clean, even sample`, () => {
      for (const midi of [44, 60, 76]) {
        const x = synthesizeNote(name, midi);
        let peak = 0;
        let sum = 0;
        for (const v of x) {
          if (!Number.isFinite(v)) throw new Error("not a number");
          peak = Math.max(peak, Math.abs(v));
          sum += v;
        }
        expect(peak).toBeGreaterThan(0.1);
        expect(peak).toBeLessThanOrEqual(0.901);
        expect(Math.abs(sum / x.length)).toBeLessThan(0.01);
        expect(Math.abs(x[0]!)).toBeLessThan(0.001);
        expect(Math.abs(x[x.length - 1]!)).toBeLessThan(0.001);
      }
    });
  }

  it("never shift a pitched sample by more than two semitones", () => {
    for (let midi = 36; midi <= 84; midi++) {
      const { rate } = sampleOf({ inst: "piano", midi } as NoteEvent);
      expect(Math.abs(12 * Math.log2(rate))).toBeLessThanOrEqual(2.001);
    }
  });

  it("mix quietly and without clipping", () => {
    const { left, right } = renderPiece(arrange(PIECES.trouble), PIECES.trouble.trim, 22050);
    let peak = 0;
    for (const c of [left, right]) for (const v of c) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThan(0.4);
  });
});

describe("the running order", () => {
  const game = { title: false, year: 1840, trouble: false };

  it("plays the title tune on the title screen and the age's music in the game", () => {
    const d = new Director(
      () => 100,
      () => 0.5,
    );
    expect(d.step({ ...game, title: true }, 0)?.start).toBe("title");
    expect(d.step({ ...game, title: true }, 1)).toBeNull();
    const change = d.step(game, 2);
    expect(change?.start).toBe("parlour");
    expect(change!.fade).toBeGreaterThan(1);
  });

  it("leaves a quiet between pieces, then plays the next", () => {
    const d = new Director(
      () => 100,
      () => 0.5,
    );
    d.step(game, 0);
    expect(d.step(game, 101)).toBeNull();
    expect(d.piece).toBeNull();
    const quiet = QUIET_MIN + 0.5 * (QUIET_MAX - QUIET_MIN);
    expect(d.step(game, 101 + quiet - 1)).toBeNull();
    expect(d.step(game, 101 + quiet)?.start).toBe("ballad");
  });

  it("changes with the age only if the piece does not belong to it", () => {
    const d = new Director(
      () => 100,
      () => 0.5,
    );
    d.step(game, 0);
    expect(d.step({ ...game, year: 1866 }, 1)).toBeNull(); // parlour is a neighbour of 1866
    expect(d.step({ ...game, year: 1931 }, 2)?.start).toBe("swing");
  });

  it("lets money trouble take over and hands back", () => {
    const d = new Director(
      () => 50,
      () => 0.5,
    );
    d.step(game, 0);
    expect(d.step({ ...game, trouble: true }, 10)?.start).toBe("trouble");
    expect(d.step(game, 20)?.start).toBe("parlour");
  });

  it("has music for every year, and every piece is played somewhere", () => {
    const all = new Set([1830, 1870, 1910, 1940, 1975].flatMap((y) => playlist(y)));
    expect([...all, "trouble"].sort()).toEqual([...PIECE_IDS].sort());
  });
});
