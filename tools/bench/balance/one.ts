/** Phase 98: plays one game of the balance report (run.ts starts these). `npx tsx tools/bench/balance/one.ts '<job json>' <code>` -> `ROW {json}`.
 * With a third argument, the row's stamp (games.ts). */
import { ledgerRevenue } from "../../../src/data/finance";
import type { Goal } from "../../../src/sim/goals/types";
import { playCompany } from "../difficulty/play";
import { isMoney, jobId, type Job, type Row } from "./targets";

const job = JSON.parse(process.argv[2]!) as Job;
/** A goal game may end once every money goal is reached, but not before this many years. */
const GOAL_MIN_YEARS = 15;

/** The good player tries its first line out before it chooses (Phase 109; before, it played every game twice, towns first and freight first). */
type Style = "simple" | "best";

function play(style: Style): Row {
  const revenue: number[] = [];
  const reached = new Map<string, number>();
  let goals: Goal[] = [];
  let trains = 0;
  let lines = 0;
  let rateLevel = 1;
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
      readsDemand: true,
      throughLines: good,
      triesFirstLine: good,
      ...(job.rate !== undefined ? { rateLevel: job.rate } : {}),
      onYear: (s, bot) => {
        revenue.push(Math.round(ledgerRevenue(s.finance.lastYear)));
        goals = s.goals;
        rateLevel = s.rateLevel ?? 1;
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
    stamp: process.argv[4] ?? "",
    ...job,
    style,
    rateLevel,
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

const row = play(job.player === "good" ? "best" : "simple");
console.log("ROW " + JSON.stringify(row));
