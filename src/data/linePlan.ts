/** Numbers of the Line tool (Phase 114). */
import { WORLD_SCALE } from "./scale";

/** Path cost of running along track that is already there, so a new line joins it where that is shorter or cheaper. */
export const LINE_REUSE_STEP_COST = 1_200;
/** A dearer engine must earn this share of its extra price a year to be chosen for the first train. */
export const LINE_ENGINE_PRICE_WEIGHT = 0.12;
/** How far off the Line tool looks for a partner to mark. */
export const LINE_MAX_PARTNER_TILES = 45 * WORLD_SCALE;

/** The track search's guess of the way left, times the year's price level: above 1 it heads for the goal. */
export const LINE_SEARCH_WEIGHT = 1.2;
/** Up to this far apart, a pair the turn rules refuse is tried again from tiles nearby. */
export const LINE_REPAIR_MAX_TILES = 25 * WORLD_SCALE;

/** Early engines are slow and long trains behind them slower: the first train of a line gets no more cars than this. */
export const LINE_EARLY_MAX_CARS = { before: 1855, cars: 5 };

/**
 * The share of the estimator's takings the bar promises, set from 42 lines built by the tool and run for two years: freight and
 * trains of 1855-1945 earn about what it says, long trains behind the first engines less, short ones of the late 19th century and
 * the fast trains after 1945 more. What is left is a spread of about a quarter either way, so the bar rounds the figure.
 */
export function linePromiseShare(passengers: boolean, year: number, cars: number): number {
  if (!passengers) return 1.1;
  if (year < LINE_EARLY_MAX_CARS.before) return cars >= 4 ? 0.7 : 1;
  if (year < 1900 && cars <= 3) return 1.2;
  return year >= 1945 ? 1.35 : 1.05;
}
