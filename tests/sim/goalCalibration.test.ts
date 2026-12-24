/**
 * PLAN Phase 28A / Phase 64: money goals (yearly profit or revenue; no goal counts cash) are set from the economy, not
 * guessed. The reference operator
 * (tests/sim/referenceOperator.ts) is an able player compounding the balance report's measured per-train profit;
 * gold goals must sit above it (PLAYTEST-1: "gold goals are trivially reachable"), silver near it, and nothing
 * may be out of reach. Phase 99 (owner's OK, 2026-12-23): the region goals are held against the balance report's games instead;
 * only a random map's generated gold still uses the reference operator.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DIFFICULTY } from "../../src/data/finance";
import { REGION_GOALS, strongPlayerAmount, type GoalDefByName } from "../../src/data/goals";
import { generateRandomGoals } from "../../src/sim/goals/generate";
import { createGameState } from "../../src/sim/state";
import { TARGETS, reachedInTime, type Row as BalanceRow } from "../../tools/bench/balance/targets";
import { OLD_ECONOMY, ROUTE_QUALITY, referenceOperator } from "./referenceOperator";

function reference(start: number, byYear: number, cash: number) {
  return referenceOperator(start, byYear, cash).pop()!;
}

describe("reference operator", () => {
  it("reproduces the play-test's Central Europe game on the old economy (16 trains, ~$1.1M revenue in 1869)", () => {
    const old = referenceOperator(1840, 1869, 1_000_000, OLD_ECONOMY).pop()!;
    expect(old.fleet).toBe(16);
    expect(old.revenue).toBeGreaterThan(0.8e6);
    expect(old.revenue).toBeLessThan(1.5e6); // play-test: $1.18M in 1868
    expect(ROUTE_QUALITY).toBeLessThan(0.5); // real trains earn far less than the best-route archetype
  });
});

/** The good player's games to each gold goal's year (`npm run balance`). */
const GAMES = readFileSync("docs/bench/balance.jsonl", "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as BalanceRow)
  .filter((r) => r.kind === "goal");

/** Phase 99: the goals against whole games on the map itself, not against the table they were computed from. */
describe("a region's money goals against the balance report's games on it", () => {
  for (const [region, goals] of Object.entries(REGION_GOALS)) {
    for (const { tier, def } of goals) {
      if (def.type !== "annualProfit" && def.type !== "annualRevenue") continue;
      it(`${region} ${tier}: ${def.type} ${def.amount} by ${def.byYear}`, () => {
        const played = GAMES.filter((r) => r.map === region).map((r) => {
          const g = r.goals.find((x) => x.tier === tier)!;
          return { ...g, inTime: reachedInTime(r, g) };
        });
        expect(played.length).toBeGreaterThanOrEqual(3);
        for (const g of played)
          expect(
            [g.type, g.amount, g.byYear],
            "the goal changed after the report: run `npm run balance`",
          ).toEqual([def.type, def.amount, def.byYear]);
        const share = played.filter((g) => g.inTime !== null).length / played.length;
        expect(share, "in reach").toBeGreaterThanOrEqual(TARGETS.goldShare[0]);
        // Silver may come in every game; gold must not.
        if (tier === "gold") expect(share, "not trivial").toBeLessThanOrEqual(TARGETS.goldShare[1]);
      });
    }
  }
});

describe("generated goals", () => {
  it("random maps: the gold goal is out of the able player's easy reach and within sight, Easy to Hard", () => {
    for (const difficulty of ["easy", "normal", "hard"] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const state = createGameState({
          seed,
          size: "small",
          waterLevel: "normal",
          roughness: "normal",
          difficulty,
        });
        const gold = generateRandomGoals(state).find((g) => g.tier === "gold")!;
        if (gold.def.type !== "annualProfit" && gold.def.type !== "annualRevenue") continue;
        checkMoneyGoal(
          gold.def as Extract<GoalDefByName, { type: "annualProfit" | "annualRevenue" }>,
          "gold",
          state.startYear,
          DIFFICULTY[difficulty].startingCash,
        );
      }
    }
  });
});

function checkMoneyGoal(
  def: Extract<GoalDefByName, { type: "annualProfit" | "annualRevenue" }>,
  tier: "bronze" | "silver" | "gold",
  startYear: number,
  startCash: number,
): void {
  const ref = reference(startYear, def.byYear, startCash);
  const reached = def.type === "annualProfit" ? ref.profit : ref.revenue;
  const ratio = def.amount / reached;
  if (tier === "gold") {
    expect(ratio, "gold must not be trivial").toBeGreaterThanOrEqual(0.8);
    expect(ratio, "gold must stay reachable").toBeLessThanOrEqual(3);
  } else {
    expect(ratio, "silver/bronze must not be trivial").toBeGreaterThanOrEqual(0.3);
    expect(ratio, "silver must stay reachable").toBeLessThanOrEqual(1.5);
  }
}

describe("goal amounts follow the Phase 65 strong-player formula", () => {
  it("restates the bench median in the goal year's money and rounds down to two figures", () => {
    // Phase 90 medians. 1900 row, revenue year 5: $1.37M earned in 1904, restated to 1920 money (price index ratio about 1.09 = 1.5M), rounded down.
    expect(strongPlayerAmount("revenue", 5, 1920)).toBe(1_500_000);
    // 1870 row, year 16: $1.06M earned in 1885 (price index 1.67), asked in 1870 money (1.48): 0.94M.
    expect(strongPlayerAmount("profit", 16, 1870)).toBe(940_000);
  });

  it("no region goal counts cash or net worth", () => {
    for (const goals of Object.values(REGION_GOALS))
      for (const { def } of goals) expect(def.type).not.toBe("netWorth");
  });
});
