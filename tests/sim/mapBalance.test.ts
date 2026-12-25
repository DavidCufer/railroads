/** Phase 109: every map has its own rate level, measured (real maps) or rated when it is made (random maps). docs/ADDING_A_MAP.md */
import { describe, expect, it } from "vitest";
import { RANDOM_START_YEAR_CHOICES } from "../../src/data/mapGen";
import {
  RATE_MAX,
  RATE_MIN,
  REGION_BALANCE,
  randomBalance,
  randomMapRate,
} from "../../src/data/mapRates";
import { SCENARIOS } from "../../src/data/scenarios";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import { travelValue } from "../../src/sim/economy/mapRating";
import { REGION_IDS } from "../../src/sim/regions";
import { scenarioNewGameOptions } from "../../src/data/scenarios";
import { createGameState } from "../../src/sim/state";
import { computeRevenue } from "../../src/sim/trains/loading";
import { mapFingerprint } from "../../tools/bench/balance/games";

const random = (seed: number, startYear: number) =>
  createGameState({
    seed,
    startYear,
    size: "medium",
    waterLevel: "normal",
    roughness: "normal",
  });

describe("a real map's rates", () => {
  for (const id of REGION_IDS)
    it(`${id}: measured on the map as it is now`, () => {
      const own = REGION_BALANCE[id];
      expect(own?.map, `run: npm run balance:map -- ${id}`).toBe(mapFingerprint(id));
      expect(own.rate).toBeGreaterThanOrEqual(RATE_MIN);
      expect(own.rate).toBeLessThanOrEqual(RATE_MAX);
      expect(createGameState({ seed: 1, region: id }).rateLevel).toBe(own.rate);
      const hard = createGameState({ seed: 1, region: id, difficulty: "hard" }).rateLevel!;
      expect(Math.abs(hard - own.rate * (own.hard ?? 1))).toBeLessThan(0.001); // three decimals
    });
});

describe("a random map's rates", () => {
  it("fall as the map gets richer, within the limits", () => {
    for (const year of RANDOM_START_YEAR_CHOICES) {
      const usual = randomBalance(year).row.travel;
      expect(randomMapRate(usual, year)).toBe(1);
      expect(randomMapRate(usual * 2, year)).toBeCloseTo(0.71, 2);
      expect(randomMapRate(usual / 2, year)).toBeCloseTo(1.41, 2);
      expect(randomMapRate(usual * 100, year)).toBe(RATE_MIN);
      expect(randomMapRate(0, year)).toBe(RATE_MAX);
    }
  });

  it("come from the map alone: the same map has the same rates", () => {
    const a = random(3, 1870);
    expect(a.rateLevel).toBe(randomMapRate(travelValue(a.cities, 1870), 1870));
    expect(random(3, 1870).rateLevel).toBe(a.rateLevel);
    const levels = new Set([1, 2, 3, 4, 5].map((s) => random(s, 1870).rateLevel));
    expect(levels.size).toBeGreaterThan(1);
  });
});

describe("the rate level", () => {
  it("scales what every cargo earns", () => {
    const s = random(1, 1870);
    for (const cargo of ["passengers", "mail", "coal"] as const) {
      s.rateLevel = 1;
      const usual = computeRevenue(s, cargo, 30, 5);
      s.rateLevel = 0.8;
      expect(computeRevenue(s, cargo, 30, 5)).toBeCloseTo(0.8 * usual, 6);
    }
  });

  it("is saved with the game; a game from before has the usual rates", () => {
    const s = random(1, 1870);
    s.rateLevel = 0.8;
    const data = serializeGameState(s);
    expect(deserializeGameState(data).rateLevel).toBe(0.8);
    delete data.rateLevel;
    const old = deserializeGameState(data);
    s.rateLevel = 1;
    expect(computeRevenue(old, "coal", 30, 5)).toBe(computeRevenue(s, "coal", 30, 5));
  });

  it("leaves the scenarios alone, whose stars were measured without it", () => {
    expect(createGameState(scenarioNewGameOptions(SCENARIOS[0]!)).rateLevel).toBeUndefined();
  });
});
