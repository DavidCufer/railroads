/**
 * Board meetings (Phase 111, docs/SPEC.md §11e): every `MEETING_YEARS` years the board lays three courses on the table; the one chosen holds
 * until the next meeting. Each course gives something and costs something, so which is best depends on the railway. No choice = business as usual.
 */
export const MEETING_YEARS = 5;
export const COURSES_OFFERED = 3;

/** What a course can change; every value is a factor on the usual figure (absent = 1). */
export type CourseEffect =
  | "passengerFares"
  | "freightRates"
  | "building"
  | "running"
  | "breakdowns"
  | "interest"
  | "land"
  | "contracts";

export type CourseId =
  "passengers" | "freight" | "expansion" | "thrift" | "workshops" | "bankers" | "neighbours";

/** Sized from the books of whole games (docs/explore/board-111.md): in most railways a course is worth between -3 % and +7 % of the yearly
 * profit, more where it fits. Building takes about 60 % of the profit of a growing railway, running the trains 12 %, land 8 %, interest 2 %. */
export const COURSES: Record<CourseId, Partial<Record<CourseEffect, number>>> = {
  passengers: { passengerFares: 1.06, freightRates: 0.9 },
  freight: { freightRates: 1.15, passengerFares: 0.97 },
  expansion: { building: 0.85, running: 1.15 },
  thrift: { running: 0.7, building: 1.1 },
  workshops: { breakdowns: 0.3, running: 1.03 },
  bankers: { interest: 0.5, running: 1.05 },
  neighbours: { land: 0.5, contracts: 1.3, running: 1.1 },
};
export const COURSE_IDS = Object.keys(COURSES) as CourseId[];

/** Effects where a higher factor is good for the railway; for the others a lower one is. */
export const HIGHER_IS_BETTER: ReadonlySet<CourseEffect> = new Set<CourseEffect>([
  "passengerFares",
  "freightRates",
  "contracts",
]);
