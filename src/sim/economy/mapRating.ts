/**
 * Phase 109: how rich a map is, before anything is played: what the people travelling between its larger towns would pay in a year. Of thirty
 * measures tried against whole games by the test player it told rich maps from poor ones best (docs/explore/balance-109.md). Pure.
 */
import { CARGO } from "../../data/cargo";
import { priceIndex } from "../../data/economy";
import { routeDemandPerMonth } from "../stations/passengerFlows";
import { fareOf } from "./fare";
import type { City } from "./types";

/** A railway of the first ten years serves about this many towns, and lines longer than this stay unbuilt. */
const TOWNS = 12;
const MAX_LINE_TILES = 70;
const MIN_LINE_TILES = 6;
/** The fare's small speed effect is reckoned at an ordinary train's pace. */
const TILES_PER_DAY = 6;

/** Fares a year between the map's twelve largest towns, in 1830 dollars. */
export function travelValue(cities: readonly City[], year: number): number {
  const towns = cities
    .filter((c) => c.tiles.length > 0)
    .sort((a, b) => b.population - a.population || a.id - b.id)
    .slice(0, TOWNS);
  let sum = 0;
  towns.forEach((a, i) => {
    for (const b of towns.slice(0, i)) {
      const tiles = Math.hypot(a.anchorX - b.anchorX, a.anchorY - b.anchorY);
      if (tiles < MIN_LINE_TILES || tiles > MAX_LINE_TILES) continue;
      const people = 2 * 12 * routeDemandPerMonth(a.population, b.population, tiles, year);
      const fare = fareOf(year, "passengers", tiles, tiles / TILES_PER_DAY);
      sum += (people * fare) / CARGO.passengers.capacity;
    }
  });
  return sum / priceIndex(year);
}
