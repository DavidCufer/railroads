/**
 * The rival railway (Phase 113, made a strategist in Phase 114; docs/SPEC.md §11g). One other company that builds towards the same towns and works,
 * shares their traffic with the player, can be bought and can buy the player. How it plays: src/sim/rival/.
 */
import type { Difficulty } from "./finance";

/** Who runs the rival; all three play by the same planner, with other weights. */
export const RIVAL_IDS = ["crane", "vane", "stahl"] as const;
export type RivalId = (typeof RIVAL_IDS)[number];

export interface RivalCharacter {
  /** Score factors of a town the player is heading for, a town near the player's stations, one the player serves, and the player's best. */
  race: number;
  near: number;
  challenge: number;
  attack: number;
  /** Score factor of freight lines, and how many it will run. */
  freight: number;
  freightLines: number;
  /** A line must add at least this much operating profit a year, as a share of what it costs. */
  minReturn: number;
  /** Cash it keeps back (1830 dollars), and the loan it will take: a base (1830 dollars) and so many years of profit. */
  reserve: number;
  loanBase: number;
  loanYears: number;
  /** Fare wars it starts. */
  fareWars: boolean;
  /** When it bids for the player: years after its founding, and worth as a multiple of the player's. */
  bidFromYears: number;
  bidRatio: number;
}

export const RIVAL_CHARACTERS: Record<RivalId, RivalCharacter> = {
  // the racer
  crane: {
    race: 2.2,
    near: 1.6,
    challenge: 1.3,
    attack: 1.6,
    freight: 0.7,
    freightLines: 1,
    minReturn: 0.07,
    reserve: 30_000,
    loanBase: 250_000,
    loanYears: 3,
    fareWars: true,
    bidFromYears: 7,
    bidRatio: 2.5,
  },
  // the financier
  vane: {
    race: 1.2,
    near: 1,
    challenge: 1,
    attack: 1,
    freight: 1,
    freightLines: 2,
    minReturn: 0.09,
    reserve: 60_000,
    loanBase: 200_000,
    loanYears: 2,
    fareWars: false,
    bidFromYears: 6,
    bidRatio: 2.1,
  },
  // the freight magnate
  stahl: {
    race: 1.3,
    near: 1.2,
    challenge: 1,
    attack: 1.2,
    freight: 2,
    freightLines: 4,
    minReturn: 0.07,
    reserve: 40_000,
    loanBase: 250_000,
    loanYears: 3,
    fareWars: true,
    bidFromYears: 7,
    bidRatio: 2.5,
  },
};

/** Tactics, by name, so the bench can play without one (`--off=`). */
export const TACTICS = {
  race: true,
  attack: true,
  defend: true,
  fare: true,
  freight: true,
  mesh: true,
  twoStep: true,
  modernise: true,
  retreat: true,
};

/** The rival is founded this many months after the player's first passengers or freight, and at the latest in this month of the game. */
export const FOUNDED_AFTER_MONTHS = 3;
export const FOUNDED_LATEST_MONTH = 12;
/** Its first town is at least this far (tiles) from the player's stations, if there is one. */
export const HOME_DISTANCE_TILES = 25;

export interface RivalStrength {
  /** Cash at the start, as a share of what the player starts with on Normal. */
  startCash: number;
  /** Help from outside, stated plainly: money from its backers every month (1830 dollars), falling to nothing over `BACKING_YEARS`. */
  backing: number;
  /** How well it is run: what it takes in for the same traffic (1 = by the book). */
  takings: number;
  /** Tiles of line it builds in a month. */
  tilesPerMonth: number;
  /** Months between a finished line and the survey for the next. */
  restMonths: number;
  /** How much its judgement of a line wavers (0 = not at all). */
  doubt: number;
  /** Whether it can bid for a player who falls far behind, and start fare wars. */
  bids: boolean;
  fareWars: boolean;
}
// Easy is not the weaker railway: the player earns far more there. It is gentler (no bids, no fare wars, a wavering eye). Hard is not the richer
// one: the player earns far less there.
export const RIVAL_STRENGTH: Record<Difficulty, RivalStrength> = {
  easy: {
    startCash: 0.8,
    backing: 10_000,
    takings: 1.1,
    tilesPerMonth: 10,
    restMonths: 2,
    doubt: 0.3,
    bids: false,
    fareWars: false,
  },
  normal: {
    startCash: 0.8,
    backing: 8_000,
    takings: 1.1,
    tilesPerMonth: 10,
    restMonths: 2,
    doubt: 0.15,
    bids: true,
    fareWars: true,
  },
  hard: {
    startCash: 0.8,
    backing: 8_000,
    takings: 1,
    tilesPerMonth: 12,
    restMonths: 1,
    doubt: 0,
    bids: true,
    fareWars: true,
  },
};
export const BACKING_YEARS = 6;

/** Months from the announcement of a line to the first rail: the time to get there first. */
export const SURVEY_MONTHS = 3;
/** It looks no farther than this (tiles) for its next town. */
export const RIVAL_REACH_TILES = 110;
/** How much more it likes a town without any railway. */
export const NEW_TOWN_BONUS = 1.3;
/** A town this near (tiles) to the player's stations counts as near. */
export const RACE_TILES = 45;
/** It sees the player's track this near (tiles) a town, and takes it for the goal when the gap shrank by this much in a month. */
export const WATCH_TILES = 25;
export const WATCH_CLOSING = 3;
/** The player's towns tempt it from this many years after its founding. */
export const CHALLENGE_FROM_YEARS = 1.5;
/** It attacks the player's best town when it is worth this much of the player. */
export const ATTACK_WORTH = 0.7;
/** A guess of what a tile of line costs, in 1830 dollars, to compare towns before its first survey. */
export const GUESS_COST_PER_TILE = 6_000;
/** Cash it wants for a line before it announces it, as a share of the price; the rest comes in while it builds. */
export const CASH_BEFORE_SURVEY = 0.6;
/** A new line with more than this share of its way beside its own track is not built. */
export const BESIDE_MAX = 0.55;
/** A link between two of its towns is looked at when the way now is this much longer than the straight one. */
export const MESH_DETOUR = 1.5;

/** A line that adds little is liked less, however good its return: half as much when it adds this a year (1830 dollars). */
export const SMALL_GAIN = 25_000;

/** Passengers one train takes a month over `RIVAL_TRIP_TILES`, in game passengers; on a longer line fewer. */
export const RIVAL_TRAIN_LOAD = 40;
export const RIVAL_TRIP_TILES = 60;
export const RIVAL_MAX_TRAINS = 5;
/** With two tracks. */
export const RIVAL_MAX_TRAINS_DOUBLE = 12;
/** Doubling a line, as a share of what it cost. */
export const DOUBLE_COST = 0.6;
/** Mail on top of its fares; what of its takings goes on running; a train's yearly keep as a share of its price; upkeep of its lines. */
export const RIVAL_OTHER_INCOME = 1.4;
export const RIVAL_COST_SHARE = 0.4;
export const RIVAL_TRAIN_KEEP = 0.08;
export const RIVAL_UPKEEP = 0.015;
export const RIVAL_INTEREST = 0.07;
/** What a sold train and a taken-up line bring back. */
export const TRAIN_RESALE = 0.5;
export const LINE_SALVAGE = 0.35;
/** New engines pay when they are this much faster. */
export const MODERNISE_SPEED = 1.15;
/** A bigger station in a contested town, in 1830 dollars. */
export const BIG_STATION_COST = 50_000;

/** A fare war: how long, what part of the fare it still charges, how much more its trains then count, how much faster the share moves, and the
 * months before it starts another. */
export const WAR_MONTHS = 9;
export const WAR_FARE = 0.6;
export const WAR_PULL = 1.8;
export const WAR_STEP = 2;
export const WAR_REST_MONTHS = 30;

/** Cash above this (1830 dollars) goes to its owners, a part of it every month. */
export const DIVIDEND_ABOVE = 700_000;
export const DIVIDEND_PART = 0.1;

/** The first railway in a town keeps the favour of its people: its service counts this much more. */
export const FIRST_FAVOUR = 1.5;
/** The player's share of the travellers of a town both serve: limits, and how fast it moves a month towards what the service deserves. */
export const SHARE_MIN = 0.25;
export const SHARE_MAX = 0.8;
export const SHARE_STEP = 0.025;
/** The player's share on the day the second railway opens: with the player first, and with the rival first. */
export const SHARE_START = { you: 0.7, rival: 0.35 } as const;
/** What a train's calls are worth by the best station of the town; more trains than this at a town add nothing. */
export const STATION_WEIGHT = { depot: 0.8, station: 1, terminal: 1.3 } as const;
export const SERVICE_TRAINS_MAX = 6;

/** What a town pays the first railway to reach it, in 1830 dollars. */
export const FIRST_TOWN_BONUS = 40_000;

/** A company is worth its net worth and this many years of operating profit. */
export const VALUE_PROFIT_YEARS = 3;
/** Its owners sell in quarters, each at a quarter of its worth and a premium, never under a quarter of the least price (1830 dollars). With all four
 * it is the player's. A quarter earns its part of what the company makes (`QUARTER_PAYS` of the profit is paid out). */
export const BUYOUT_PREMIUM = 1.15;
export const BUYOUT_MIN = 250_000;
export const QUARTERS = 4;
export const QUARTER_PAYS = 0.6;
/** It cannot bid for a player who owns this many quarters of it. */
export const QUARTERS_AGAINST_BID = 2;
/** Years after its founding before its owners sell. */
export const BUYOUT_FROM_YEARS = 3;

/** A bidding rival: the player has `BID_MONTHS` to get above 1 / `BID_OFF_RATIO` of its worth, else the company is sold. */
export const BID_OFF_RATIO = 2;
export const BID_MONTHS = 24;
/** ... on Normal it is enough to grow by this much from the day of the bid: a goal that can be reached however large the rival is. */
export const BID_GROWTH = 1.25;
/** After a bid is off, none for this long. */
export const BID_REST_MONTHS = 48;
