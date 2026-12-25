/**
 * PLAN Phase 28A / Phase 64: money goals (yearly profit or revenue; no goal counts cash) are set from the economy, not
 * guessed. The reference operator
 * (tests/sim/referenceOperator.ts) is an able player compounding the balance report's measured per-train profit;
 * gold goals must sit above it (PLAYTEST-1: "gold goals are trivially reachable"), silver near it, and nothing
 * may be out of reach. Phase 99 (owner's OK, 2026-12-23): the goals are held against the balance report's games instead;
 * Phase 100: a random map's generated gold too.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGION_GOALS, randomGoldAmount, strongPlayerAmount } from "../../src/data/goals";
import { createGameState } from "../../src/sim/state";
import {
  CLEARLY,
  RANDOM_GOAL_YEARS,
  STARTS,
  TARGETS,
  chanceOfLuck,
  isMoney,
  judgedGoals,
  type JudgedGoal,
  type Row as BalanceRow,
} from "../../tools/bench/balance/targets";
import { OLD_ECONOMY, ROUTE_QUALITY, referenceOperator } from "./referenceOperator";

describe("reference operator", () => {
  it("reproduces the play-test's Central Europe game on the old economy (16 trains, ~$1.1M revenue in 1869)", () => {
    const old = referenceOperator(1840, 1869, 1_000_000, OLD_ECONOMY).pop()!;
    expect(old.fleet).toBe(16);
    expect(old.revenue).toBeGreaterThan(0.8e6);
    expect(old.revenue).toBeLessThan(1.5e6); // play-test: $1.18M in 1868
    expect(ROUTE_QUALITY).toBeLessThan(0.5); // real trains earn far less than the best-route archetype
  });
});

/** The good player's games to each money goal's year (`npm run balance`); the goals were set on other games (Phase 112). */
const GAMES = readFileSync("docs/bench/balance.jsonl", "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as BalanceRow)
  .filter((r) => r.kind === "free");
const moneyGoals = (row: BalanceRow, tier: string): JudgedGoal[] =>
  judgedGoals(row).filter((g) => g.tier === tier && isMoney(g.type));
const count = (goals: readonly JudgedGoal[]): number =>
  goals.filter((g) => g.inTime !== null).length;

/** Phase 99: the goals against whole games on the map itself, not against the table they were computed from. */
describe("the money goals against the balance report's games", () => {
  it("gold is reached in a third to two thirds of all games", () => {
    const all = GAMES.flatMap((r) => moneyGoals(r, "gold"));
    expect(all.length).toBeGreaterThanOrEqual(150);
    const share = count(all) / all.length;
    expect(share, "in reach").toBeGreaterThanOrEqual(TARGETS.goldShare[0]);
    expect(share, "not trivial").toBeLessThanOrEqual(TARGETS.goldShare[1]);
  });

  // a single map has few games, which can miss the range by luck; one that is clearly outside it has a wrong goal
  for (const [region, goals] of Object.entries(REGION_GOALS))
    for (const { tier, def } of goals) {
      if (def.type !== "annualProfit" && def.type !== "annualRevenue") continue;
      it(`${region} ${tier}: ${def.type} ${def.amount} by ${def.byYear}`, () => {
        const played = GAMES.filter((r) => r.map === region).flatMap((r) => moneyGoals(r, tier));
        expect(played.length).toBeGreaterThanOrEqual(6);
        const hits = count(played);
        // Silver may come in every game; gold must not.
        if (tier === "gold" || hits / played.length < TARGETS.goldShare[0])
          expect(chanceOfLuck(hits, played.length)).toBeGreaterThanOrEqual(CLEARLY);
      });
    }

  for (const start of STARTS)
    it(`random ${start} gold`, () => {
      const games = GAMES.filter((r) => r.map === "random" && r.start === start);
      expect(games.length).toBeGreaterThanOrEqual(12);
      const goals = games.flatMap((r) => moneyGoals(r, "gold"));
      // each game counts once, although it is held against a profit and a revenue goal
      const hits = Math.round((count(goals) / goals.length) * games.length);
      expect(chanceOfLuck(hits, games.length)).toBeGreaterThanOrEqual(CLEARLY);
    });

  it("tells luck from a wrong goal", () => {
    expect(chanceOfLuck(3, 6)).toBe(1);
    expect(chanceOfLuck(1, 6)).toBeCloseTo(0.351, 3); // (2/3)^6 + 6 * 1/3 * (2/3)^5
    expect(chanceOfLuck(5, 6)).toBeCloseTo(0.351, 3);
    expect(chanceOfLuck(0, 6)).toBeLessThan(CLEARLY);
    expect(chanceOfLuck(12, 12)).toBeLessThan(CLEARLY);
  });
});

describe("a random map's gold goal", () => {
  it("is the measured one", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const state = createGameState({
        seed,
        size: "small",
        waterLevel: "normal",
        roughness: "normal",
        difficulty: "normal",
      });
      const def = state.goals.find((g) => g.tier === "gold")!.def;
      if (def.type !== "annualProfit" && def.type !== "annualRevenue") continue;
      expect(def.byYear - state.startYear).toBe(RANDOM_GOAL_YEARS - 1);
      expect(def.amount).toBe(
        randomGoldAmount(def.type === "annualProfit" ? "profit" : "revenue", state.startYear),
      );
    }
  });

  it("asks the same on every difficulty", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const [easy, normal, hard] = (["easy", "normal", "hard"] as const).map((difficulty) =>
        createGameState({
          seed,
          size: "small",
          waterLevel: "normal",
          roughness: "normal",
          difficulty,
        }).goals.find((g) => g.tier === "gold"),
      );
      expect(easy).toEqual(normal);
      expect(hard).toEqual(normal);
    }
  });
});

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
