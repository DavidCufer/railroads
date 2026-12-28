/** Phase 114: the works department, signal boxes and flyovers. */
import { describe, expect, it } from "vitest";
import {
  buildPassingLoop,
  buildTrack,
  bulldoze,
  removeStation,
  setNodeRoute,
} from "../../src/sim/commands";
import { advanceOneHour } from "../../src/sim/tick";
import {
  buildInterlocking,
  computeInterlockingPlan,
  movementsClear,
  removeInterlocking,
} from "../../src/sim/works/interlocking";
import { loopSpot, setWorks } from "../../src/sim/works/works";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import { recordBuild, undoLast } from "../../src/undo/undo";
import { LOOP_MIN_SPACING_TILES, WORKS_BUDGET } from "../../src/data/works";
import { crossingGame, junctionGame, lineGame, run } from "../../tools/bench/works";
import { tileAt } from "./track/helpers";

const loops = (s: ReturnType<typeof lineGame>) => s.stations.filter((x) => x.passingLoop);

describe("works department", () => {
  it("only counts when off, and counting does not change how trains run", () => {
    const plain = lineGame(3);
    const counted = lineGame(3);
    setWorks(counted, { auto: false });
    for (let h = 0; h < 200 * 24; h++) {
      advanceOneHour(plain);
      advanceOneHour(counted);
    }
    expect(counted.works!.places.length).toBeGreaterThan(0);
    expect(counted.works!.places.length).toBeLessThanOrEqual(48);
    expect(loops(counted)).toHaveLength(0);
    const { works, ...rest } = serializeGameState(counted);
    expect(works).toBeDefined();
    expect(JSON.stringify(rest)).toBe(JSON.stringify(serializeGameState(plain)));
  }, 60_000);

  it("builds well spaced loops that move more people, within its budget", () => {
    const off = run(lineGame(3), 2);
    const s = lineGame(3);
    setWorks(s, { auto: true });
    const on = run(s, 2);
    expect(loops(s).length).toBeGreaterThan(0);
    expect(on.units).toBeGreaterThan(off.units * 1.1);
    expect(on.worth).toBeGreaterThan(off.worth);
    const xs = s.stations.map((x) => x.tile % s.map.width).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++)
      expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(LOOP_MIN_SPACING_TILES);
    expect(s.works!.spent).toBeLessThanOrEqual(WORKS_BUDGET.normal * 2);
    // jams are the department's business: no jam news
    expect(s.news.some((n) => n.kind === "trafficJam")).toBe(false);
  }, 60_000);

  it("puts a loop in the middle of the stretch by running time", () => {
    const s = lineGame(2);
    const path = Array.from({ length: 59 }, (_, i) => tileAt(s.map, 12 + i, 14));
    expect(loopSpot(s, path)).toMatchObject({ what: "loop", tile: tileAt(s.map, 41, 14) });
    expect(loopSpot(s, path.slice(0, 9))).toBe("double");
  });

  it("says once a year what is missing when there is no money", () => {
    const s = lineGame(5);
    s.cash = 0;
    s.difficulty = "easy";
    setWorks(s, { auto: true });
    for (let h = 0; h < 300 * 24; h++) {
      advanceOneHour(s);
      s.cash = Math.min(s.cash, 0);
    }
    const told = s.news.filter((n) => n.kind === "worksNeed");
    expect(told.length).toBe(1);
    expect(loops(s)).toHaveLength(0);
  }, 60_000);

  it("leaves a loop the player took up alone", () => {
    const s = lineGame(2);
    setWorks(s, { auto: true });
    const tile = tileAt(s.map, 41, 14);
    buildPassingLoop(s, tile);
    removeStation(s, loops(s)[0]!.id);
    expect(s.works!.vetoed).toContain(tile);
  });
});

describe("signal boxes and flyovers", () => {
  const node = (s: ReturnType<typeof crossingGame>) => tileAt(s.map, 24, 24);

  it("builds at a junction, saves, undoes and comes down with the track", () => {
    const s = crossingGame(1);
    const n = node(s);
    expect(computeInterlockingPlan(s, tileAt(s.map, 15, 24), "box").reason).toBe("not-junction");
    const cash = s.cash;
    expect(recordBuild(s, () => buildInterlocking(s, n, "box")).ok).toBe(true);
    const loaded = deserializeGameState(serializeGameState(s));
    expect(loaded.interlockings).toEqual(s.interlockings);
    expect(undoLast(s).ok).toBe(true);
    expect(s.interlockings).toHaveLength(0);
    expect(s.cash).toBeCloseTo(cash);
    buildInterlocking(s, n, "box");
    expect(removeInterlocking(s, n).ok).toBe(true);
    buildInterlocking(s, n, "box");
    const arm = [n, tileAt(s.map, 25, 24)];
    s.trains = [];
    expect(bulldoze(s, arm).ok).toBe(true);
    expect(s.interlockings).toHaveLength(1); // three legs: still a junction
    expect(bulldoze(s, [tileAt(s.map, 23, 24), n]).ok).toBe(true);
    expect(s.interlockings).toHaveLength(0);
  });

  it("a flyover needs a plain crossing and allows no turning or new legs there", () => {
    const j = junctionGame(1);
    const jn = tileAt(j.map, 28, 30);
    expect(computeInterlockingPlan(j, jn, "flyover").reason).toBe("not-crossing");
    const s = crossingGame(1);
    const n = node(s);
    expect(buildInterlocking(s, n, "flyover").ok).toBe(true);
    expect(computeInterlockingPlan(s, n, "box").reason).toBe("already-improved");
    expect(setNodeRoute(s, n, tileAt(s.map, 23, 24), tileAt(s.map, 24, 23), true)).toMatchObject({
      ok: false,
    });
    expect(buildTrack(s, [n, tileAt(s.map, 25, 25), tileAt(s.map, 26, 26)])).toMatchObject({
      ok: false,
    });
  });

  it("movements at a single junction all share a line; on double track some do not", () => {
    const s = junctionGame(1);
    const n = tileAt(s.map, 28, 30);
    const [w, e, ne] = [tileAt(s.map, 27, 30), tileAt(s.map, 29, 30), tileAt(s.map, 29, 29)];
    const move = (inNode: number, outNode: number) => ({ node: n, atDistance: 0, inNode, outNode });
    expect(movementsClear(s, n, move(w, e), move(e, w))).toBe(false);
    expect(movementsClear(s, n, move(w, e), move(w, ne))).toBe(false);
    expect(movementsClear(s, n, move(w, e), move(w, e))).toBe(true);
    for (const leg of [w, e, ne]) s.trackGraph.getEdge(n, leg)!.double = true;
    expect(movementsClear(s, n, move(w, e), move(e, w))).toBe(true);
    // the two ways through the junction that cross on the level still take turns
    const clear = [
      movementsClear(s, n, move(w, e), move(ne, w)),
      movementsClear(s, n, move(e, w), move(w, ne)),
    ];
    expect(clear).toContain(false);
  });
});
