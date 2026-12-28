/** The rival railway's state (Phase 113). Plain data, saved as it is. What came with Phase 114 is optional: older saves have none of it. */
import type { RivalId } from "../../data/rival";
import type { CargoType } from "../../data/cargo";
import type { RngState } from "../rng";

export type Railway = "you" | "rival";

/** A freight line: from a mine, farm or works to the works that takes its cargo. It stands on its own, `a` and `b` of the line are -1. */
export interface RivalFreight {
  from: number;
  to: number;
  fromTile: number;
  toTile: number;
  cargo: CargoType;
  /** The player's share of the source's output, once both railways load there. */
  playerShare?: number;
}

/** One line of the rival, in the order it was built. */
export interface RivalLine {
  /** Towns it links; in the order they were announced. */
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
  /** Its engines (the best of the day when absent). */
  engine?: string;
  double?: boolean;
  freight?: RivalFreight;
  /** Times in a row it was found not to pay. */
  poor?: number;
}

export interface RivalTown {
  cityId: number;
  /** Tile of its station. */
  tile: number;
  /** The player's share of the town's travellers, once both railways are there. */
  playerShare?: number;
  /** It built a bigger station here. */
  big?: boolean;
}

/** What it is after just now, shown to the player. */
export type RivalIntent =
  "expand" | "race" | "attack" | "defend" | "consolidate" | "modernise" | "freight";

export interface RivalPlanNow {
  kind: RivalIntent;
  cityId?: number;
  /** For freight: what it goes after. */
  cargo?: CargoType;
  since: number;
}

/** Something worth building, as the survey found it. */
export interface RivalOption {
  from: number;
  to: number;
  freight?: RivalFreight;
  /** Operating profit a year it adds, and what it costs with its trains. */
  gain: number;
  capital: number;
  score: number;
  intent: RivalIntent;
  /** Paid for by the line that follows it. */
  twoStep?: boolean;
}

export interface RivalState {
  /** Own seeded stream: the rival never draws from the main one. */
  rng: RngState;
  status: "waiting" | "running" | "bought" | "tookOver";
  /** Its president (Silas Crane when absent). */
  who?: RivalId;
  foundedTick?: number;
  cash: number;
  loan?: number;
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
  bid?: {
    dueTick: number;
    /** What the player must be worth by then. Without it (Hard, saves of Phase 113): half of the rival's worth on the day. */
    target?: number;
  };
  /** No new bid before this. */
  nextBidTick?: number;
  plan?: RivalPlanNow;
  /** What the last survey found, its ways still to be looked for. */
  pending?: RivalOption[];
  /** While it waits to be founded: which first line it looks at next. */
  tries?: number;
  /** It is time to look for the next line. */
  surveyDue?: boolean;
  /** A fare war in a shared town, and when the last one ended. */
  war?: { cityId: number; untilTick: number };
  warTick?: number;
  /** Tiles from the player's track to towns it watches, last month. */
  watch?: Record<number, number>;
  /** Towns the player seems to be heading for. */
  hunted?: number[];
  /** Counts the changes to its lines, for what is cached of them. */
  revision?: number;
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
  | "tookOver"
  | "fareWar"
  | "peace"
  | "retreat"
  | "freight";
