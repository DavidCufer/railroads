/** What a car-load earns by cargo, distance, time and year (SPEC §8.1, §9.5), before the difficulty's and the map's own level. Pure. */
import {
  CARGO,
  EXPECTED_TILES_PER_DAY,
  REVENUE_DISTANCE_TILES,
  type CargoType,
} from "../../data/cargo";
import {
  competitionLoss,
  eraReferenceTilesPerDay,
  fareIndex,
  passengerSpeedFactor,
} from "../../data/economy";
import { KM_PER_TILE } from "../../data/scale";

/** Transit days after which a delivery of `cargo` over `distanceTiles` still gets its full fare (no time bonus or
 * penalty), as `fareOf` reckons it. */
export function expectedTransitDays(
  cargo: CargoType,
  distanceTiles: number,
  /** Mail is measured against the era's typical train (Phase 53); freight keeps the fixed 60 km/h reference. */
  year?: number,
): number {
  const tilesPerDay =
    cargo === "mail" && year !== undefined ? eraReferenceTilesPerDay(year) : EXPECTED_TILES_PER_DAY;
  return (distanceTiles / tilesPerDay) * CARGO[cargo].urgency + 2;
}

export function fareOf(
  year: number,
  cargo: CargoType,
  distanceTiles: number,
  days: number,
  /** Top speed of the carrying locomotive, km/h: fast trains win back passengers from road and air. */
  trainKmh = 0,
): number {
  const def = CARGO[cargo];
  // Phase 53: passengers pay the era's per-distance tariff with a small speed effect; there is no lateness collapse
  // (a change at an interchange or a stop on the way does not cut the fare). Mail keeps its urgency decay, against
  // the era's typical train. Freight is as before.
  let timeFactor: number;
  if (cargo === "passengers") {
    timeFactor = passengerSpeedFactor(year, distanceTiles, days);
  } else {
    const expected = expectedTransitDays(cargo, distanceTiles, year);
    timeFactor =
      days <= expected
        ? def.tonnage
          ? 1 // Phase 58: bulk freight is paid by ton-mile, a quick run earns no premium
          : 1 + 0.25 * (1 - days / expected)
        : Math.max(0.2, 1 - (days - expected) / (def.decayDays * 2));
  }
  return (
    def.baseRate *
    (distanceTiles / REVENUE_DISTANCE_TILES) *
    timeFactor *
    fareIndex(year, cargo) *
    (1 - competitionLoss(year, cargo, distanceTiles * KM_PER_TILE, trainKmh))
  );
}
