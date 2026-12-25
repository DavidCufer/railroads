import { describe, expect, it } from "vitest";
import { createGameState } from "../../src/sim/state";
import { revenueChange } from "../../src/ui/yearlyReport";

describe("yearly report: revenue against the year before (Phase 110)", () => {
  it("compares the finished year with the one before it", () => {
    const state = createGameState({ seed: 1, region: "gb" });
    const snapshot = (year: number, revenue: number) => ({
      year,
      revenue,
      netWorth: 0,
      trackKm: 0,
      cash: 0,
      loans: 0,
    });
    // on 1 Jan 1832 the snapshot holds 1831's revenue, on 1 Jan 1833 that of 1832
    state.history.snapshots = [snapshot(1830, 0), snapshot(1832, 100_000), snapshot(1833, 112_000)];
    expect(revenueChange(state, 1832, 112_000)).toBe(" +12\u00a0%");
    expect(revenueChange(state, 1832, 80_000)).toBe(" \u221220\u00a0%");
    expect(revenueChange(state, 1830, 50_000)).toBe(""); // nothing before it
    expect(revenueChange(state, 1832, 5_000_000)).toBe("");
  });
});
