import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/sim/state";
import { DAYS_PER_YEAR, HOURS_PER_DAY } from "../../src/sim/time";
import { isHeadline } from "../../src/ui/rivalHeadline";
import type { RivalNews } from "../../src/ui/rivalStrings";

const YEAR = DAYS_PER_YEAR * HOURS_PER_DAY;
const game = (years: number): GameState =>
  ({ ticks: years * YEAR + 100, rival: { foundedTick: 100 } }) as unknown as GameState;
const news = (event: string): RivalNews => ({ kind: "rival", event }) as unknown as RivalNews;

describe("which rival news is a headline (Phase 114)", () => {
  it("everything in its first two years, then only what asks for an answer", () => {
    for (const event of ["arrived", "youFirst", "peace", "retreat", "survey"])
      expect(isHeadline(game(1), news(event))).toBe(true);
    for (const event of ["arrived", "youFirst", "peace", "retreat"])
      expect(isHeadline(game(2), news(event))).toBe(false);
    for (const event of ["survey", "second", "fareWar", "bid", "quarter"])
      expect(isHeadline(game(9), news(event))).toBe(true);
  });
});
