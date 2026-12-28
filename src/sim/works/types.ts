/** State of the works department and of the signalling works (Phase 114). All optional in `GameState`. */
import type { InterlockingKind, WorksBudget } from "../../data/works";

/** A signal box or a flyover at a junction node. */
export interface Interlocking {
  node: number;
  kind: InterlockingKind;
  /** What it cost, for the refund. */
  cost: number;
}

/** Where trains stand and wait: a stretch of line between two stations, or a junction. Only counting. */
export interface WaitPlace {
  key: string;
  kind: "line" | "junction";
  /** The junction, or the station tile the stretch starts at. */
  tile: number;
  /** A stretch only: the tiles from one station to the next. */
  path?: number[];
  /** Train-hours lost this month. */
  now: number;
  /** Train-hours lost a month, smoothed over the past months. */
  avg: number;
  /** Month ends this place has been seen. */
  months: number;
  /** Some of the trains that waited (their earnings price the hours). */
  trains: number[];
}

export interface WorksState {
  /** The works department builds by itself. */
  auto: boolean;
  budget: WorksBudget;
  /** Spent by the department in `year`. */
  spent: number;
  year: number;
  places: WaitPlace[];
  /** Tiles where the player took a work down: the department does not put it back. */
  vetoed: number[];
  /** Place key -> year the player was last told what is missing there. */
  told: Record<string, number>;
}
