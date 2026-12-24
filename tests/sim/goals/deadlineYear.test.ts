/** Phase 99: "yearly profit $X by 1875" counts the profit of 1875 itself, which the game books on 1 January 1876. */
import { describe, expect, it } from "vitest";
import { dailyGoalsStep } from "../../../src/sim/economy/goalTracking";
import { createGameState } from "../../../src/sim/state";
import { calendarFromTicks, DAYS_PER_YEAR, HOURS_PER_DAY } from "../../../src/sim/time";

describe("a yearly profit goal", () => {
  it("counts the deadline year's own profit", () => {
    const state = createGameState({ seed: 1, region: "gb" });
    const gold = state.goals.find((g) => g.tier === "gold")!;
    if (gold.def.type !== "annualProfit") throw new Error("gb gold is a profit goal");
    state.ticks = (gold.def.byYear + 1 - state.startYear) * DAYS_PER_YEAR * HOURS_PER_DAY;
    expect(calendarFromTicks(state.startYear, state.ticks).year).toBe(gold.def.byYear + 1);
    state.finance.lastYear.freight = gold.def.amount - 1;
    dailyGoalsStep(state);
    expect(state.goalsCompleted.has(gold.id)).toBe(false);
    state.finance.lastYear.freight = gold.def.amount;
    dailyGoalsStep(state);
    expect(state.goalsCompleted.has(gold.id)).toBe(true);
  });
});
