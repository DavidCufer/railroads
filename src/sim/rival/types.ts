/** The rival railway's state (Phase 113). Plain data, saved as it is. */
import type { RngState } from "../rng";

export type Railway = "you" | "rival";

/** One line of the rival, in the order it was built. */
export interface RivalLine {
  /** Towns it links; `b` was the new one. */
  a: number;
  b: number;
  /** Tiles as built, from its network (or its first station) to the station of `b`. */
  path: number[];
  /** Station to station over its own track, once open. */
  route?: number[];
  cost: number;
  spent: number;
  /** Steps of `path` built so far (a fraction while a step is in work). */
  built: number;
  surveyTick: number;
  openedTick?: number;
  trains: number;
}

export interface RivalTown {
  cityId: number;
  /** Tile of its station. */
  tile: number;
  /** The player's share of the town's travellers, once both railways are there. */
  playerShare?: number;
}

export interface RivalState {
  /** Own seeded stream: the rival never draws from the main one. */
  rng: RngState;
  status: "waiting" | "running" | "bought" | "tookOver";
  foundedTick?: number;
  cash: number;
  towns: RivalTown[];
  lines: RivalLine[];
  /** Who brought the first train to a town. */
  first: Record<number, Railway>;
  /** Earliest tick of the next survey. */
  nextSurveyTick: number;
  /** Profit of the last twelve months, oldest first, without what the backers put in. */
  months: number[];
  /** Quarters of the company the player owns. */
  quarters: number;
  /** A bid for the player's company, and when it falls due. */
  bid?: { dueTick: number };
}

export type RivalEvent =
  | "founded"
  | "survey"
  | "arrived"
  | "second"
  | "youFirst"
  | "youSecond"
  | "bid"
  | "bidOff"
  | "quarter"
  | "bought"
  | "tookOver";
