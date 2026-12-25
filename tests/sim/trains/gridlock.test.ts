/**
 * Phase 109: a busy double main line that single branches join used to freeze for good (one in four such networks within a year and a half): trains
 * that let each other go first at the junctions stood in each other's queues, and the check for such rings overlooked trains that still crept
 * forward. The networks below all stood still before their 75th day.
 */
import { describe, expect, it } from "vitest";
import {
  buildStation,
  buildTrack,
  buyTrain,
  setOrders,
  upgradeTrack,
} from "../../../src/sim/commands";
import type { CargoType } from "../../../src/data/cargo";
import { createRng, nextInt } from "../../../src/sim/rng";
import type { GameState } from "../../../src/sim/state";
import { advanceOneHour } from "../../../src/sim/tick";
import { makeTestMap, makeTestState, tileAt } from "../track/helpers";
import { vehicleOverlapsNow } from "./geometryHelpers";

/** A west-east double line with a terminal at each end, branches alternating north and south, half the trains on the main line, half
 * between two branches. */
function network(seed: number, trunk: number, branches: number, trains: number): GameState {
  const map = makeTestMap(Array.from({ length: 41 }, () => "p".repeat(trunk + 12)));
  const s = makeTestState(map, { seed, startYear: 1900, cash: 1e12 });
  const rng = createRng(seed * 31 + 7);
  const line = Array.from({ length: trunk }, (_, x) => tileAt(map, x + 5, 20));
  buildTrack(s, line);
  upgradeTrack(s, line);
  buildStation(s, line[0]!, "terminal");
  buildStation(s, line[trunk - 1]!, "terminal");
  const ends: number[] = [];
  for (let b = 0; b < branches; b++) {
    const up = b % 2 ? 1 : -1;
    const dir = nextInt(rng, 0, 1) ? 1 : -1;
    const length = nextInt(rng, 8, 14);
    let x = 13 + Math.floor(((trunk - 16) * b) / (branches - 1));
    let y = 20;
    const path = [tileAt(map, x, y)];
    for (let i = 0; i < 3 + length; i++) {
      if (i < 3) x += dir;
      y += up;
      path.push(tileAt(map, x, y));
    }
    if (buildTrack(s, path).ok && buildStation(s, path[path.length - 1]!, "station").ok)
      ends.push(s.stations[s.stations.length - 1]!.id);
  }
  for (const st of s.stations) st.hasEngineShed = true;
  const west = s.stations[0]!.id;
  const east = s.stations[1]!.id;
  for (let i = 0; i < trains; i++) {
    const main = i % 2 === 0;
    let stops = i % 4 ? [west, east] : [east, west];
    if (!main) {
      const from = nextInt(rng, 0, ends.length - 1);
      const to = nextInt(rng, 0, ends.length - 1);
      stops = [ends[from]!, ends[to === from ? (to + 1) % ends.length : to]!];
    }
    const cars = Array<CargoType>(main ? 6 : 2).fill(main ? "mail" : "coal");
    const loco = main ? "atlantic-4-4-2" : "ten-wheeler-4-6-0";
    expect(buyTrain(s, stops[0]!, loco, cars).ok).toBe(true);
    const orders = stops.map((stationId) => ({ stationId, rule: "auto" as const }));
    setOrders(s, s.trains[s.trains.length - 1]!.id, orders);
  }
  return s;
}

describe("a double main line with many branches", () => {
  for (const [seed, trunk, branches, trains] of [
    [46, 46, 5, 10],
    [140, 60, 7, 17],
    [253, 46, 5, 15],
    [336, 62, 6, 17],
  ] as const)
    it(`network ${seed}: traffic never comes to a standstill`, () => {
      const s = network(seed, trunk, branches, trains);
      const run = (): number => s.trains.reduce((sum, t) => sum + t.distanceTraveled, 0);
      let before = run();
      let still = 0;
      for (let day = 1; day <= 200; day++) {
        for (let h = 0; h < 24; h++) advanceOneHour(s);
        expect(vehicleOverlapsNow(s)).toEqual([]);
        const now = run();
        still = now - before < 0.5 ? still + 1 : 0;
        before = now;
        expect(still, `day ${day}: days without any movement`).toBeLessThan(15);
      }
    }, 60_000);
});
