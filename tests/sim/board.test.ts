import { landPrices } from "../../src/sim/economy/land";
import { describe, expect, it } from "vitest";
import { COURSES, COURSE_IDS, HIGHER_IS_BETTER, MEETING_YEARS } from "../../src/data/board";
import { SCENARIOS, scenarioNewGameOptions } from "../../src/data/scenarios";
import { TOWN_EVENTS } from "../../src/data/townEvents";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import { courseMult, createBoard, yearlyBoardStep } from "../../src/sim/board";
import { chooseCourse, costContext, refreshStationEconomy } from "../../src/sim/commands";
import { interestRate } from "../../src/sim/finance/credit";
import { createGameState, type GameState } from "../../src/sim/state";
import type { Station } from "../../src/sim/stations/types";
import { calendarFromTicks, DAYS_PER_YEAR, HOURS_PER_DAY } from "../../src/sim/time";
import {
  applyTownEvent,
  boomMult,
  createTownEvents,
  monthlyTownEventStep,
  runningEvent,
  type TownEvent,
} from "../../src/sim/townEvents";
import { computeRevenue } from "../../src/sim/trains/loading";
import { courseEffects } from "../../src/ui/boardPanel";
import { describeTownEvent } from "../../src/ui/townEventStrings";
import { buildRoute } from "./balanceRoutes";

const YEAR = DAYS_PER_YEAR * HOURS_PER_DAY;
const MONTH = YEAR / 12;

/** A railway with one passenger train running between two towns. */
function railway(): GameState {
  const { state } = buildRoute({
    cargo: "passengers",
    km: 100,
    loco: "american-4-4-0",
    year: 1880,
    population: 30_000,
  });
  state.board = createBoard(1880);
  state.townEvents = createTownEvents(1);
  return state;
}

function meeting(state: GameState): GameState {
  state.ticks = (state.board!.nextYear - state.startYear) * YEAR;
  yearlyBoardStep(state);
  return state;
}

describe("board meetings (Phase 111)", () => {
  it("gives every course something good and a price", () => {
    for (const id of COURSE_IDS) {
      const effects = courseEffects(id);
      expect(effects.some((e) => e.good)).toBe(true);
      expect(effects.some((e) => !e.good)).toBe(true);
      expect(effects[0]!.good).toBe(true); // what helps is read first
    }
    expect(HIGHER_IS_BETTER.has("interest")).toBe(false);
  });

  it("offers three courses every five years; the choice holds until the next meeting", () => {
    const state = railway();
    expect(state.board!.offer).toEqual([]);
    meeting(state);
    const { offer } = state.board!;
    expect(new Set(offer).size).toBe(3);
    expect(state.news.at(-1)!.kind).toBe("board");
    const other = COURSE_IDS.find((c) => !offer.includes(c))!;
    expect(chooseCourse(state, other).ok).toBe(false);
    const course = offer[0]!;
    expect(chooseCourse(state, course).ok).toBe(true);
    expect(chooseCourse(state, offer[1]!).ok).toBe(false); // one choice a meeting
    expect(state.board!.nextYear).toBe(state.startYear + 2 * MEETING_YEARS);

    state.ticks += YEAR;
    yearlyBoardStep(state);
    expect(state.board!.course).toBe(course);
    meeting(state);
    expect(state.board!.course).toBeUndefined();
    expect(state.board!.offer).not.toContain(course);
    expect(state.board!.chosen).toHaveLength(1);
  });

  it("changes exactly what it says, and nothing without a choice", () => {
    const state = railway();
    state.finance.loans = 100_000;
    const figures = (): number[] => [
      computeRevenue(state, "passengers", 40, 3),
      computeRevenue(state, "coal", 40, 3),
      costContext(state).buildCostMult,
      costContext(state).land!.priceAt(0),
    ];
    const plain = figures();
    const rate = interestRate(state, 1e9);
    state.board!.course = "freight";
    expect(figures()[0]! / plain[0]!).toBeCloseTo(COURSES.freight.passengerFares!);
    expect(figures()[1]! / plain[1]!).toBeCloseTo(COURSES.freight.freightRates!);
    expect(figures()[2]).toBe(plain[2]);
    state.board!.course = "expansion";
    expect(figures()[2]! / plain[2]!).toBeCloseTo(COURSES.expansion.building!);
    expect(courseMult(state, "running")).toBe(COURSES.expansion.running);
    state.board!.course = "neighbours";
    expect(figures()[3]! / plain[3]!).toBeCloseTo(COURSES.neighbours.land!);
    // contracts are worked out from the usual land prices: the reward grows by the course's share, not by less
    expect(landPrices(state, { discounted: false }).priceAt(0)).toBeCloseTo(plain[3]!);
    state.board!.course = "bankers";
    expect(interestRate(state, 1e9)).toBeLessThan(rate);
    delete state.board!.course;
    expect(figures()).toEqual(plain);
  });

  it("leaves a scenario alone until it is decided", () => {
    const state = railway();
    state.scenario = { ...createGameState({ ...scenarioNewGameOptions(SCENARIOS[0]!) }).scenario! };
    meeting(state);
    state.ticks = 60 * MONTH;
    monthlyTownEventStep(state);
    expect(state.board!.offer).toEqual([]);
    expect(state.townEvents!.current).toBeUndefined();
    state.scenario.status = "won";
    expect(meeting(state).board!.offer).toHaveLength(3);
  });

  it("does not meet over a railway without trains, and survives a save", () => {
    const empty = meeting(createGameState({ seed: 3, region: "gb" }));
    expect(empty.board!.offer).toEqual([]);
    const state = meeting(railway());
    chooseCourse(state, state.board!.offer[1]!);
    const back = deserializeGameState(serializeGameState(state));
    expect(back.board).toEqual(state.board);
    expect(back.townEvents).toEqual(state.townEvents);
    // a save from before: the first meeting is five years on
    const old = serializeGameState(state);
    delete old.board;
    delete old.townEvents;
    const loaded = deserializeGameState(old);
    yearlyBoardStep(loaded);
    expect(loaded.board!.offer).toEqual([]);
  });
});

/** Every month until one is announced. */
function untilAnnounced(state: GameState): TownEvent {
  for (let m = 1; m < 600; m++) {
    state.ticks = m * MONTH;
    monthlyTownEventStep(state);
    if (state.townEvents!.current) return state.townEvents!.current;
  }
  throw new Error("no event in 50 years");
}

function stop(state: GameState, tile: number, name: string): void {
  const s: Station = {
    id: state.nextStationId++,
    tile,
    type: "terminal",
    name,
    hasEngineShed: false,
    hasWaterTower: false,
    improvements: [],
  };
  state.stations.push(s);
}

/** Two stations in the two biggest towns, no trains. */
function twoTowns(seed: number): GameState {
  const state = createGameState({ seed, region: "central-eu", startYear: 1900 });
  const towns = [...state.cities]
    .filter((c) => c.tiles.length > 0)
    .sort((a, b) => b.population - a.population);
  for (const c of towns.slice(0, 2)) stop(state, c.anchorY * state.map.width + c.anchorX, c.name);
  refreshStationEconomy(state);
  return state;
}

describe("town events (Phase 111)", () => {
  it("are announced ahead, begin, end, and leave the game's own dice alone", () => {
    const kinds = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const state = twoTowns(seed);
      // a stop at a farm as well, so that a harvest has something to offer
      state.townEvents!.nextMonth = 18 + seed;
      const farm = state.industries.find((i) => i.type === "farm")!;
      stop(state, farm.y * state.map.width + farm.x, "Farm");
      refreshStationEconomy(state);
      const dice = JSON.stringify(state.rng);
      const event = untilAnnounced(state);
      kinds.add(event.kind);
      expect(state.ticks).toBeGreaterThanOrEqual(18 * MONTH);
      expect(event.startTick - state.ticks).toBeGreaterThanOrEqual(
        TOWN_EVENTS[event.kind].notice * MONTH,
      );
      expect(runningEvent(state)).toBeUndefined();
      expect(describeTownEvent(state, event, false)).toMatch(/ from [A-Z][a-z]{2} \d{4}/);
      if (event.kind === "harvest")
        expect(calendarFromTicks(state.startYear, event.startTick).month).toBe(8);
      while (state.ticks < event.startTick) {
        state.ticks += MONTH;
        monthlyTownEventStep(state);
      }
      expect(runningEvent(state)).toBe(event);
      expect(state.news.map((n) => n.kind)).toEqual(["townEvent", "townEvent"]);
      while (state.ticks < event.endTick) {
        state.ticks += MONTH;
        monthlyTownEventStep(state);
      }
      expect(state.townEvents!.current).toBeUndefined();
      expect(JSON.stringify(state.rng)).toBe(dice);
    }
    expect(kinds.size).toBeGreaterThan(1);
  });

  it("a fair brings more travellers to and from its town", () => {
    const state = railway();
    refreshStationEconomy(state);
    const [id, eco] = [...state.stationEconomy].find(([, e]) => e.passengerRoutes?.length)!;
    const before = eco.supply.passengers!;
    const route = eco.passengerRoutes![0]!;
    state.townEvents!.current = {
      kind: "fair",
      cityId: route.cityId,
      startTick: state.ticks,
      endTick: state.ticks + MONTH,
    };
    refreshStationEconomy(state);
    const after = state.stationEconomy.get(id)!;
    const same = after.passengerRoutes!.find((r) => r.destination === route.destination)!;
    expect(same.perMonth / route.perMonth).toBeCloseTo(TOWN_EVENTS.fair.mult);
    expect(after.supply.passengers).toBeGreaterThan(before);
    state.ticks += MONTH;
    refreshStationEconomy(state);
    expect(state.stationEconomy.get(id)!.supply.passengers).toBeCloseTo(before);
  });

  it("a boom pays more for its cargo in its town only; a harvest fills the farms' stations", () => {
    const state = twoTowns(1);
    const [a, b] = state.stations as [Station, Station];
    const town = state.map.cityId[a.tile] as number;
    const span = { startTick: 0, endTick: MONTH };
    state.townEvents!.current = { kind: "boom", cityId: town, cargo: "goods", ...span };
    expect(boomMult(state, a, "goods")).toBe(TOWN_EVENTS.boom.mult);
    expect(boomMult(state, a, "food")).toBe(1);
    expect(boomMult(state, b, "goods")).toBe(1);

    const farm = state.industries.find((i) => i.type === "farm")!;
    b.tile = farm.y * state.map.width + farm.x;
    delete state.townEvents!.current;
    refreshStationEconomy(state);
    const cargo = Object.keys(state.industryEconomy.get(farm.id)!.monthlyOutput)[0] as "grain";
    const plain = state.stationEconomy.get(b.id)!.supply[cargo]!;
    const farms = state.industries.filter((i) => i.type === "farm").map((i) => i.id);
    state.townEvents!.current = { kind: "harvest", cityId: town, industryIds: farms, ...span };
    applyTownEvent(state);
    expect(state.stationEconomy.get(b.id)!.supply[cargo]! / plain).toBeCloseTo(
      TOWN_EVENTS.harvest.mult,
    );
  });
});
