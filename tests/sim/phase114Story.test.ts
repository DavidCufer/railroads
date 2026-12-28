/** Phase 114: named trains and the record book, front-page moments, the Charter. */
import { describe, expect, it } from "vitest";
import { CHARTER_MONEY, CHARTER_RANDOM_MONEY, CHARTER_TOWNS } from "../../src/data/charter";
import { TRAIN_NAMES } from "../../src/data/trainNames";
import { buyableLocomotivesIn } from "../../src/data/trains";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import {
  charterStanding,
  charterTargets,
  charterYearsLeft,
  closeCharter,
  createCharter,
} from "../../src/sim/charter";
import { buildStation, buildTrack, buyTrain, sellTrain, setOrders } from "../../src/sim/commands";
import type { City } from "../../src/sim/economy/types";
import type { GameMap } from "../../src/sim/map/types";
import { dailyMomentsStep } from "../../src/sim/moments";
import { renameTrain, TRAIN_NAME_MAX, yearlyRecords } from "../../src/sim/records";
import { createGameState, type GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { makeTestMap, makeTestState, tileAt } from "./track/helpers";

const DAY = 24;
const YEAR = 360 * DAY;

/** A city of eight tiles beside the line, so its station has people to send. */
function city(id: number, x0: number, map: GameMap, tier: City["tier"]): City {
  const tiles = [0, 2].flatMap((y) => [0, 1, 2, 3].map((x) => tileAt(map, x0 + x, y)));
  for (const t of tiles) map.cityId[t] = id;
  return {
    id,
    name: `Town ${id}`,
    tier,
    population: 60_000,
    anchorX: x0,
    anchorY: 0,
    tiles,
    coastal: false,
  };
}

/** A 60-tile line between two cities with one passenger train. */
function lineState(): GameState {
  const row = "p".repeat(60);
  const map = makeTestMap([row, row, row]);
  const state = makeTestState(map, { startYear: 1900, cash: 5_000_000 });
  state.cities.push(city(0, 0, map, "city"), city(1, 56, map, "city"));
  const path = Array.from({ length: 60 }, (_, x) => tileAt(map, x, 1));
  expect(buildTrack(state, path).ok).toBe(true);
  expect(buildStation(state, path[0] as number, "station").ok).toBe(true);
  expect(buildStation(state, path[59] as number, "station").ok).toBe(true);
  const [a, b] = state.stations as [GameState["stations"][number], GameState["stations"][number]];
  const loco = buyableLocomotivesIn(1900)[0]!.id;
  expect(buyTrain(state, a.id, loco, ["passengers", "passengers"]).ok).toBe(true);
  setOrders(state, state.trains[0]!.id, [
    { stationId: a.id, rule: "auto" },
    { stationId: b.id, rule: "auto" },
  ]);
  return state;
}

const run = (state: GameState, ticks: number): void => {
  for (let i = 0; i < ticks; i++) advanceOneHour(state);
};

describe("named trains", () => {
  it("renames within 1 to 24 letters", () => {
    const state = lineState();
    const id = state.trains[0]!.id;
    expect(renameTrain(state, id, "   ")).toEqual({ ok: false, reason: "empty" });
    expect(renameTrain(state, id, "x".repeat(TRAIN_NAME_MAX + 1))).toEqual({
      ok: false,
      reason: "too-long",
    });
    expect(renameTrain(state, 99, "A")).toEqual({ ok: false, reason: "no-train" });
    expect(renameTrain(state, id, "  Golden   Gate ")).toEqual({ ok: true });
    expect(state.trains[0]!.name).toBe("Golden Gate");
  });

  it("has 30 names a map, all short enough", () => {
    for (const names of Object.values(TRAIN_NAMES)) {
      expect(new Set(names).size).toBe(30);
      for (const n of names) expect(n.length).toBeLessThanOrEqual(TRAIN_NAME_MAX);
    }
  });
});

describe("record book", () => {
  it("counts arrivals and keeps records, also after the holder is sold", () => {
    const state = lineState();
    const train = state.trains[0]!;
    run(state, YEAR + DAY);
    expect(train.career!.arrivals).toBeGreaterThan(1);
    expect(train.career!.bestRunKmh).toBeGreaterThan(0);
    expect(state.records!.fastestRun!.trainId).toBe(train.id);
    expect(state.records!.bestEarner!.value).toBe(train.profit.lastYear.revenue);
    expect(state.records!.bestEarner!.year).toBe(1900);
    expect(state.records!.biggestLoad!.value).toBeGreaterThan(0);
    expect(state.records!.longest!.value).toBeCloseTo(1, 1);
    renameTrain(state, train.id, "Old Faithful");
    expect(state.records!.fastestRun!.trainName).toBe("Old Faithful");
    expect(sellTrain(state, train.id).ok).toBe(true);
    yearlyRecords(state);
    expect(state.records!.fastestRun!.trainName).toBe("Old Faithful");
  });

  it("announces a record only when clearly beaten, twice a year at most", () => {
    const state = lineState();
    const train = state.trains[0]!;
    state.ticks = 2 * YEAR;
    const earn = (n: number): void => {
      train.profit.lastYear.revenue = n;
      yearlyRecords(state);
    };
    const news = (): number => state.news.filter((n) => n.kind === "record").length;
    earn(1000); // the first is no record broken
    earn(1020);
    expect(news()).toBe(0);
    earn(1100);
    earn(1200);
    earn(1300);
    expect(news()).toBe(2);
  });
});

describe("front-page moments", () => {
  it("fires the first arrival once, with the town, and no second page that year", () => {
    const state = lineState();
    run(state, 120 * DAY);
    const pages = state.pendingMoments!;
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ kind: "firstArrival", cityId: 1, year: 1900 });
    expect(state.moments).toEqual(expect.arrayContaining(["first-arrival", "city:0", "city:1"]));
  });

  it("keeps the million for a later year when the year has had its page", () => {
    const state = lineState();
    state.moments = [];
    state.finance.lastYear.passengers = 2_000_000;
    state.frontPageYear = 1900;
    dailyMomentsStep(state);
    expect(state.pendingMoments).toBeUndefined();
    state.ticks = YEAR;
    dailyMomentsStep(state);
    dailyMomentsStep(state);
    expect(state.pendingMoments).toHaveLength(1);
  });

  it("shows the rival's end even in a year with a page", () => {
    const state = lineState();
    state.moments = [];
    state.frontPageYear = 1900;
    state.rival = { status: "bought" } as GameState["rival"] & object;
    dailyMomentsStep(state);
    expect(state.pendingMoments!.map((m) => m.kind)).toEqual(["rivalBought"]);
  });

  it("does not replay the past of an old save", () => {
    const state = lineState();
    run(state, 2 * YEAR);
    state.finance.lastYear.passengers = 3_000_000;
    delete state.moments;
    delete state.pendingMoments;
    delete state.frontPageYear;
    run(state, YEAR);
    expect(state.pendingMoments ?? []).toEqual([]);
  });

  it("changes no money and draws no random number", () => {
    const a = lineState();
    const b = lineState();
    b.moments = ["first-arrival", "city:0", "city:1", "million"];
    run(a, YEAR);
    run(b, YEAR);
    expect(a.cash).toBe(b.cash);
    expect(a.rng).toEqual(b.rng);
  });
});

describe("the Charter", () => {
  const start = { seed: 1, region: "us-west" as const };

  it("is only there when asked for, and a scenario never has one", () => {
    expect(createGameState(start).charter).toBeUndefined();
    const state = createGameState({ ...start, charter: true });
    expect(state.charter!.endYear).toBe(state.startYear + 15);
    expect(state.charter!.clauses.map((c) => c.type)).toEqual(["towns", "earned", "profit"]);
    expect(
      createGameState({ ...start, charter: true, rival: true }).charter!.clauses[2]!.type,
    ).toBe("beatRival");
  });

  it("takes its targets from the table, by map and difficulty", () => {
    const normal = createGameState(start);
    expect(charterTargets(normal)).toEqual({
      towns: CHARTER_TOWNS["us-west"],
      ...CHARTER_MONEY["us-west"],
    });
    const hard = createGameState({ ...start, difficulty: "hard" });
    expect(charterTargets(hard).earned).toBeLessThan(CHARTER_MONEY["us-west"].earned);
    const random = createGameState({
      seed: 5,
      startYear: 1870,
      size: "medium",
      waterLevel: "normal",
      roughness: "normal",
      charter: true,
    });
    expect(charterTargets(random).earned).toBe(CHARTER_RANDOM_MONEY[1870]!.earned);
    expect(charterTargets(random).towns).toBeGreaterThanOrEqual(3);
  });

  it("judges once, on the last day, and reads only", () => {
    const state = lineState();
    state.charter = createCharter(state);
    state.charter.clauses = [
      { type: "towns", target: 2 },
      { type: "earned", target: -1e12 },
      { type: "profit", target: 1e12 },
    ];
    run(state, 15 * YEAR - 1);
    expect(state.charter.result).toBeUndefined();
    expect(charterYearsLeft(state)).toBe(1);
    expect(closeCharter(state).ok).toBe(false);
    run(state, 1);
    const result = state.charter.result!;
    expect(result).toMatchObject({ stars: 2, year: 1914, met: [true, true, false] });
    expect(charterYearsLeft(state)).toBeNull();
    run(state, YEAR);
    expect(state.charter.result).toEqual(result);
    expect(closeCharter(state).ok).toBe(true);
    expect(state.charter.result!.seen).toBe(true);
  });

  it("is beaten when the rival is gone", () => {
    const state = createGameState({ ...start, charter: true, rival: true });
    expect(charterStanding(state)[2]!.type).toBe("beatRival");
    state.rival!.status = "bought";
    expect(charterStanding(state)[2]!.met).toBe(true);
  });

  it("survives a save, as do names, careers and pages had", () => {
    const state = createGameState({ ...start, charter: true });
    state.moments = ["million"];
    state.records = { longest: { value: 2, trainId: 1, trainName: "A", year: 1862 } };
    state.frontPageYear = 1861;
    const loaded = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(state))));
    expect(loaded.charter).toEqual(state.charter);
    expect(loaded.records).toEqual(state.records);
    expect(loaded.moments).toEqual(state.moments);
    expect(loaded.frontPageYear).toBe(1861);
  });
});
