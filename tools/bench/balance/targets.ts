/**
 * Phase 98: what "balanced" means, as numbers (owner's OK, 2026-12-23). The report (report.ts) judges the game against these and nothing else;
 * a target is changed by the owner, never to make a result look right.
 */
import { isExpertStart } from "../../../src/data/finance";
import { RANDOM_START_YEAR_CHOICES } from "../../../src/data/mapGen";

export const TARGETS = {
  /** Years until the first line has earned back its track, stations and trains (good player, Normal, median per map and start). */
  firstLinePayback: [1.5, 3],
  /** On random maps, the richest start year earns at most this many times what the poorest does (good player, Normal, real money). */
  eraRatio: 2,
  /** What the good player earns on Hard, as a share of Normal (operating profit of ten years, median per map and start). */
  hardShare: [0.4, 0.6],
  /** Share of the good player's Normal games that reach the map's gold goal in time ("about half"). */
  goldShare: [1 / 3, 2 / 3],
} as const;

/** What a person can start: a real map has its own fixed start year, a random map any of `RANDOM_START_YEAR_CHOICES`. */
export const REAL_MAPS = {
  "central-eu": 1840,
  gb: 1830,
  "us-east": 1830,
  "us-west": 1860,
} as const;
export type RealMap = keyof typeof REAL_MAPS;
export const MAPS = [...(Object.keys(REAL_MAPS) as RealMap[]), "random"] as const;
export const STARTS = RANDOM_START_YEAR_CHOICES;
/** Starts the New Game screen calls "expert" are shown, but left out of `eraRatio`. */
export const JUDGED_STARTS = STARTS.filter((y) => !isExpertStart(y, true));
/** Real maps are never expert by age; every start from the Depression years is. */
export const judged = (map: string, start: number): boolean =>
  !isExpertStart(start, map === "random");
export const ERA_YEARS = 10;
/** Random maps: every seed is another map. Real maps: only events and prices differ. */
export const RANDOM_SEEDS = [1, 2, 3, 4, 5, 6] as const;
export const REAL_SEEDS = [1, 2, 3] as const;
/** Goal games run to the end of the gold goal's year. */
export const REAL_GOLD_YEAR: Record<RealMap, number> = {
  "central-eu": 1875,
  gb: 1865,
  "us-east": 1900,
  "us-west": 1900,
};
export const RANDOM_GOAL_STARTS = STARTS;
/** Their gold is due after 50 years; games stop at 30 (late years with hundreds of trains take the longest to play and add the least). */
export const RANDOM_GOAL_YEARS = 30;
/** Only money goals are judged: the bots earn, they do not try to grow a town, reach a city or deliver a cargo. */
export const isMoney = (type: string): boolean =>
  type === "annualProfit" || type === "annualRevenue";

/** `simple` = the canary's player (Phase 83 "cautious"): one network, at most 8 trains a line; since Phase 106 it reads the passenger figures
 * the station sheet shows (before, it planned lines by rule of thumb and went bankrupt on them in 1950). `good` = buys trains by the game's estimate,
 * starts second lines, and plays every game twice, towns first and freight first; the better game counts. */
export type Player = "simple" | "good";
export interface Job {
  kind: "era" | "goal";
  map: (typeof MAPS)[number];
  start: number;
  difficulty: "normal" | "hard";
  player: Player;
  seed: number;
  years: number;
}
export interface Row extends Job {
  id: string;
  /** Fingerprint of the game and player code the row was made with. */
  code: string;
  /** How the better of the good player's two games was played. */
  style: "simple" | "passengers" | "freight";
  startCash: number;
  /** Operating profit and revenue per completed year, $ of that year. */
  profit: number[];
  revenue: number[];
  netWorth: number;
  bankruptYear: number | null;
  paybackYears: number | null;
  /** Goals of the map: the year each was reached (null = not in the game's time). */
  goals: Array<{
    tier: string;
    type: string;
    byYear: number;
    amount?: number;
    reached: number | null;
  }>;
  lines: number;
  trains: number;
  seconds: number;
}
/**
 * The year a goal was reached in time, or null. The game books a year's profit goal on 1 January of the next year (and still counts it, whatever the
 * deadline), after the row's last look at it on 31 December, so `reached` is a year late and misses the last year; the profits themselves tell.
 */
export function reachedInTime(row: Row, goal: Row["goals"][number]): number | null {
  let year = goal.reached;
  if (goal.type === "annualProfit" && goal.amount !== undefined) {
    const i = row.profit.findIndex((p) => p >= goal.amount!);
    year = i < 0 ? null : row.start + i;
  }
  return year !== null && year <= goal.byYear ? year : null;
}
/** One start's opening lines, each built on its own (firstLines.ts). */
export interface LineRow {
  kind: "line";
  id: string;
  code: string;
  map: Job["map"];
  start: number;
  seed: number;
  /** Years the best line needs to earn back what it cost, at its second year's profit; null = none earns anything. */
  payback: number | null;
  /** Different lines that pay back within five years, and all that were tried. */
  withinFive: number;
  tried: number;
  best: Array<{
    what: string;
    trains: number;
    costK: number;
    netK: number;
    payback: number | null;
  }>;
}
export type LineJob = Pick<LineRow, "kind" | "id" | "map" | "start" | "seed">;
/** Real maps: one seed, because the map is the same and two years meet few events. */
export function lineJobs(quick: boolean): LineJob[] {
  const starts: Array<[Job["map"], number, readonly number[]]> = [
    ...(Object.entries(REAL_MAPS) as Array<[RealMap, number]>).map(
      ([m, y]): [Job["map"], number, readonly number[]] => [m, y, [1]],
    ),
    ...STARTS.map((y): [Job["map"], number, readonly number[]] => [
      "random",
      y,
      quick ? RANDOM_SEEDS.slice(0, 3) : RANDOM_SEEDS,
    ]),
  ];
  return starts.flatMap(([map, start, seeds]) =>
    seeds.map((seed) => ({
      kind: "line" as const,
      id: `line/${map}/${start}/${seed}`,
      map,
      start,
      seed,
    })),
  );
}
export const jobId = (j: Job): string =>
  `${j.kind}/${j.map}/${j.start}/${j.difficulty}/${j.player}/${j.seed}`;

export function allJobs(quick: boolean): Job[] {
  const out: Job[] = [];
  const randomSeeds = quick ? RANDOM_SEEDS.slice(0, 2) : RANDOM_SEEDS;
  const realSeeds = quick ? REAL_SEEDS.slice(0, 1) : REAL_SEEDS;
  const real = Object.entries(REAL_MAPS) as Array<[RealMap, number]>;
  // the longest games first, so that no single one is left running at the end
  const goal = { kind: "goal", difficulty: "normal", player: "good" } as const;
  for (const seed of realSeeds)
    for (const [map, start] of real)
      out.push({ ...goal, map, start, seed, years: REAL_GOLD_YEAR[map] - start + 1 });
  for (const seed of randomSeeds)
    for (const start of RANDOM_GOAL_STARTS)
      out.push({ ...goal, map: "random", start, seed, years: RANDOM_GOAL_YEARS });
  for (const player of ["good", "simple"] as const)
    for (const difficulty of ["normal", "hard"] as const) {
      const era = { kind: "era", difficulty, player, years: ERA_YEARS } as const;
      for (const seed of randomSeeds)
        for (const start of STARTS) out.push({ ...era, map: "random", start, seed });
      for (const seed of realSeeds)
        for (const [map, start] of real) out.push({ ...era, map, start, seed });
    }
  return out;
}
