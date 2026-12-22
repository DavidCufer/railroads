/** Phase 93: the first steps in the Goals panel and the places a scenario marks on the map. */
import { describe, expect, it } from "vitest";
import { FIRST_STEPS } from "../../src/data/achievements";
import { SCENARIOS, scenarioNewGameOptions } from "../../src/data/scenarios";
import { firstStepProgress } from "../../src/sim/history/achievements";
import { scenarioTargets } from "../../src/sim/scenario";
import { createGameState } from "../../src/sim/state";
import { strings } from "../../src/ui/strings";
import { makeTestMap, makeTestState } from "./track/helpers";

describe("first steps", () => {
  it("start open, count this year's profit as it comes in, and stay done once unlocked", () => {
    const state = makeTestState(makeTestMap(["p"]));
    for (const id of FIRST_STEPS) {
      expect(firstStepProgress(state, id).done).toBe(false);
      expect(strings.goals.stepNames[id], id).toBeDefined();
    }
    state.finance.thisYear.passengers = 25_000;
    expect(firstStepProgress(state, "profit50k")).toEqual({ done: false, progress: 0.5 });
    state.finance.lastYear.passengers = 60_000;
    expect(firstStepProgress(state, "profit50k").done).toBe(true);
    state.finance.lastYear.passengers = 0;
    state.history.achievements["profit50k"] = 1;
    expect(firstStepProgress(state, "profit50k").done).toBe(true);
  });
});

describe("scenario targets", () => {
  it("every scenario but the survival one marks its places while it runs", () => {
    for (const def of SCENARIOS) {
      const state = createGameState(scenarioNewGameOptions(def));
      const targets = scenarioTargets(state);
      if (def.goal.type === "survive") expect(targets).toEqual([]);
      else if (def.goal.type === "connect") expect(targets).toHaveLength(def.goal.cities.length);
      else expect(targets.length, def.id).toBeGreaterThan(0);
      state.scenario!.status = "won";
      expect(scenarioTargets(state)).toEqual([]);
    }
  });
});
