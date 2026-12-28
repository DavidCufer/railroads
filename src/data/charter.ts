/**
 * Phase 114: the Charter, a 15-year game with an ending. Where the numbers come from:
 *  - money: the balance report's good player, Normal, seeds as recorded in docs/bench/balance.jsonl ("free" games). `yearly` is half
 *    the median operating profit of the 15th year; `earned` half the median of the 15 years' operating profit added up. Six games a
 *    real map, eleven or twelve a random start year.
 *  - towns: 0.6 x the towns that player had linked (CHARTER_TOWNS below; one game a map, seed 1).
 *  - difficulty: no 15-year games but Normal's exist. The 10-year "era" games show the good player earning about 0.6 as much on Hard as
 *    on Normal, so Hard asks 1.2 x 0.6 = 0.72 of Normal's money; Easy asks 0.8 (nothing to rest on but the wish to be easier).
 */
import type { RegionId } from "../sim/regions/types";
import type { Difficulty } from "./finance";

export const CHARTER_YEARS = 15;

export interface CharterTargets {
  towns: number;
  earned: number;
  yearly: number;
}

export const CHARTER_MONEY_FACTOR: Record<Difficulty, number> = {
  easy: 0.8,
  normal: 1,
  hard: 0.72,
};

/** Money targets on Normal; towns are in `CHARTER_TOWNS`. */
export const CHARTER_MONEY: Record<RegionId, Omit<CharterTargets, "towns">> = {
  "us-west": { yearly: 880_000, earned: 8_900_000 },
  "us-east": { yearly: 1_200_000, earned: 12_000_000 },
  gb: { yearly: 1_600_000, earned: 11_000_000 },
  "central-eu": { yearly: 2_200_000, earned: 16_000_000 },
};

/** Random maps, by start year; a year not listed takes the nearest one. */
export const CHARTER_RANDOM_MONEY: Record<number, Omit<CharterTargets, "towns">> = {
  1830: { yearly: 660_000, earned: 5_300_000 },
  1850: { yearly: 1_100_000, earned: 9_700_000 },
  1870: { yearly: 1_500_000, earned: 13_000_000 },
  1900: { yearly: 1_300_000, earned: 14_000_000 },
  1930: { yearly: 1_100_000, earned: 8_800_000 },
  1950: { yearly: 2_400_000, earned: 21_000_000 },
};

/** 0.6 x the towns linked: us-west 14, central-eu 30 (every town), us-east 27 after 15 years; gb 15 after 10 (the game was not
 * played out, so gb asks a little less than it might). */
export const CHARTER_TOWNS: Record<RegionId, number> = {
  "us-west": 8,
  "us-east": 16,
  gb: 9,
  "central-eu": 18,
};

/** Random maps have no measured game: half the towns on the map, at least 3 and no more than the least a real map asks. */
export const CHARTER_RANDOM_TOWNS = 8;
