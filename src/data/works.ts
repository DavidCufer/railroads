/** Balance of the works department, signal boxes and flyovers (Phase 114). Prices at 1830 levels, like the other
 * station and track prices. */
export type InterlockingKind = "box" | "flyover";

export const INTERLOCKING_DEFS: Record<
  InterlockingKind,
  { cost: number; upkeepMonthly: number; availableYear: number }
> = {
  box: { cost: 9_000, upkeepMonthly: 25, availableYear: 1860 },
  flyover: { cost: 45_000, upkeepMonthly: 30, availableYear: 1870 },
};

/** Tiles short of the junction's clearance at which a train asks a signal box for the road (without one it claims the
 * junction `CROSSING_CLAIM_LOOKAHEAD_TILES` ahead and holds it all the way in). Above what a train runs in an hour. */
export const SIGNAL_BOX_APPROACH_TILES = 0.6;

export type WorksBudget = "small" | "normal" | "large";
/** Spent by the works department in one calendar year at most, before era prices. */
export const WORKS_BUDGET: Record<WorksBudget, number> = {
  small: 30_000,
  normal: 80_000,
  large: 200_000,
};
/** Cash the works department never touches, before era prices. */
export const WORKS_CASH_RESERVE = 60_000;
/** A new work must pay for itself (price and upkeep) within so many years of the waiting it saves. */
export const WORKS_PAYBACK_YEARS = 3;
/** Share of the hours lost at a place that the work there is expected to save. */
export const WORKS_SAVED_SHARE = { loop: 0.5, box: 0.4, flyover: 0.8 } as const;
/** Below so many train-hours of waiting a month a place is left alone. */
export const WORKS_MIN_HOURS = 40;
/** At so many train-hours a month a place is marked as a jam on the map. */
export const WORKS_JAM_HOURS = 120;
/** Months a place is watched before anything is built there. */
export const WORKS_WATCH_MONTHS = 3;
/** A passing loop keeps this many tiles from the next station or loop on either side. */
export const LOOP_MIN_SPACING_TILES = 6;
/** Places remembered at most. */
export const WORKS_MAX_PLACES = 24;
