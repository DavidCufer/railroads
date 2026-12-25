/**
 * Phase 109: every map has its own level of fares and freight rates, so that a rich map and a poor one offer about the same game.
 * The numbers are in `mapBalance.json`, which `npm run balance:map` writes from whole games of the test player: never edit it by hand
 * (docs/ADDING_A_MAP.md). A real map has its measured rate. A random map is rated when it is made (`travelValue`,
 * src/sim/economy/mapRating.ts) against the rating at which its start year plays as intended.
 */
import type { RegionId } from "../sim/regions/types";
import type { Difficulty } from "./finance";
import balance from "./mapBalance.json";

export interface RegionBalance {
  rate: number;
  /** On Hard, the rate times this. Hard's fixed handicaps (dearer building and land, less cash and credit: `DIFFICULTY`) weigh more on one map
   * than on another; this makes Hard about half of Normal on each. Absent = 1. */
  hard?: number;
  /** Fingerprint of the map the figures were measured on: another map needs new ones (tests/sim/mapBalance.test.ts). */
  map: string;
  /** Yearly amounts of the region's money goals (src/data/goals.ts says which kind and by when). */
  goals: Partial<Record<"silver" | "gold", number>>;
}
export interface RandomBalance {
  /** The rating at which a random map of this start plays as intended at the usual rates (x1). */
  travel: number;
  /** Yearly profit and revenue asked for gold, in the money of the start's own row. */
  goldProfit: number;
  goldRevenue: number;
}

export const REGION_BALANCE = balance.regions as Record<RegionId, RegionBalance>;
/** The rate level a game on `region` starts with. */
export function regionRate(region: RegionId, difficulty: Difficulty): number {
  const { rate, hard = 1 } = REGION_BALANCE[region];
  return difficulty === "hard" ? Math.round(rate * hard * 1000) / 1000 : rate;
}
const RANDOM_BALANCE = Object.entries(balance.random)
  .map(([year, b]) => [Number(year), b] as const)
  .sort((a, b) => a[0] - b[0]);

/** The rates that even out maps never go beyond these: outside them a first line pays back in months, or never. */
export const RATE_MIN = 0.55;
export const RATE_MAX = 1.6;
/**
 * How much of a map's wealth the rate answers. Measured (docs/explore/balance-109.md): ten years' profit grows with the rating to the power
 * 1.1 and with the rate to the power 2.2, so a map rated twice as rich needs rates lower by the square root of two.
 */
const RATING_POWER = 0.5;

const clampRate = (x: number): number =>
  Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, x)) * 100) / 100;

/** The row for a start in `startYear`: the latest one not after it. */
export function randomBalance(startYear: number): { year: number; row: RandomBalance } {
  let found = RANDOM_BALANCE[0]!;
  for (const r of RANDOM_BALANCE) if (r[0] <= startYear) found = r;
  return { year: found[0], row: found[1] };
}
/** The rate level of a random map rated `travel` (1830 dollars a year) that starts in `startYear`. */
export function randomMapRate(travel: number, startYear: number): number {
  if (travel <= 0) return RATE_MAX;
  return clampRate((randomBalance(startYear).row.travel / travel) ** RATING_POWER);
}
