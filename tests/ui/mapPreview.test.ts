import { describe, expect, it } from "vitest";
import { createGameState } from "../../src/sim/state";
import { makeMapPreview } from "../../src/ui/mapPreview";

describe("the New Game screen's picture of a random map (Phase 110)", () => {
  it("is the map the game then starts on", () => {
    const options = {
      seed: 424242,
      size: "small",
      waterLevel: "high",
      roughness: "normal",
      cityCount: "many",
      resourceDensity: "normal",
      startYear: 1900,
    } as const;
    const preview = makeMapPreview(options);
    const game = createGameState(options);
    expect([preview.width, preview.height]).toEqual([game.map.width, game.map.height]);
    expect(preview.terrain).toEqual(game.map.terrain);
    expect(preview.towns.map((t) => t.name).sort()).toEqual(game.cities.map((c) => c.name).sort());
    expect(preview.rate).toBe(game.rateLevel);
    expect(preview.towns[0]!.population).toBe(Math.max(...game.cities.map((c) => c.population)));
  });
});
