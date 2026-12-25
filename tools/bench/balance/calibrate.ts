/**
 * Phase 109: sets a map's rate level and money goals from whole games of the good player, and checks the result against the targets
 * (targets.ts). One command for a new map or after a change of the economy; how it works and how to add a map: docs/ADDING_A_MAP.md.
 *   npm run balance:map -- <region|random|random:1870|all> [--parallel=4] [--hard|--goals]
 *     (--hard: only a real map's Hard level; --goals: only the money goals)
 * Writes src/data/mapBalance.json; its games are kept in docs/bench/calibration.jsonl, so it can be stopped and started again.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { REGION_GOALS } from "../../../src/data/goals";
import balance from "../../../src/data/mapBalance.json";
import { RATE_MAX, RATE_MIN, REGION_BALANCE, randomBalance } from "../../../src/data/mapRates";
import { REGION_IDS } from "../../../src/sim/regions";
import { fingerprint, idOf, mapFingerprint, playAll, readRows, stampOf } from "./games";
import type { AnyJob, AnyRow } from "./games";
import { best, mean, median } from "./report";
import {
  ERA_YEARS,
  RANDOM_GOAL_YEARS,
  REAL_MAPS,
  STARTS,
  TARGETS,
  goalSeeds,
  judged,
  realGoalYears,
  type Job,
  type LineRow,
  type RealMap,
  type Row,
} from "./targets";

const FILE = "docs/bench/calibration.jsonl";
const parallel = Number(
  process.argv.find((a) => a.startsWith("--parallel="))?.slice("--parallel=".length) ?? 4,
);
const code = fingerprint();

const same = (r: AnyRow): boolean => r.code === code && r.stamp === stampOf(r);
let store = readRows(FILE).filter((r) => r.code === code);
writeFileSync(FILE, store.map((r) => JSON.stringify(r) + "\n").join(""));
/** The rows of `jobs`, playing those that are not there yet. */
async function games(jobs: readonly AnyJob[]): Promise<AnyRow[]> {
  const find = (j: AnyJob): AnyRow | undefined => store.find((r) => r.id === idOf(j) && same(r));
  const { rows, failed } = await playAll(
    jobs.filter((j) => !find(j)),
    { file: FILE, code, parallel },
  );
  if (failed) throw new Error(`${failed} games failed`);
  store = [
    ...store.filter((r) => !rows.some((n) => n.id === r.id && n.stamp === r.stamp)),
    ...rows,
  ];
  return jobs.map((j) => find(j)!);
}

function save(): void {
  const file = "src/data/mapBalance.json";
  writeFileSync(file, JSON.stringify(balance));
  execFileSync("npx", ["prettier", "--write", file]);
}

const good = { difficulty: "normal", player: "good" } as const;
const tenYears = (map: Job["map"], start: number, seed: number, rate?: number): Job => ({
  kind: "era",
  ...good,
  map,
  start,
  seed,
  years: ERA_YEARS,
  ...(rate !== undefined ? { rate } : {}),
});
const profit = (r: AnyRow): number => mean(r as Row, 1, ERA_YEARS);
/** Two significant figures, to the nearest: rounding down would make every goal a little too easy (Phase 112). */
const round2 = (x: number): number => {
  const digits = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.round(x / digits) * digits;
};
const twoDecimals = (x: number): number => Math.round(x * 100) / 100;
const clamp = (x: number): number => twoDecimals(Math.min(RATE_MAX, Math.max(RATE_MIN, x)));
const [PAYBACK_MIN, PAYBACK_MAX] = TARGETS.firstLinePayback;
const kilo = (x: number): string => `$${Math.round(x / 1000)}k`;

/** Limits of a map's Hard level: beyond them Hard is not the same game any more. */
const HARD_MIN = 0.75;
const HARD_MAX = 1.25;
const LADDER = [0.55, 0.7, 0.85, 1, 1.2, 1.4, 1.6];
const FLOOR = 20_000;
/** The rate at which the fitted line ln(profit) = a + e ln(rate) reaches `target`; games near `around` weigh most. */
function fittedRate(rows: readonly Row[], target: number, around: number): number {
  let [w, x, y, xx, xy] = [0, 0, 0, 0, 0];
  for (const r of rows) {
    const lr = Math.log(r.rateLevel);
    const lp = Math.log(Math.max(FLOOR, profit(r)));
    const k = Math.exp(-(((lr - Math.log(around)) / 0.35) ** 2) / 2);
    w += k;
    x += k * lr;
    y += k * lp;
    xx += k * lr * lr;
    xy += k * lr * lp;
  }
  // luck can flatten the line; no map answered its rate with less than the power 1
  const slope = Math.max(1, (w * xy - x * y) / (w * xx - x * x));
  return clamp(Math.exp(x / w + (Math.log(target) - y / w) / slope));
}

/** Years to earn back the best opening line on each of `seeds`, the median. */
async function payback(
  map: Job["map"],
  start: number,
  seeds: readonly number[],
  rate?: number,
): Promise<number> {
  const rows = await games(
    seeds.map((seed) => ({
      kind: "line" as const,
      id: `line/${map}/${start}/${seed}${rate ? `/x${rate}` : ""}`,
      map,
      start,
      seed,
      ...(rate !== undefined ? { rate } : {}),
    })),
  );
  return median(rows.map((r) => (r as LineRow).payback ?? 20));
}
/** How much to change a rate so that a first line that takes `years` takes an allowed time (it falls about with the square of the rate). */
const paybackFix = (years: number): number =>
  years < PAYBACK_MIN
    ? Math.sqrt(years / (PAYBACK_MIN * 1.05))
    : years > PAYBACK_MAX
      ? Math.min(1.2, Math.sqrt(years / (PAYBACK_MAX * 0.95)))
      : 1;

const results: string[] = [];
function verdict(name: string, checks: ReadonlyArray<readonly [what: string, ok: boolean]>): void {
  results.push(`${name}: ${checks.map(([w, ok]) => `${w} ${ok ? "ok" : "OFF"}`).join("; ")}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}
const near = (x: number, target: number): boolean =>
  x >= target / TARGETS.mapFactor && x <= target * TARGETS.mapFactor;
/** The long games a goal is set on: never the ones the report judges it by. */
const longJobs = (map: Job["map"], start: number, years: number): Job[] =>
  (years ? goalSeeds(map, start).set : []).map((seed) => ({
    ...tenYears(map, start, seed),
    kind: "free" as const,
    years,
  }));
const longGames = async (map: Job["map"], start: number, years: number): Promise<Row[]> =>
  (await games(longJobs(map, start, years))) as Row[];
/** A real map's money goals: gold at what the middle game reaches by its year, silver at three quarters of that. */
async function regionGoals(id: RealMap): Promise<void> {
  const own = REGION_BALANCE[id];
  const long = await longGames(id, REAL_MAPS[id], realGoalYears(id));
  for (const { tier, def } of REGION_GOALS[id]) {
    if (tier === "bronze" || (def.type !== "annualProfit" && def.type !== "annualRevenue"))
      continue;
    const metric = def.type === "annualProfit" ? "profit" : "revenue";
    const amount = median(long.map((r) => best(r, metric, def.byYear)));
    own.goals[tier] = round2(tier === "gold" ? amount : 0.75 * amount);
  }
  save();
  results.push(`${id}: goals ${JSON.stringify(own.goals)}`);
}
/** A random start's gold goals: what the middle game reaches in the fifty years it has. */
async function randomGoals(start: number): Promise<void> {
  const { row } = randomBalance(start);
  const long = await longGames("random", start, RANDOM_GOAL_YEARS);
  const gold = (metric: "profit" | "revenue"): number =>
    round2(median(long.map((r) => best(r, metric, start + RANDOM_GOAL_YEARS - 1))));
  Object.assign(row, { goldProfit: gold("profit"), goldRevenue: gold("revenue") });
  save();
  results.push(
    `random ${start}: gold ${kilo(row.goldProfit)} profit or ${kilo(row.goldRevenue)} revenue`,
  );
}

/** Sets how much more or less Hard's fares are on this map, so that Hard earns the wanted share of Normal. Moves no further than to the near side of
 * the target: the simple player, who earns less, suffers more from every step. */
async function hardLevel(id: RealMap): Promise<void> {
  const start = REAL_MAPS[id];
  if (!judged(id, start)) return;
  const own = REGION_BALANCE[id];
  const seeds = [1, 2, 3];
  const [low, high] = TARGETS.hardShare;
  const play = async (difficulty: Job["difficulty"], player: Job["player"]): Promise<Row[]> =>
    (await games(seeds.map((s) => ({ ...tenYears(id, start, s), difficulty, player })))) as Row[];
  const normal = median((await play("normal", "good")).map(profit));
  own.hard = 1;
  let share = 0;
  for (let i = 0; ; i++) {
    save();
    share = median((await play("hard", "good")).map(profit)) / normal;
    const goal = share > high - 0.03 ? high - 0.05 : share < low + 0.03 ? low + 0.05 : share;
    const next = twoDecimals(
      Math.min(
        HARD_MAX,
        Math.max(HARD_MIN, own.hard * (goal / Math.max(0.05, share)) ** (1 / 2.2)),
      ),
    );
    if (next === own.hard || i === 4) break;
    own.hard = next;
  }
  if (own.hard === 1) delete own.hard;
  save();
  const simple = await play("hard", "simple");
  const percent = (x: number): string => `${Math.round(100 * x)} %`;
  verdict(`${id} on Hard, x${own.hard ?? 1} of its Normal rates`, [
    [`${percent(share)} of Normal's profit`, share >= low && share <= high],
    [
      `simple player ${percent(median(simple.map(profit)) / median((await play("normal", "simple")).map(profit)))} of its Normal, ${simple.filter((r) => r.bankruptYear !== null).length} of 3 bankrupt`,
      simple.every((r) => r.bankruptYear === null),
    ],
  ]);
}

async function region(id: RealMap): Promise<void> {
  const start = REAL_MAPS[id];
  const own = (REGION_BALANCE[id] ??= { rate: 1, map: "", goals: {} });
  save(); // a new map has no entry yet, and the games read the file
  // 1. the rate at which the map gives what every map should
  const rows: Row[] = [];
  // two steps at a time; far above the target the games only get longer, not more useful
  for (let i = 0; i < LADDER.length; i += 2) {
    const steps = LADDER.slice(i, i + 2);
    const got = (await games(
      steps.flatMap((rate) => [1, 2].map((seed) => tenYears(id, start, seed, rate))),
    )) as Row[];
    rows.push(...got);
    const top = got.filter((r) => r.rate === steps.at(-1));
    if (median(top.map(profit)) > 1.5 * TARGETS.mapProfit) break;
  }
  let rate = fittedRate(rows, TARGETS.mapProfit, 1);
  for (let i = 0; i < 3; i++) {
    const more = (await games([1, 2, 3].map((s) => tenYears(id, start, s, rate)))) as Row[];
    for (const r of more) if (!rows.includes(r)) rows.push(r);
    const next = fittedRate(rows, TARGETS.mapProfit, rate);
    if (Math.abs(next / rate - 1) < 0.04) break;
    rate = next;
  }
  // 2. a first line comes first: it must pay back in reasonable time whatever the map gives later
  let years = await payback(id, start, [1], rate);
  for (let i = 0; i < 5 && paybackFix(years) !== 1; i++) {
    const next = clamp(rate * paybackFix(years));
    if (next === rate) break;
    rate = next;
    years = await payback(id, start, [1], rate);
  }
  Object.assign(own, { rate, map: mapFingerprint(id) });
  save();
  // 3. the money goals
  await regionGoals(id);
  // 4. the check, as the report will make it
  const check = (await games([1, 2, 3].map((s) => tenYears(id, start, s)))) as Row[];
  const got = median(check.map(profit));
  verdict(`${id} x${rate}`, [
    [`${kilo(got)} a year (target ${kilo(TARGETS.mapProfit)})`, near(got, TARGETS.mapProfit)],
    [
      `first line ${years.toFixed(1)} years`,
      !judged(id, start) || (years >= PAYBACK_MIN && years <= PAYBACK_MAX),
    ],
    [
      `${check.filter((r) => r.bankruptYear !== null).length} of ${check.length} bankrupt`,
      check.every((r) => r.bankruptYear === null),
    ],
  ]);
  await hardLevel(id);
}

async function random(start: number): Promise<void> {
  const { row } = randomBalance(start);
  const target = TARGETS.mapProfit * (judged("random", start) ? 1 : TARGETS.expertShare);
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  // a rate answers the rating to the power 1/2 and the profit the rate to about the power 2.2 (src/data/mapRates.ts)
  const shift = (rateFactor: number): void => {
    row.travel = Math.round((row.travel * rateFactor ** 2) / 1000) * 1000;
    save();
  };
  let got = 0;
  for (let i = 0; i < 3; i++) {
    got = median((await games(seeds.map((s) => tenYears("random", start, s)))).map(profit));
    const factor = (target / Math.max(FLOOR, got)) ** (1 / 2.2);
    if (Math.abs(factor - 1) < 0.06) break;
    shift(Math.min(1.4, Math.max(0.7, factor)));
  }
  let years = await payback("random", start, seeds.slice(0, 6));
  if (judged("random", start))
    for (let i = 0; i < 3 && paybackFix(years) !== 1; i++) {
      shift(paybackFix(years));
      years = await payback("random", start, seeds.slice(0, 6));
    }
  await randomGoals(start);
  // checked on maps the rates were not set on
  const fresh = (await games(
    seeds.map((s) => tenYears("random", start, s + seeds.length)),
  )) as Row[];
  const now = median(fresh.map(profit));
  const two = fresh.filter((r) => profit(r) >= now / 2 && profit(r) <= now * 2).length;
  verdict(`random ${start} (usual rates at a rating of ${kilo(row.travel)})`, [
    [`${kilo(now)} a year on 12 other maps (target ${kilo(target)})`, near(now, target)],
    [
      `first line ${years.toFixed(1)} years`,
      !judged("random", start) || (years >= PAYBACK_MIN && years <= PAYBACK_MAX),
    ],
    [
      `${two} of ${fresh.length} maps within a factor of two`,
      !judged("random", start) || two / fresh.length >= TARGETS.mapsWithinTwo,
    ],
  ]);
}

const what = process.argv[2] ?? "";
const [map, year] = what.split(":");
const regions = REGION_IDS.filter((id) => what === "all" || id === map);
const starts = STARTS.filter(
  (y) => what === "all" || (map === "random" && (!year || Number(year) === y)),
);
if (regions.length + starts.length === 0) {
  console.log(`usage: npm run balance:map -- <${REGION_IDS.join("|")}|random|random:1870|all>`);
  process.exit(1);
}
const only = (part: string): boolean => process.argv.includes(`--${part}`);
// all long games in one go: map by map, the last ones of each would leave the other processes idle
if (only("goals"))
  await games([
    ...regions.flatMap((id) => longJobs(id, REAL_MAPS[id], realGoalYears(id))),
    ...starts.flatMap((y) => longJobs("random", y, RANDOM_GOAL_YEARS)),
  ]);
for (const id of regions)
  await (only("hard") ? hardLevel : only("goals") ? regionGoals : region)(id);
for (const y of only("hard") ? [] : starts) await (only("goals") ? randomGoals : random)(y);
console.log(["", ...results, "", "Now run `npm run balance` for the whole report."].join("\n"));
