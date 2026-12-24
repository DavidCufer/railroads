/** Phase 98: plays one game of the balance report (run.ts starts these). `npx tsx tools/bench/balance/one.ts '<job json>' <code>` -> `ROW {json}`. */
import { ledgerRevenue } from "../../../src/data/finance";
import type { Goal } from "../../../src/sim/goals/types";
import { playCompany } from "../difficulty/play";
import { isMoney, jobId, type Job, type Row } from "./targets";

const job = JSON.parse(process.argv[2]!) as Job;
/** A goal game may end once every money goal is reached, but not before this many years. */
const GOAL_MIN_YEARS = 15;

/** Good player only: `passengers` plans towns first, `freight` reads the demand figures and starts with whatever pays (Phase 98). */
type Style = "simple" | "passengers" | "freight";

function play(style: Style): Row {
  const revenue: number[] = [];
  const reached = new Map<string, number>();
  let goals: Goal[] = [];
  let trains = 0;
  let lines = 0;
  const good = style !== "simple";
  const r = playCompany(
    {
      kind: job.map === "random" ? "random" : "region",
      id: job.map === "random" ? `random:${job.seed}` : job.map,
      startYear: job.start,
      difficulty: job.difficulty,
    },
    "cautious",
    {
      seed: job.seed,
      years: job.years,
      quick: true,
      smartTrains: good,
      separateLines: good,
      heedsNeeds: true,
      readsDemand: style !== "passengers",
      onYear: (s, bot) => {
        revenue.push(Math.round(ledgerRevenue(s.finance.lastYear)));
        goals = s.goals;
        for (const id of s.goalsCompleted)
          if (!reached.has(id)) reached.set(id, job.start + revenue.length - 1);
        trains = s.trains.length;
        lines = bot.lines.length;
      },
      stopAfterYear: () =>
        job.kind === "goal" &&
        revenue.length >= GOAL_MIN_YEARS &&
        goals.every((g) => reached.has(g.id) || !isMoney(g.def.type)),
    },
  );
  return {
    id: jobId(job),
    code: process.argv[3] ?? "",
    ...job,
    style,
    startCash: r.startCash,
    profit: r.profit.map(Math.round),
    revenue,
    netWorth: Math.round(r.netWorth),
    bankruptYear: r.bankruptYear,
    paybackYears: r.paybackYears,
    goals: goals.map((g) => ({
      tier: g.tier,
      type: g.def.type,
      byYear: "byYear" in g.def ? g.def.byYear : g.def.withinYear,
      ...("amount" in g.def ? { amount: g.def.amount } : {}),
      reached: reached.get(g.id) ?? null,
    })),
    lines,
    trains,
    seconds: r.seconds,
  };
}

/** The good player's better game: not bankrupt, then gold sooner (goal games), then the higher profit over the years both played. */
function better(a: Row, b: Row): Row {
  const broke = (r: Row): number => (r.bankruptYear === null ? 1 : 0);
  if (broke(a) !== broke(b)) return broke(a) > broke(b) ? a : b;
  const gold = (r: Row): number => r.goals.find((g) => g.tier === "gold")?.reached ?? Infinity;
  if (job.kind === "goal" && gold(a) !== gold(b)) return gold(a) < gold(b) ? a : b;
  const n = Math.min(a.profit.length, b.profit.length);
  const sum = (r: Row): number => r.profit.slice(0, n).reduce((x, y) => x + y, 0);
  return sum(a) >= sum(b) ? a : b;
}

const row = job.player === "good" ? better(play("passengers"), play("freight")) : play("simple");
console.log("ROW " + JSON.stringify(row));
