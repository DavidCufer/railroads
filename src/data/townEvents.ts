/**
 * Town events (Phase 111, docs/SPEC.md §11f): a fair, a building boom or a bumper harvest near the player's network, announced months ahead so
 * there is time to add trains or build a line. All of them are chances, none a punishment; one at a time. Generation: src/sim/townEvents.ts.
 */
import type { CityTier } from "./cities";

export type TownEventKind = "fair" | "boom" | "harvest";

/** Months of play, and stations, before the first is announced. */
export const FIRST_EVENT_MONTHS = 18;
export const EVENT_MIN_STATIONS = 2;
/** Months from the end of one to the announcement of the next, drawn evenly. */
export const EVENT_GAP_MONTHS: readonly [number, number] = [10, 24];

export const TOWN_EVENTS: Record<
  TownEventKind,
  {
    /** Relative chance when several kinds have a place. */
    weight: number;
    /** Months between the announcement and the start. */
    notice: number;
    months: number;
    /** Fair: people travelling to and from the town. Boom: pay for the cargo it wants. Harvest: what the farms give. */
    mult: number;
  }
> = {
  fair: { weight: 3, notice: 6, months: 6, mult: 1.8 },
  boom: { weight: 3, notice: 4, months: 12, mult: 1.5 },
  harvest: { weight: 2, notice: 3, months: 4, mult: 1.8 },
};

/** A fair needs a town of some size. */
export const FAIR_TIERS: readonly CityTier[] = ["town", "city", "metropolis"];
/** The harvest comes in from this month on. */
export const HARVEST_MONTH = 8;
/** Farms this far (tiles) from the middle of the harvest take part. */
export const HARVEST_RADIUS_TILES = 40;
