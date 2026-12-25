/** Phase 109: the trains of a passenger line keep an even gap on their own, and a train without orders is in nobody's way. */
import { describe, expect, it } from "vitest";
import { buyTrain, setOrderGap, setOrders } from "../../../src/sim/commands";
import type { CargoType } from "../../../src/data/cargo";
import { TIMETABLE_GAP_SHARE } from "../../../src/data/trains";
import type { GameState } from "../../../src/sim/state";
import { estimateRoundTripDays, timetableGapDays } from "../../../src/sim/trains/headway";
import { platformHolders } from "../../../src/sim/trains/movement";
import { buildRoute, tickDays } from "../balanceRoutes";

function line(trains: number): GameState {
  const { state } = buildRoute({
    cargo: "passengers",
    km: 160,
    year: 1900,
    loco: "atlantic-4-4-2",
    population: 60_000,
    cars: 4,
    stationType: "station",
  });
  const orders = state.trains[0]!.orders.map((o) => ({ ...o, rule: "auto" as const }));
  setOrders(state, state.trains[0]!.id, orders);
  while (state.trains.length < trains) {
    state.cash = 1e12;
    const cars = Array<CargoType>(4).fill("passengers");
    expect(buyTrain(state, state.stations[0]!.id, "atlantic-4-4-2", cars).ok).toBe(true);
    setOrders(state, state.trains[state.trains.length - 1]!.id, orders);
  }
  return state;
}

/** Days between the departures of a passenger line's trains from its first station, after the start has settled. */
function gaps(state: GameState): number[] {
  const at = state.stations[0]!;
  const leaves: number[] = [];
  let last = at.lastDepartureTick;
  for (let h = 0; h < 24 * 400; h++) {
    tickDays(state, 1 / 24);
    if (at.lastDepartureTick === last) continue;
    last = at.lastDepartureTick;
    if (last !== undefined) leaves.push(last / 24);
  }
  return leaves.slice(4).map((x, i) => x - leaves[i + 3]!);
}

describe("a passenger line's own timetable", () => {
  it("divides the round trip between the line's trains, where the train turns round", () => {
    const state = line(3);
    const t = state.trains[0]!;
    expect(timetableGapDays(state, t)).toBeCloseTo(
      (TIMETABLE_GAP_SHARE * estimateRoundTripDays(state, t)) / 3,
    );
    expect(timetableGapDays(line(1), t)).toBeUndefined(); // alone: nothing to wait for
  });

  it("leaves a gap set by the player, a full-load stop, freight and laid-up trains alone", () => {
    const state = line(2);
    const t = state.trains[0]!;
    setOrderGap(state, t.id, 0, 4);
    expect(timetableGapDays(state, t)).toBeUndefined();
    setOrderGap(state, t.id, 0, undefined);
    t.orders[0]!.rule = "fullLoad";
    expect(timetableGapDays(state, t)).toBeUndefined();
    t.orders[0]!.rule = "auto";
    expect(timetableGapDays(state, t)).toBeDefined();
    state.trains[1]!.laidUp = true;
    expect(timetableGapDays(state, t)).toBeUndefined();
    delete state.trains[1]!.laidUp;
    for (const c of t.cars) c.cargoType = "coal";
    expect(timetableGapDays(state, t)).toBeUndefined();
  });

  it("two trains bought together do not stay together", () => {
    const g = gaps(line(2));
    expect(g.length).toBeGreaterThan(6);
    const mean = g.reduce((a, b) => a + b, 0) / g.length;
    expect(Math.min(...g)).toBeGreaterThan(mean * 0.4);
  });
});

describe("a train without orders", () => {
  it("holds no platform", () => {
    const state = line(1);
    const st = state.stations[0]!;
    const before = platformHolders(state, st).length;
    for (let i = 0; i < 4; i++)
      expect(buyTrain(state, st.id, "atlantic-4-4-2", ["passengers"]).ok).toBe(true);
    expect(platformHolders(state, st).length).toBe(before);
    const t = state.trains[0]!;
    tickDays(state, 200);
    expect(t.status).not.toBe("waitingForStation");
    expect(t.profit.thisYear.revenue + t.profit.lastYear.revenue).toBeGreaterThan(0);
  });
});
