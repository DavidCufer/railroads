import { describe, expect, it } from "vitest";
import * as commands from "../../src/sim/commands";
import { trackEdgeMonthlyCost } from "../../src/sim/finance/costs";
import { canPlaceStationAt } from "../../src/sim/stations/placement";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import type { GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { findBuildPath } from "../../src/sim/track/pathfind";
import { tunnelOption } from "../../src/sim/track/tunnelPlan";
import { edgeClimb, insideTunnel, tunnelMaxTiles } from "../../src/sim/track/tunnels";
import { recordBuild, undoLast } from "../../src/undo/undo";
import { makeTestMap, makeTestState, tileAt } from "./track/helpers";

const ROW = 10;
/** A plain with a ridge across it: heights rise 1..6 to a crest and fall again between x = 15 and 24. */
const HEIGHT = (x: number): number => (x < 15 || x > 24 ? 1 : x <= 19 ? x - 13 : 26 - x);

function ridge(year = 1900): GameState {
  const rows = Array.from({ length: 21 }, () =>
    Array.from({ length: 40 }, (_, x) => (HEIGHT(x) >= 4 ? "m" : HEIGHT(x) >= 2 ? "h" : "p")).join(
      "",
    ),
  );
  const map = makeTestMap(rows);
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) map.elevation[tileAt(map, x, y)] = HEIGHT(x);
  return makeTestState(map, { startYear: year, cash: 1e8, seed: 3 });
}

const line = (s: GameState, from = 4, to = 35): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => tileAt(s.map, from + i, ROW));

function ok(r: commands.CommandResult): void {
  if (!r.ok) throw new Error(r.reason);
}

const bored = (s: GameState) => s.trackGraph.allEdges().filter((e) => e.tunnel);

/** Builds the line through the ridge, with a station at both ends and at the far side of each portal. */
function through(year = 1900, double = false): GameState {
  const s = ridge(year);
  ok(commands.buildTrack(s, line(s), undefined, true));
  if (double) ok(commands.upgradeTrack(s, line(s)));
  return s;
}

describe("tunnels", () => {
  it("are offered over a ridge, not on the flat, and longer in later years", () => {
    const s = ridge();
    const option = tunnelOption(s, line(s), 1900)!;
    expect(option.runs).toHaveLength(1);
    expect(option.tunnelCost).toBeGreaterThan(0);
    expect(option.quicker).toBeGreaterThan(0);
    const flat = makeTestState(makeTestMap(Array.from({ length: 21 }, () => "p".repeat(40))), {
      startYear: 1900,
    });
    expect(tunnelOption(flat, line(flat), 1900)).toBeNull();
    expect(tunnelMaxTiles(1830)).toBeLessThan(tunnelMaxTiles(1870));
  });

  it("leaves a build that did not ask for one as it was", () => {
    const s = ridge();
    ok(commands.buildTrack(s, line(s)));
    expect(bored(s)).toHaveLength(0);
  });

  it("run the grade evenly between the portals", () => {
    const s = through();
    for (const e of bored(s)) {
      const climb = edgeClimb(s.map, e, e.a, e.b) + edgeClimb(s.map, e, e.b, e.a);
      expect(climb).toBeLessThan(1);
    }
    expect(bored(s).length).toBeGreaterThan(2);
    // the open line keeps the hill's own steps
    const a = tileAt(s.map, 15, ROW);
    expect(edgeClimb(s.map, undefined, a - 1, a)).toBe(1);
  });

  it("take no station, loop, junction or crossing underground", () => {
    const s = through();
    const inner = line(s).filter((t) => insideTunnel(s.trackGraph, t));
    expect(inner.length).toBeGreaterThan(2);
    const mid = inner[Math.floor(inner.length / 2)]!;
    expect(canPlaceStationAt(s.map, s.trackGraph, mid)).toBe(false);
    expect(commands.buildStation(s, mid, "depot").ok).toBe(false);
    expect(commands.buildPassingLoop(s, mid).ok).toBe(false);
    const x = mid % s.map.width;
    const across = Array.from({ length: 9 }, (_, i) => tileAt(s.map, x, ROW - 4 + i));
    expect(commands.buildTrack(s, across)).toEqual({ ok: false, reason: "tunnel-here" });
    // the pathfinder goes another way, or finds none
    const found = findBuildPath(s.map, across[0]!, across[8]!, 1900, {
      respectTurns: { graph: s.trackGraph, stationTiles: new Set() },
    });
    expect(found?.includes(mid) ?? false).toBe(false);
  });

  it("are doubled, wired, kept up and bulldozed whole", () => {
    const s = through();
    const all = bored(s);
    const first = all[0]!;
    expect(trackEdgeMonthlyCost(first, 1900)).toBeGreaterThan(
      trackEdgeMonthlyCost({ ...first, double: false, tunnel: undefined } as never, 1900),
    );
    ok(commands.upgradeTrack(s, [first.a, first.b]));
    expect(bored(s).every((e) => e.double)).toBe(true);
    s.startYear = 1910;
    ok(commands.electrifyTrack(s, [first.a, first.b]));
    expect(bored(s).every((e) => e.electrified)).toBe(true);
    const cost = bored(s).reduce((n, e) => n + e.cost, 0);
    const cash = s.cash;
    ok(commands.bulldoze(s, [first.a, first.b]));
    expect(bored(s)).toHaveLength(0);
    expect(s.cash - cash).toBeCloseTo(cost * 0.25, 3);
  });

  it("survive a save and can be undone", () => {
    const s = ridge();
    const cash = s.cash;
    ok(recordBuild(s, () => commands.buildTrack(s, line(s), undefined, true)));
    const loaded = deserializeGameState(serializeGameState(s));
    expect(loaded.trackGraph.allEdges()).toEqual(s.trackGraph.allEdges());
    expect(undoLast(s).ok).toBe(true);
    expect(s.trackGraph.edgeCount).toBe(0);
    expect(s.cash).toBeCloseTo(cash, 3);
  });

  it.each([false, true])(
    "carry trains both ways without overlap or deadlock (double %s)",
    (double) => {
      const s = through(1900, double);
      const tiles = [4, 11, 28, 35].map((x) => tileAt(s.map, x, ROW));
      for (const tile of tiles) {
        ok(commands.buildStation(s, tile, "terminal"));
        const st = s.stations[s.stations.length - 1]!;
        st.hasEngineShed = true;
        st.hasWaterTower = true;
      }
      const [w, , , e] = s.stations.map((st) => st.id) as number[];
      for (const [i, home] of [w!, e!, w!, e!].entries()) {
        ok(commands.buyTrain(s, home, "consolidation-2-8-0", ["passengers", "mail", "passengers"]));
        const stops = i % 2 === 0 ? [w!, e!] : [e!, w!];
        ok(
          commands.setOrders(
            s,
            s.trains[i]!.id,
            stops.map((stationId) => ({ stationId, rule: "auto" as const })),
          ),
        );
        for (let h = 0; h < 48; h++) advanceOneHour(s);
      }
      const insideTiles = new Set(line(s).filter((t) => insideTunnel(s.trackGraph, t)));
      const passes = s.trains.map(() => 0);
      const was = s.trains.map(() => false);
      for (let h = 0; h < 24 * 720; h++) {
        advanceOneHour(s);
        const now = s.trains.map((t) => insideTiles.has(t.route[t.routeIndex]!));
        now.forEach((inside, i) => {
          if (inside && !was[i]) passes[i]!++;
          was[i] = inside;
          expect(s.trains[i]!.status).not.toBe("stuck");
        });
        if (!double) {
          // one bore, one train
          const heads = s.trains.filter((_, i) => now[i]);
          expect(new Set(heads.map((t) => t.direction)).size).toBeLessThanOrEqual(1);
        }
      }
      for (const n of passes) expect(n).toBeGreaterThan(5);
    },
  );
});
