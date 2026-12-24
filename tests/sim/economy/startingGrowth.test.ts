/** Phase 100: a late start meets mines and farms that have already grown; every region map has a buyer for what it produces. */
import { describe, expect, it } from "vitest";
import {
  INDUSTRIES,
  INDUSTRY_GROWTH_MULT_MAX,
  startingGrowthMult,
} from "../../../src/data/industries";
import type { CargoType } from "../../../src/data/cargo";
import { REGION_IDS } from "../../../src/sim/regions/types";
import { monthlyIndustryStep } from "../../../src/sim/economy/processing";
import { createGameState } from "../../../src/sim/state";

const small = { seed: 3, size: "small", waterLevel: "normal", roughness: "normal" } as const;

describe("what raw producers make when a company starts", () => {
  it("is the base output up to 1900 and more after it, never over the growth limit", () => {
    for (const y of [1830, 1870, 1900]) expect(startingGrowthMult(y, "coalMine")).toBe(1);
    expect(startingGrowthMult(1915, "coalMine")).toBeGreaterThan(1);
    expect(startingGrowthMult(1930, "coalMine")).toBeCloseTo(2.3);
    expect(startingGrowthMult(1950, "coalMine")).toBeCloseTo(2.3);
    expect(startingGrowthMult(1950, "coalMine")).toBeLessThanOrEqual(INDUSTRY_GROWTH_MULT_MAX);
    expect(startingGrowthMult(1870, "ranch")).toBe(1);
    expect(startingGrowthMult(1940, "ranch")).toBeCloseTo(1.4);
    expect(startingGrowthMult(1950, "ranch")).toBeCloseTo(1.6);
  });

  it("applies to mines, farms, camps and wells from the first day and after a month", () => {
    const state = createGameState({ ...small, startYear: 1950 });
    const check = (): void => {
      for (const i of state.industries) {
        const def = INDUSTRIES[i.type];
        if (def.placement.kind !== "terrain") continue;
        for (const [c, n] of Object.entries(def.produces))
          expect(state.industryEconomy.get(i.id)!.monthlyOutput[c as CargoType]).toBeCloseTo(
            n * (i.type === "ranch" ? 1.6 : 2.3),
          );
      }
    };
    check();
    monthlyIndustryStep(state);
    check();
  });
});

describe("region maps", () => {
  for (const region of REGION_IDS)
    it(`${region}: some works take each raw cargo the map produces`, () => {
      const state = createGameState({ seed: 1, region });
      const types = new Set(state.industries.map((i) => i.type));
      const wanted = new Set([...types].flatMap((t) => Object.keys(INDUSTRIES[t].consumes)));
      for (const t of types) {
        const def = INDUSTRIES[t];
        if (def.placement.kind !== "terrain" || t === "oilWell") continue; // the refinery comes in 1900
        for (const c of Object.keys(def.produces)) expect(wanted.has(c), c).toBe(true);
      }
    });
});
