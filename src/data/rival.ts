/**
 * The rival railway (Phase 113, a trial on the American West; docs/SPEC.md §11g). One other company that builds towards the same towns, shares the
 * travellers of a town with the player, can be bought and can buy the player. How it plays: src/sim/rival/.
 */
import type { Difficulty } from "./finance";
import type { RegionId } from "../sim/regions";

/** Maps where the New Game screen offers a rival. */
export const RIVAL_REGIONS: readonly RegionId[] = ["us-west"];

/** The rival is founded this many months after the player's first passengers or freight, and at the latest in this month of the game. */
export const FOUNDED_AFTER_MONTHS = 3;
export const FOUNDED_LATEST_MONTH = 12;
/** Its first town is at least this far (tiles) from the player's stations, if there is one. */
export const HOME_DISTANCE_TILES = 25;

export interface RivalStrength {
  /** Cash at the start, as a share of what the player starts with on Normal. */
  startCash: number;
  /** What its backers in the east put in every month of the first year, in 1830 dollars, and how that grows a year. */
  backing: number;
  backingGrowth: number;
  /** Tiles of line it builds in a month. */
  tilesPerMonth: number;
  /** Months between a finished line and the survey for the next. */
  restMonths: number;
  /** Whether it can bid for a player who falls far behind. */
  bids: boolean;
}
export const RIVAL_STRENGTH: Record<Difficulty, RivalStrength> = {
  easy: {
    startCash: 0.6,
    backing: 20_000,
    backingGrowth: 1,
    tilesPerMonth: 8,
    restMonths: 5,
    bids: false,
  },
  normal: {
    startCash: 0.65,
    backing: 26_000,
    backingGrowth: 1.03,
    tilesPerMonth: 9,
    restMonths: 4,
    bids: true,
  },
  hard: {
    startCash: 0.8,
    backing: 36_000,
    backingGrowth: 1.06,
    tilesPerMonth: 11,
    restMonths: 2,
    bids: true,
  },
};
/** Backers believe in a winner: of the towns that have a railway, every one the player reached first takes its share of the backing, up to this. */
export const BACKING_LOST_MAX = 0.6;

/** Months from the announcement of a line to the first rail: the time to get there first. */
export const SURVEY_MONTHS = 3;
/** It looks no farther than this (tiles) for its next town. */
export const RIVAL_REACH_TILES = 110;
/** How much more it likes a town without any railway. */
export const NEW_TOWN_BONUS = 1.5;
/** And a new town this near (tiles) to the player's stations: it wants to be there first. */
export const RACE_TILES = 45;
export const RACE_BONUS = 3;
/** A town of the player tempts it this much more, from this many years after its founding: it wants a share. */
export const CHALLENGE_FROM_YEARS = 2;
export const CHALLENGE_BONUS = 2;
/** A guess of what a tile of line costs, in 1830 dollars, to compare towns before a survey. */
export const GUESS_COST_PER_TILE = 6_000;
/** Cash it wants for a line before it announces it, as a share of the price; the rest comes in while it builds. */
export const CASH_BEFORE_SURVEY = 0.5;

/** Cash above this (1830 dollars) goes to its owners, a part of it every month. */
export const DIVIDEND_ABOVE = 600_000;
export const DIVIDEND_PART = 0.2;

/** Passengers one train takes a month over `RIVAL_TRIP_TILES`, in game passengers; on a longer line fewer. */
export const RIVAL_TRAIN_LOAD = 18;
export const RIVAL_TRIP_TILES = 60;
export const RIVAL_MAX_TRAINS = 3;
/** Mail and freight on top of its fares, and what is left of all that after its costs. */
export const RIVAL_OTHER_INCOME = 1.4;
export const RIVAL_MARGIN = 0.6;
/** Yearly upkeep as a share of what its lines cost. */
export const RIVAL_UPKEEP = 0.015;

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

/** From this many years after its founding the rival bids when it is worth `BID_RATIO` times the player; the player has `BID_MONTHS` to get above
 * 1 / `BID_OFF_RATIO` of its worth, else the company is sold. */
export const BID_FROM_YEARS = 7;
export const BID_RATIO = 2.5;
export const BID_OFF_RATIO = 2;
export const BID_MONTHS = 24;
