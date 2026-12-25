/**
 * Phase 98: what "balanced" means, as numbers (owner's OK, 2026-12-23). The report (report.ts) judges the game against these and nothing else;
 * a target is changed by the owner, never to make a result look right.
 */
import { isExpertStart } from "../../../src/data/finance";
import { REGION_GOALS, randomGoldAmount } from "../../../src/data/goals";
import { RANDOM_START_YEAR_CHOICES } from "../../../src/data/mapGen";
import { REGIONS, REGION_IDS, type RegionId } from "../../../src/sim/regions";

export const TARGETS = {
  /** Years until the first line has earned back its track, stations and trains (good player, Normal, median per map and start). */
  firstLinePayback: [1.5, 3],
  /** On random maps, the richest start year earns at most this many times what the poorest does (good player, Normal, real money). */
  eraRatio: 2,
  /** Phase 109: what every map should offer: the good player's operating profit a year over the first ten years, in 1830 dollars (Normal). It is
   * what the random maps of the non-expert starts gave before maps had their own rates, so the usual game stays as it was. */
  mapProfit: 800_000,
  /** Every map a person can pick lands within this factor of `mapProfit`: the median of a real map's games, and of a start's random maps. */
  mapFactor: 1.5,
  /** Expert starts offer this share of it. */
  expertShare: 0.5,
  /** Of the single random maps, at least this share lies within a factor of two of their start's median. */
  mapsWithinTwo: 0.8,
  /** What the good player earns on Hard, as a share of Normal (operating profit of ten years, median per map and start). */
  hardShare: [0.4, 0.6],
  /** Share of the good player's Normal games that reach the map's gold goal in time ("about half"). */
  goldShare: [1 / 3, 2 / 3],
} as const;

export type RealMap = RegionId;
const perRegion = (f: (id: RegionId) => number): Record<RealMap, number> =>
  Object.fromEntries(REGION_IDS.map((id) => [id, f(id)])) as Record<RealMap, number>;
/** What a person can start: a real map has its own fixed start year, a random map any of `RANDOM_START_YEAR_CHOICES`. Read from the game, so a
 * new region is in the report as soon as it is in the game (Phase 109). */
export const REAL_MAPS = perRegion((id) => REGIONS[id]!.startYear);
export const MAPS = [...REGION_IDS, "random"] as const;
export const STARTS = RANDOM_START_YEAR_CHOICES;
/** Starts the New Game screen calls "expert" are shown, but left out of `eraRatio`. */
export const JUDGED_STARTS = STARTS.filter((y) => !isExpertStart(y, true));
/** Real maps are never expert by age; every start from the Depression years is. */
export const judged = (map: string, start: number): boolean =>
  !isExpertStart(start, map === "random");
export const ERA_YEARS = 10;
/** Random maps: every seed is another map. Real maps: only events and prices differ. */
export const RANDOM_SEEDS = [1, 2, 3, 4, 5, 6] as const;
/** Phase 109: the good player's ten years on Normal are played on twice as many random maps, because every one of them is judged. */
export const MAP_SEEDS = [...RANDOM_SEEDS, 7, 8, 9, 10, 11, 12] as const;
export const REAL_SEEDS = [1, 2, 3] as const;
/** Phase 112: the long games that judge the goals. The goals are set on other games (`GOAL_SET_SEEDS`, calibrate.ts): judged on the ones it was set on, a
 * goal looks better than it is. */
export const GOAL_SEEDS = { real: [1, 2, 3, 4, 5, 6], random: MAP_SEEDS } as const;
export const GOAL_SET_SEEDS = {
  real: [101, 102, 103, 104, 105, 106],
  random: [101, 102, 103, 104, 105, 106, 107, 108],
} as const;
/** Maps whose first goals the judging games showed to be off (a region, or "random/1850"). Those games are then used to set the goals too, which makes twice
 * as many, and the new goals are judged by games not played before. */
const SECOND_ROUND: readonly string[] = ["gb", "us-west"];
export function goalSeeds(
  map: Job["map"],
  start: number,
): { set: readonly number[]; judge: readonly number[] } {
  const kind = map === "random" ? "random" : "real";
  const [set, judge] = [GOAL_SET_SEEDS[kind], GOAL_SEEDS[kind]];
  if (!SECOND_ROUND.includes(map === "random" ? `random/${start}` : map)) return { set, judge };
  return { set: [...set, ...judge], judge: judge.map((seed) => seed + judge.length) };
}
/** A random map's gold is due after 50 years, and the games run that long (until Phase 112 they stopped at 30 and the rest was guessed). */
export const RANDOM_GOAL_YEARS = 51;
/** Only money goals are judged: the bots earn, they do not try to grow a town, reach a city or deliver a cargo. */
export const isMoney = (type: string): boolean =>
  type === "annualProfit" || type === "annualRevenue";
/** Years a real map's long games run: to the end of its last money goal's year. */
export const realGoalYears = (id: RealMap): number =>
  Math.max(
    ...REGION_GOALS[id].map(({ def }) =>
      isMoney(def.type) && "byYear" in def ? def.byYear - REAL_MAPS[id] + 1 : 0,
    ),
  );

/** `simple` = the canary's player (Phase 83 "cautious"): one network, at most 8 trains a line; since Phase 106 it reads the passenger figures
 * the station sheet shows (before, it planned lines by rule of thumb and went bankrupt on them in 1950). `good` = buys trains by the game's estimate,
 * starts second lines, grows lines to several stops and tries its first line out before it chooses (Phase 109). */
export type Player = "simple" | "good";
export interface Job {
  /** `free`: a long game, played to the last money goal's year whether the goals are reached or not. */
  kind: "era" | "free";
  map: (typeof MAPS)[number];
  start: number;
  difficulty: "normal" | "hard";
  player: Player;
  seed: number;
  years: number;
  /** Rate level to play at instead of the map's own (calibrate.ts). */
  rate?: number;
}
export interface Row extends Job {
  id: string;
  /** Fingerprint of the game and player code the row was made with. */
  code: string;
  /** Fingerprint of the map and its own rates and goals (games.ts): a game counts only while they are the same. */
  stamp: string;
  style: "simple" | "best";
  /** The rate level it was played at. */
  rateLevel: number;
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
export interface JudgedGoal {
  tier: string;
  type: string;
  byYear: number;
  amount?: number;
  /** The year it was reached in time, or null. */
  inTime: number | null;
}
/**
 * The goals a long game is held against, as they are in the game now. A money goal is read off the yearly figures: a new amount needs no new games
 * (reaching a goal also earns a land grant, too little to matter), and the year is right (the game books a year's profit goal on 1 January of the
 * next year). A random map asks for profit or for revenue, by its seed; every random game is held against both, which tells twice as much.
 */
export function judgedGoals(row: Row): JudgedGoal[] {
  const money = (tier: string, type: string, amount: number, byYear: number): JudgedGoal => {
    const year = row[type === "annualProfit" ? "profit" : "revenue"]
      .slice(0, byYear - row.start + 1)
      .findIndex((x) => x >= amount);
    return { tier, type, byYear, amount, inTime: year < 0 ? null : row.start + year };
  };
  if (row.map !== "random")
    return REGION_GOALS[row.map].map(({ tier, def }) => {
      if (def.type === "annualProfit" || def.type === "annualRevenue")
        return money(tier, def.type, def.amount, def.byYear);
      const g = row.goals.find((x) => x.tier === tier)!;
      return { ...g, inTime: g.reached !== null && g.reached <= g.byYear ? g.reached : null };
    });
  const due = row.start + RANDOM_GOAL_YEARS - 1;
  return [
    ...row.goals
      .filter((g) => g.tier !== "gold")
      .map((g) => ({
        ...g,
        inTime: g.reached !== null && g.reached <= g.byYear ? g.reached : null,
      })),
    money("gold", "annualProfit", randomGoldAmount("profit", row.start), due),
    money("gold", "annualRevenue", randomGoldAmount("revenue", row.start), due),
  ];
}
/** The chance of a count at least as far out as `hits` of `n`, if the true share were just at the nearer end of the wanted range; 1 inside it. Few
 * games can miss the range by luck alone: a goal is clearly off when this is below `CLEARLY`. */
export function chanceOfLuck(hits: number, n: number): number {
  const [lo, hi] = TARGETS.goldShare;
  const share = hits / n;
  if (share >= lo && share <= hi) return 1;
  // the count of those who miss above the range is the mirror image of the count of those who reach it below
  const [p, k] = share < lo ? [lo, hits] : [1 - hi, n - hits];
  let term = (1 - p) ** n;
  let sum = term;
  for (let i = 1; i <= k; i++) {
    term *= ((n - i + 1) / i) * (p / (1 - p));
    sum += term;
  }
  return sum;
}
export const CLEARLY = 0.1;
/** One start's opening lines, each built on its own (firstLines.ts). */
export interface LineRow {
  kind: "line";
  id: string;
  code: string;
  stamp: string;
  map: Job["map"];
  start: number;
  seed: number;
  rate?: number;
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
export type LineJob = Pick<LineRow, "kind" | "id" | "map" | "start" | "seed" | "rate">;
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
  `${j.kind}/${j.map}/${j.start}/${j.difficulty}/${j.player}/${j.seed}${j.rate ? `/x${j.rate}` : ""}`;

export function allJobs(quick: boolean): Job[] {
  const out: Job[] = [];
  const randomSeeds = quick ? RANDOM_SEEDS.slice(0, 2) : RANDOM_SEEDS;
  const realSeeds = quick ? REAL_SEEDS.slice(0, 1) : REAL_SEEDS;
  const real = Object.entries(REAL_MAPS) as Array<[RealMap, number]>;
  // the longest games first, so that no single one is left running at the end
  const long = { kind: "free", difficulty: "normal", player: "good" } as const;
  const turns = (map: Job["map"], start: number, years: number, few: readonly number[]): Job[] =>
    (years ? goalSeeds(map, start).judge : [])
      .slice(0, quick ? few.length : undefined)
      .map((seed) => ({ ...long, map, start, seed, years }));
  out.push(
    ...real.flatMap(([map, start]) => turns(map, start, realGoalYears(map), realSeeds)),
    ...STARTS.flatMap((start) => turns("random", start, RANDOM_GOAL_YEARS, randomSeeds)),
  );
  for (const player of ["good", "simple"] as const)
    for (const difficulty of ["normal", "hard"] as const) {
      const era = { kind: "era", difficulty, player, years: ERA_YEARS } as const;
      const seeds =
        player === "good" && difficulty === "normal" && !quick ? MAP_SEEDS : randomSeeds;
      for (const seed of seeds)
        for (const start of STARTS) out.push({ ...era, map: "random", start, seed });
      for (const seed of realSeeds)
        for (const [map, start] of real) out.push({ ...era, map, start, seed });
    }
  return out;
}
