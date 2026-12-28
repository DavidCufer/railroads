import { describe, expect, it } from "vitest";
import {
  buildStation,
  buildTrack,
  bulldoze,
  electrifyTrack,
  removeStation,
  upgradeTrack,
} from "../../src/sim/commands";
import type { GameState } from "../../src/sim/state";
import { recordBuild, undoable, undoLast, UNDO_DAYS } from "../../src/undo/undo";
import { makeTestMap, makeTestState, tileAt } from "../sim/track/helpers";

const map = makeTestMap(["ppppppppp", "ppppppppp", "ppppppppp", "ppppppppp"]);
const row = (y: number, x0: number, x1: number): number[] =>
  Array.from({ length: x1 - x0 + 1 }, (_, i) => tileAt(map, x0 + i, y));

/** Everything a build may touch, without the ever-growing `trackVersion` and `nextStationId`. */
function look(s: GameState): unknown {
  return structuredClone({
    cash: Math.round(s.cash * 100),
    capital: Math.round(s.finance.capitalInvested * 100),
    land: Math.round((s.finance.landSpent ?? 0) * 100),
    credit: Math.round((s.finance.landCredit ?? 0) * 100),
    month: Math.round(s.finance.thisMonth.construction * 100),
    year: Math.round(s.finance.thisYear.construction * 100),
    edges: s.trackGraph.allEdges().sort((x, y) => x.a - y.a || x.b - y.b),
    stations: s.stations,
    cargo: [...s.stationCargo],
  });
}

describe("undo (Phase 104)", () => {
  it("takes back track, second track, wires, a station and bulldozing, one after the other", () => {
    const s = makeTestState(map, { startYear: 1930, cash: 5_000_000 });
    const looks = [look(s)];
    const line = row(1, 0, 8);
    const steps = [
      () => buildTrack(s, line),
      () => buildStation(s, line[2] as number, "station"),
      () => upgradeTrack(s, line),
      () => electrifyTrack(s, line),
      () => bulldoze(s, row(1, 5, 8)),
    ];
    for (const step of steps) {
      expect(recordBuild(s, step).ok).toBe(true);
      looks.push(look(s));
    }
    for (let i = steps.length - 1; i >= 0; i--) {
      expect(look(s)).toEqual(looks[i + 1]);
      expect(undoLast(s).ok).toBe(true);
      expect(look(s)).toEqual(looks[i]);
    }
    expect(undoable(s)).toBeNull();
  });

  it("gives back the full price, where bulldozing gives a quarter", () => {
    const s = makeTestState(map);
    const before = s.cash;
    recordBuild(s, () => buildTrack(s, row(1, 0, 4)));
    expect(undoable(s)?.refund).toBeCloseTo(before - s.cash, 6);
    undoLast(s);
    expect(s.cash).toBeCloseTo(before, 6);
  });

  it("puts a removed station back with its cargo", () => {
    const s = makeTestState(map, { cash: 5_000_000 });
    buildTrack(s, row(1, 0, 8));
    buildStation(s, tileAt(map, 0, 1), "depot"); // holds the only Engine Shed
    buildStation(s, tileAt(map, 6, 1), "depot");
    const id = s.stations[1]!.id;
    const before = look(s);
    expect(recordBuild(s, () => removeStation(s, id)).ok).toBe(true);
    expect(undoable(s)!.refund).toBeLessThan(0);
    undoLast(s);
    expect(look(s)).toEqual(before);
  });

  it("lapses with time, a new year, other track work, or an improvement", () => {
    const fresh = (): GameState => {
      const s = makeTestState(map, { cash: 5_000_000 });
      recordBuild(s, () => buildTrack(s, row(1, 0, 8)));
      recordBuild(s, () => buildStation(s, tileAt(map, 0, 1), "depot"));
      return s;
    };
    const late = fresh();
    late.ticks += UNDO_DAYS * 24;
    expect(undoable(late)).not.toBeNull();
    late.ticks += 1;
    expect(undoable(late)).toBeNull();

    const year = fresh();
    year.startYear = 1830;
    year.ticks = 360 * 24;
    expect(undoable(year)).toBeNull();

    const other = fresh();
    buildTrack(other, row(3, 0, 4)); // not recorded
    expect(undoable(other)).toBeNull();

    const improved = fresh();
    improved.stations[0]!.hasWaterTower = true;
    expect(undoable(improved)).toBeNull();

    const goal = fresh();
    goal.goalsCompleted.add("connect");
    expect(undoable(goal)).toBeNull();
  });

  it("refuses while a train needs the track or stops at the station", () => {
    const s = makeTestState(map, { cash: 5_000_000 });
    recordBuild(s, () => buildTrack(s, row(1, 0, 8)));
    const train = (over: object): void => {
      s.trains = [
        { orders: [], cars: [], route: [], routeIndex: 0, locoModelId: "", ...over },
      ] as unknown as GameState["trains"];
    };
    train({ route: row(1, 0, 8), routeIndex: 7 });
    expect(undoable(s)).toBeNull(); // Phase 114: not offered when it could only be refused
    expect(undoLast(s)).toEqual({ ok: false, reason: "train-on-track" });
    train({});
    recordBuild(s, () => buildStation(s, tileAt(map, 0, 1), "depot"));
    train({ orders: [{ stationId: s.stations[0]!.id }] });
    expect(undoable(s)).toBeNull();
    expect(undoLast(s)).toEqual({ ok: false, reason: "station-in-use" });
    s.trains = [];
    expect(undoLast(s).ok).toBe(true);
  });

  it("keeps the books right when the month has turned since", () => {
    const s = makeTestState(map);
    recordBuild(s, () => buildTrack(s, row(1, 0, 4)));
    s.finance.monthHistory.push(s.finance.thisMonth);
    s.finance.thisMonth = { ...s.finance.thisMonth, construction: 0 };
    s.ticks = 20 * 24 + 12 * 24;
    expect(undoable(s)).toBeNull(); // 32 days
    const t = makeTestState(map);
    t.ticks = 25 * 24;
    recordBuild(t, () => buildTrack(t, row(1, 0, 4)));
    t.finance.monthHistory.push(t.finance.thisMonth);
    t.finance.thisMonth = { ...t.finance.thisMonth, construction: 0 };
    t.ticks = 35 * 24;
    expect(undoLast(t).ok).toBe(true);
    expect(t.finance.thisMonth.construction).toBe(0);
    expect(t.finance.monthHistory[0]!.construction).toBeCloseTo(0, 6);
    expect(t.finance.thisYear.construction).toBeCloseTo(0, 6);
  });

  it("remembers nothing for a refused build or a drag over old track", () => {
    const s = makeTestState(map);
    buildTrack(s, row(1, 0, 4));
    recordBuild(s, () => buildTrack(s, row(1, 0, 4)));
    expect(undoable(s)).toBeNull();
    s.cash = 0;
    expect(recordBuild(s, () => buildTrack(s, row(3, 0, 4))).ok).toBe(false);
    expect(undoable(s)).toBeNull();
  });
});
