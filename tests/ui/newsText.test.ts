/** PLAN Phase 27 D: news text never shows a bare "?" — a failed place/train/station lookup falls back to words. */
import { describe, expect, it } from "vitest";
import { foldNews, formatNewsItem } from "../../src/ui/newsPanel";
import { makeTestMap, makeTestState } from "../sim/track/helpers";
import type { NewsItem } from "../../src/sim/news";

describe("news text fallbacks", () => {
  it("never contains '?' when every lookup fails (empty map, sold train, bulldozed station)", () => {
    const state = makeTestState(makeTestMap(["ppp", "ppp", "ppp"]));
    const items: NewsItem[] = [
      { id: 1, tick: 0, kind: "newLocomotive", locoId: "no-such-loco" },
      { id: 2, tick: 0, kind: "breakdown", trainId: 99 },
      { id: 3, tick: 0, kind: "washout", tile: 4 },
      { id: 4, tick: 0, kind: "trafficJam", tile: 4 },
      { id: 5, tick: 0, kind: "noRoute", trainId: 99, stationId: 99 },
      { id: 6, tick: 0, kind: "undeliverable", trainId: 99, cars: 2, cargo: "coal" },
      { id: 7, tick: 0, kind: "cityGrowth", cityId: 42, tier: "town" },
      { id: 8, tick: 0, kind: "civicInvestment", cityId: 42 },
      { id: 9, tick: 0, kind: "cityFounded", cityId: 42 },
      { id: 10, tick: 0, kind: "discovery", industryId: 42 },
      { id: 11, tick: 0, kind: "goalCompleted", goalId: "missing", tier: "gold" },
      { id: 12, tick: 0, kind: "competition", mode: "road" },
      { id: 13, tick: 0, kind: "competition", mode: "truck" },
      { id: 14, tick: 0, kind: "competition", mode: "air" },
    ];
    for (const item of items) {
      const text = formatNewsItem(state, item);
      expect(text, JSON.stringify(item)).not.toContain("?");
      expect(text.length).toBeGreaterThan(5);
    }
  });
});

describe("the same news again is one line (Phase 110)", () => {
  it("keeps the latest date, adds the counts up, and never folds money or deals", () => {
    const state = makeTestState(makeTestMap(["ppp", "ppp", "ppp"]));
    const news: NewsItem[] = [
      { id: 1, tick: 10, kind: "trafficJam", tile: 4, count: 3 },
      { id: 2, tick: 20, kind: "forcedLoan", amount: 100 },
      { id: 3, tick: 30, kind: "trafficJam", tile: 4 },
      { id: 4, tick: 40, kind: "forcedLoan", amount: 100 },
      { id: 5, tick: 50, kind: "trafficJam", tile: 4, count: 2 },
    ];
    const list = foldNews(state, news);
    expect(list.map((n) => n.id)).toEqual([5, 4, 2]);
    expect(list[0]!.count).toBe(6);
    expect(news[4]!.count).toBe(2); // the saved news is not touched
  });
});
