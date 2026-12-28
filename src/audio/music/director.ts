/** Which piece should be playing, and when the next one starts. Pure: the player tells it the time. */
import type { PieceId } from "./pieces";

export interface MusicScene {
  /** The title screen (with its sub-screens) is up. */
  title: boolean;
  /** The calendar year of the game. */
  year: number;
  /** The company cannot pay its way (insolvent, not yet bankrupt). */
  trouble: boolean;
}

/** The pieces of an age: its own first, a neighbour's, and now and then the title tune. */
export function playlist(year: number): readonly PieceId[] {
  if (year < 1865) return ["parlour", "ballad", "parlour", "title"];
  if (year < 1900) return ["ballad", "parlour", "ballad", "title"];
  if (year < 1930) return ["rag", "ballad", "rag", "title"];
  if (year < 1960) return ["swing", "rag", "swing", "title"];
  return ["modern", "swing", "modern", "title"];
}

/** Seconds of quiet between two pieces. */
export const QUIET_MIN = 20;
export const QUIET_MAX = 60;

export interface MusicChange {
  /** The piece to begin, or null to fall silent. */
  start: PieceId | null;
  /** Seconds over which the old gives way to the new. */
  fade: number;
}

type Mode = "title" | "game" | "trouble";

export class Director {
  private mode: Mode | null = null;
  private current: PieceId | null = null;
  /** When the current piece ends; before the first one and in a gap, when the next one starts. */
  private until = 0;
  private turn = 0;

  constructor(
    private readonly lengthOf: (id: PieceId) => number,
    private readonly random: () => number = Math.random,
  ) {}

  get piece(): PieceId | null {
    return this.current;
  }

  /** Forgets everything, e.g. when the music is switched off. */
  reset(): void {
    this.mode = null;
    this.current = null;
    this.turn = 0;
  }

  private begin(id: PieceId, now: number, fade: number): MusicChange {
    this.current = id;
    this.until = now + this.lengthOf(id);
    return { start: id, fade };
  }

  private nextPiece(year: number): PieceId {
    if (this.mode === "title") return "title";
    if (this.mode === "trouble") return "trouble";
    const list = playlist(year);
    return list[this.turn++ % list.length] as PieceId;
  }

  /** Call a few times a second with the clock in seconds; says what to change, if anything. */
  step(scene: MusicScene, now: number): MusicChange | null {
    const mode: Mode = scene.title ? "title" : scene.trouble ? "trouble" : "game";
    if (mode !== this.mode) {
      const from = this.mode;
      this.mode = mode;
      this.turn = 0;
      const fade = from === null ? 0.1 : mode === "trouble" || from === "trouble" ? 3 : 4;
      return this.begin(this.nextPiece(scene.year), now, fade);
    }
    if (this.current !== null) {
      // A new age: its music takes over, unless the piece playing belongs to it too.
      if (mode === "game" && !playlist(scene.year).includes(this.current)) {
        this.turn = 0;
        return this.begin(this.nextPiece(scene.year), now, 5);
      }
      if (now < this.until) return null;
      this.current = null;
      const quiet =
        mode === "trouble"
          ? 5
          : QUIET_MIN + this.random() * (QUIET_MAX - QUIET_MIN) * (mode === "title" ? 0.25 : 1);
      this.until = now + quiet;
      return null;
    }
    return now < this.until ? null : this.begin(this.nextPiece(scene.year), now, 0.1);
  }
}
