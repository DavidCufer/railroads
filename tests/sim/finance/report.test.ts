import { beforeAll, describe, expect, it } from "vitest";
import { LOAN_INCREMENT, type DetailedPeriod } from "../../../src/data/finance";
import { removeStation, repayLoan, sellTrain, takeLoan } from "../../../src/sim/commands";
import {
  buildItems,
  cashFlow,
  costSplit,
  incomeItems,
  incomeSplit,
  lineWinners,
  monthColumns,
  runningItems,
  spanData,
  stationEarnings,
  totalsOf,
  trainWinners,
  yearColumns,
  type Span,
} from "../../../src/sim/finance/report";
import type { GameState } from "../../../src/sim/state";
import { deserializeGameState, serializeGameState } from "../../../src/save/serialize";
import { playCompany } from "../../../tools/bench/difficulty/play";

const SPANS: Span[] = ["last12", "year", "lastYear"];
const sum = (items: Array<{ value: number }>): number => items.reduce((a, i) => a + i.value, 0);
const profits = (rows: Array<{ profit: number }>): number => rows.reduce((a, r) => a + r.profit, 0);

/** Three years of a bench company with a rival, then a loan, a part repayment and some selling off. */
let state: GameState;
beforeAll(() => {
  let last: GameState | undefined;
  playCompany(
    { kind: "region", id: "us-west", startYear: 1860, difficulty: "normal", rival: true },
    "cautious",
    {
      seed: 1,
      years: 3,
      quick: true,
      smartTrains: true,
      separateLines: true,
      readsDemand: true,
      onYear: (s) => (last = s),
    },
  );
  state = last!;
  takeLoan(state, LOAN_INCREMENT);
  repayLoan(state, LOAN_INCREMENT);
  takeLoan(state, LOAN_INCREMENT);
  sellTrain(state, state.trains[0]!.id);
  for (const s of [...state.stations]) if (removeStation(state, s.id).ok) break;
}, 120_000);

/** Every split of a period adds up to what it splits. */
function reconciles(p: DetailedPeriod): void {
  const t = totalsOf(p);
  expect(sum(incomeItems(p))).toBeCloseTo(t.income, 0);
  expect(sum(runningItems(p))).toBeCloseTo(t.running, 0);
  expect(sum(buildItems(p))).toBeCloseTo(t.build, 0);
  for (const item of incomeItems(p).filter((i) => !i.id.startsWith("i:"))) {
    if (item.id === "contracts" || item.id === "freight") continue;
    const split = incomeSplit(state, p, item.id);
    expect(sum(split.lines)).toBeCloseTo(item.value, 0);
    expect(sum(split.stations)).toBeCloseTo(item.value, 0);
  }
  for (const item of runningItems(p)) {
    const split = costSplit(state, p, item.id);
    for (const part of [split.parts, split.trains])
      if (part.length > 0) expect(sum(part)).toBeCloseTo(item.value, 0);
  }
  for (const w of [lineWinners(state, p), trainWinners(state, p)])
    expect(profits(w.rows) + sum(w.extras)).toBeCloseTo(t.profit, 0);
  expect(sum(stationEarnings(p))).toBeCloseTo(p.passengers + p.mail + p.freight, 0);
}

describe("finance report (Phase 114)", () => {
  it("adds up at every level, for every period", () => {
    for (const span of SPANS) reconciles(spanData(state, span).period);
  });

  it("attributes fares and train costs to trains", () => {
    const p = spanData(state, "last12").period;
    const trains = trainWinners(state, p);
    const untied = trains.extras.find((e) => e.id === "untied")?.value ?? 0;
    expect(Math.abs(untied)).toBeLessThan(1);
    expect(costSplit(state, p, "fuel").trains.some((i) => i.id === "other")).toBe(false);
    expect(buildItems(spanData(state, "lastYear").period).some((i) => i.id === "b:other")).toBe(
      false,
    );
  });

  it("explains every dollar of cash", () => {
    for (const span of SPANS) {
      const f = cashFlow(state, span);
      expect(f.start).toBeDefined();
      const end = f.start! + f.income - f.running - f.build + f.borrowed - f.repaid + f.refunds;
      expect(end + f.other + (f.thisMonth ?? 0)).toBeCloseTo(f.end!, 0);
      // a year's book is rounded to whole dollars
      expect(Math.abs(f.other)).toBeLessThan(20);
    }
    expect(cashFlow(state, "last12").borrowed).toBeGreaterThan(0);
    // the sale was this month, which the 12 closed months do not count
    expect(cashFlow(state, "year").refunds).toBeGreaterThan(0);
  });

  it("counts the same 12 months on the cash screen as on the Money tab", () => {
    const f = cashFlow(state, "last12");
    const t = totalsOf(spanData(state, "last12").period);
    expect([f.income, f.running, f.build]).toEqual([t.income, t.running, t.build]);
  });

  it("keeps the years, and survives a save", () => {
    expect(state.finance.yearBooks!.length).toBe(3);
    expect(yearColumns(state).length).toBe(4);
    expect(monthColumns(state).length).toBe(13);
    const loaded = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(state))));
    expect(cashFlow(loaded, "lastYear")).toEqual(cashFlow(state, "lastYear"));
    expect(spanData(loaded, "last12").period).toEqual(spanData(state, "last12").period);
  });

  it("shows what an older save has, with the rest named as such", () => {
    const old = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(state))));
    const f = old.finance;
    delete f.yearBooks;
    for (const p of [f.thisMonth, f.thisYear, f.lastYear, ...f.monthHistory]) delete p.detail;
    const p = spanData(old, "last12").period;
    const t = totalsOf(p);
    expect(sum(buildItems(p))).toBeCloseTo(t.build, 0);
    const lines = lineWinners(old, p);
    expect(profits(lines.rows) + sum(lines.extras)).toBeCloseTo(t.profit, 0);
    const cash = cashFlow(old, "year");
    expect(cash.start).toBeDefined();
    expect(cash.other).toBeCloseTo(0, 6);
  });
});
