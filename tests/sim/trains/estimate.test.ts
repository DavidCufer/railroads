/** Phase 93: the wizard's "About $X a year" against what the same train earns in the simulation. */
import { describe, expect, it } from "vitest";
import type { CargoType } from "../../../src/data/cargo";
import { buyTrain, setOrders } from "../../../src/sim/commands";
import { estimateNewTrain } from "../../../src/sim/trains/estimate";
import { missingInputs } from "../../../src/sim/trains/loading";
import { booksProfit } from "../../../src/sim/trains/profit";
import { buildRoute, tickDays, type RouteSpec } from "../balanceRoutes";

// a sawmill lives on wood alone; a steel mill would need ore as well (tested below)
const freight = { producer: "loggingCamp", acceptor: "sawmill" } as const;
const LINES: Array<RouteSpec & { cars: number }> = [
  {
    cargo: "passengers",
    km: 60,
    loco: "grasshopper-0-4-0",
    year: 1832,
    population: 20_000,
    cars: 3,
  },
  { cargo: "passengers", km: 200, loco: "norris-4-2-0", year: 1840, population: 30_000, cars: 4 },
  {
    cargo: "passengers",
    km: 400,
    loco: "american-4-4-0",
    year: 1870,
    population: 100_000,
    cars: 8,
  },
  { cargo: "wood", km: 50, loco: "grasshopper-0-4-0", year: 1832, cars: 3, ...freight },
  { cargo: "wood", km: 200, loco: "american-4-4-0", year: 1870, cars: 6, ...freight },
];

describe("estimateNewTrain", () => {
  for (const spec of LINES)
    it(`${spec.cargo}, ${spec.km} km, ${spec.year}: within 0.6-1.6x of the second year's books`, () => {
      const { state } = buildRoute(spec);
      const train = state.trains[0]!;
      const cars = train.cars.map((c) => c.cargoType);
      const e = estimateNewTrain({ ...state, trains: [] }, spec.loco, cars, train.orders)!;
      tickDays(state, 720);
      const ratio = e.profit / booksProfit(train.profit.lastYear);
      expect(ratio).toBeGreaterThan(0.6);
      expect(ratio).toBeLessThan(1.6);
    });

  const small = (): ReturnType<typeof buildRoute>["state"] => buildRoute(LINES[1]!).state;

  it("says nothing without cars or a second stop, and changes nothing", () => {
    const state = small();
    const orders = state.trains[0]!.orders;
    const economy = state.stationEconomy;
    expect(estimateNewTrain(state, "norris-4-2-0", [], orders)).toBeUndefined();
    expect(estimateNewTrain(state, "norris-4-2-0", ["passengers"], [orders[0]!])).toBeUndefined();
    estimateNewTrain(state, "norris-4-2-0", ["passengers"], orders);
    expect(state.trains).toHaveLength(1);
    expect(state.stationEconomy).toBe(economy);
  });

  it("a line with trains to spare gains little from one more, whatever that train itself would earn (Phase 94)", () => {
    const state = small();
    const orders = state.trains[0]!.orders;
    const four: CargoType[] = ["passengers", "passengers", "passengers", "passengers"];
    const empty = estimateNewTrain({ ...state, trains: [] }, "norris-4-2-0", four, orders)!;
    expect(empty.gain).toBeGreaterThan(empty.profit * 0.8); // a new line: all of it is new, less the head office
    for (let i = 0; i < 9; i++) {
      expect(buyTrain(state, orders[0]!.stationId, "norris-4-2-0", four).ok).toBe(true);
      expect(setOrders(state, state.trains[state.trains.length - 1]!.id, orders).ok).toBe(true);
      tickDays(state, 5);
    }
    tickDays(state, 360);
    const tenth = estimateNewTrain(state, "norris-4-2-0", four, orders)!;
    expect(tenth.gain).toBeLessThan(tenth.profit);
    expect(tenth.gain).toBeLessThan(empty.gain * 0.15);
  });

  it("a second train on the same route earns less than the first, and useless cars lose money", () => {
    const state = small();
    const orders = state.trains[0]!.orders;
    const four: CargoType[] = ["passengers", "passengers", "passengers", "passengers"];
    const first = estimateNewTrain({ ...state, trains: [] }, "norris-4-2-0", four, orders)!;
    const second = estimateNewTrain(state, "norris-4-2-0", four, orders)!;
    expect(second.revenue).toBeLessThan(first.revenue * 0.8);
    const coal = estimateNewTrain(state, "norris-4-2-0", ["coal"], orders)!;
    expect(coal.revenue).toBe(0);
    expect(coal.profit).toBeLessThan(0);
  });

  it("coal to a steel mill nobody brings ore to earns nothing in the long run, and says why (Phase 95)", () => {
    const { state } = buildRoute({
      cargo: "coal",
      km: 100,
      loco: "norris-4-2-0",
      year: 1840,
      cars: 4,
      producer: "coalMine",
      acceptor: "steelMill",
    });
    const train = state.trains[0]!;
    const coal: CargoType[] = ["coal", "coal"];
    const alone = estimateNewTrain(state, train.locoModelId, coal, train.orders)!;
    expect(alone.revenue).toBe(0);
    expect(alone.gain).toBeLessThan(0);
    expect(alone.needs).toEqual({ industryId: 1, cargo: "ironOre" });
    expect(missingInputs(state, 1)).toEqual(["ironOre"]); // the coal train already runs
    expect(missingInputs(state, 0)).toEqual([]); // a mine needs nothing
    train.cars.push({ cargoType: "ironOre", loadedUnits: 0 }); // a train that brings the ore
    expect(missingInputs(state, 1)).toEqual([]);
    train.laidUp = true;
    expect(missingInputs(state, 1)).toEqual(["coal", "ironOre"]);
    train.laidUp = false;
    const paired = estimateNewTrain(state, train.locoModelId, coal, train.orders)!;
    expect(paired.revenue).toBeGreaterThan(0);
    expect(paired.needs).toBeUndefined();
  });
});
