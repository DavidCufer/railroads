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
import { TARGETS, reachedInTime, type Row as BalanceRow } from "../../tools/bench/balance/targets";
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

describe("a random map's gold goal", () => {
  it("is reached in time in a third to two thirds of the report's games, and is the one a new game gets", () => {
    const played = GAMES.filter((r) => r.map === "random").flatMap((r) => {
      const g = r.goals.find((x) => x.tier === "gold")!;
      if (g.type !== "annualProfit" && g.type !== "annualRevenue") return [];
      expect(g.amount, "the goal changed after the report: run `npm run balance`").toBe(
        randomGoldAmount(g.type === "annualProfit" ? "profit" : "revenue", r.start),
      );
      return [reachedInTime(r, g) !== null];
    });
    expect(played.length).toBeGreaterThanOrEqual(15);
    const share = played.filter(Boolean).length / played.length;
    expect(share, "in reach").toBeGreaterThanOrEqual(TARGETS.goldShare[0]);
    expect(share, "not trivial").toBeLessThanOrEqual(TARGETS.goldShare[1]);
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
