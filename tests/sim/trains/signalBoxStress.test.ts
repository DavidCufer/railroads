/**
 * Phase 114: signal boxes and flyovers under load. Junction layouts with a box (or flyover) at every junction and
 * several trains, for a game year and several seeds: trains that share a junction are never on paths that touch
 * (checked with the test's own geometry), their drawn vehicles never intersect, no train waits for ever, and the
 * deadlock safety net never has to fire.
 */
import { describe, expect, it } from "vitest";
import {
  buildStation,
  buildTrack,
  buyTrain,
  setOrders,
  upgradeTrack,
} from "../../../src/sim/commands";
import { createRng, nextInt } from "../../../src/sim/rng";
import { advanceOneHour } from "../../../src/sim/tick";
import { setCrossingForcedReporter } from "../../../src/sim/trains";
import { buildInterlocking } from "../../../src/sim/works/interlocking";
import type { GameState } from "../../../src/sim/state";
import type { CargoType } from "../../../src/data/cargo";
import { makeTestMap, makeTestState, tileAt } from "../track/helpers";
import { conflictNodes, movementAt, occupies } from "./crossingHelpers";
import { vehicleOverlapsNow } from "./geometryHelpers";

const N = 21;
const MID = 10;
const DAYS = 370;
/** `STRESS_BIG=1` runs more seeds. */
const SEEDS = process.env.STRESS_BIG === "1" ? [1, 2, 3, 4] : [1, 2];
const WAIT_LIMIT_HOURS = 100 * 24;

type Pt = [number, number];
const row = (y: number): Pt[] => Array.from({ length: N }, (_, i) => [i, y]);
const col = (x: number): Pt[] => Array.from({ length: N }, (_, i) => [x, i]);
const up: Pt[] = [4, 5, 6, 7, 8, 9, 10].map((x) => [x, x]);
const down: Pt[] = [4, 5, 6, 7, 8, 9, 10].map((x) => [x, 20 - x]);

function track(s: GameState, pts: Pt[], double: boolean): void {
  const tiles = pts.map(([x, y]) => tileAt(s.map, x, y));
  expect(buildTrack(s, tiles)).toMatchObject({ ok: true });
  if (double) expect(upgradeTrack(s, tiles)).toMatchObject({ ok: true });
}

interface Layout {
  name: string;
  lines: Array<[Pt[], boolean]>;
  stations: Pt[];
  /** Station indices a train may run between. */
  groups: number[][];
}

const JUNCTION_STATIONS: Pt[] = [
  [0, MID],
  [N - 1, MID],
  [4, 4],
  [4, 16],
  [15, MID],
];
const JUNCTION_GROUPS = [
  [0, 1, 2, 4],
  [0, 1, 3, 4],
];
const CROSS_STATIONS: Pt[] = [
  [0, MID],
  [N - 1, MID],
  [MID, 0],
  [MID, N - 1],
  [MID - 2, MID],
  [MID, MID + 2],
];
const CROSS_GROUPS = [
  [0, 1, 4],
  [2, 3, 5],
];

const junction = (main: boolean, a: boolean, b: boolean, name: string): Layout => ({
  name,
  lines: [
    [row(MID), main],
    [up, a],
    [down, b],
  ],
  stations: JUNCTION_STATIONS,
  groups: JUNCTION_GROUPS,
});
const crossing = (one: boolean, two: boolean, name: string): Layout => ({
  name,
  lines: [
    [row(MID), one],
    [col(MID), two],
  ],
  stations: CROSS_STATIONS,
  groups: CROSS_GROUPS,
});

const LAYOUTS: Layout[] = [
  junction(false, false, false, "single junction"),
  junction(true, false, false, "double main, single branches"),
  junction(true, true, true, "all double junction"),
  junction(true, false, true, "double main, one double branch"),
  crossing(false, false, "single crossing"),
  crossing(true, true, "double crossing"),
  crossing(true, false, "double and single crossing"),
];

function scenario(layout: Layout, seed: number, kind: "box" | "flyover" | null): GameState {
  const map = makeTestMap(Array.from({ length: N }, () => "p".repeat(N)));
  const s = makeTestState(map, { seed, startYear: 1900, cash: 1e12 });
  for (const [pts, double] of layout.lines) track(s, pts, double);
  const ids = layout.stations.map(([x, y]) => {
    expect(buildStation(s, tileAt(s.map, x, y), "terminal").ok).toBe(true);
    const st = s.stations[s.stations.length - 1]!;
    st.hasEngineShed = true;
    return st.id;
  });
  if (kind)
    for (const node of conflictNodes(s))
      expect(buildInterlocking(s, node, kind)).toMatchObject({ ok: true });
  const rng = createRng(seed * 101 + 7);
  const count = nextInt(rng, 5, 8);
  for (let i = 0; i < count; i++) {
    const group = layout.groups[nextInt(rng, 0, layout.groups.length - 1)]!;
    const a = group[nextInt(rng, 0, group.length - 1)]!;
    let b = group[nextInt(rng, 0, group.length - 1)]!;
    if (b === a) b = group[(group.indexOf(a) + 1) % group.length]!;
    const cars: CargoType[] = i % 3 === 0 ? ["coal", "coal", "coal", "coal"] : ["coal", "coal"];
    const loco = i % 2 ? "american-4-4-0" : "grasshopper-0-4-0";
    expect(buyTrain(s, ids[a]!, loco, cars)).toMatchObject({ ok: true });
    setOrders(s, s.trains[s.trains.length - 1]!.id, [
      { stationId: ids[a]!, rule: "auto" },
      { stationId: ids[b]!, rule: "auto" },
    ]);
  }
  return s;
}

/** The test's own picture of a movement across a node: from the lane it arrives on to the lane it leaves on, lanes of a
 * double leg lying 0.08 tiles to the right of travel. */
function path(s: GameState, node: number, from: number, to: number): [Pt, Pt] {
  const w = s.map.width;
  const end = (n: number, inbound: boolean): Pt => {
    const dx = (n % w) - (node % w);
    const dy = Math.floor(n / w) - Math.floor(node / w);
    const len = Math.hypot(dx, dy);
    const [ux, uy] = [dx / len, dy / len];
    const off = s.trackGraph.getEdge(node, n)!.double ? 0.08 : 0;
    const [hx, hy] = inbound ? [-ux, -uy] : [ux, uy];
    return [ux - hy * off, uy + hx * off];
  };
  return [end(from, true), end(to, false)];
}

function touch([a, b]: [Pt, Pt], [c, d]: [Pt, Pt]): boolean {
  const near = (p: Pt, q: Pt): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02;
  if (near(a, c) || near(a, d) || near(b, c) || near(b, d)) return true;
  const side = (p: Pt, q: Pt, r: Pt): number =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

function watch(s: GameState, log: string[]): void {
  const stations = s.stations.map((x) => x.tile);
  for (const node of conflictNodes(s)) {
    const on = s.trains.filter((t) => occupies(s, t, node));
    for (let i = 0; i < on.length; i++)
      for (let j = i + 1; j < on.length; j++) {
        const [a, b] = [on[i]!, on[j]!];
        if (stations.some((st) => occupies(s, a, st) || occupies(s, b, st))) continue;
        const ma = movementAt(a, node);
        const mb = movementAt(b, node);
        if (!ma || !mb) continue;
        if (ma[0] === mb[0] && ma[1] === mb[1]) continue; // following: the vehicle check covers it
        if (s.interlockings?.find((k) => k.node === node)?.kind === "flyover") {
          const w = s.map.width;
          const vertical = (m: [number, number]): boolean => m[0] % w === m[1] % w;
          if (vertical(ma) !== vertical(mb)) continue;
        }
        if (touch(path(s, node, ...ma), path(s, node, ...mb)))
          log.push(`tick ${s.ticks}: trains ${a.id}&${b.id} on touching paths at ${node}`);
      }
  }
}

function runLayout(layout: Layout, seed: number, kind: "box" | "flyover" | null) {
  const s = scenario(layout, seed, kind);
  const log: string[] = [];
  setCrossingForcedReporter((m) => log.push(`safety net @tick ${s.ticks}: ${m}`));
  const arrivals = new Map<number, number>();
  const loading = new Map<number, boolean>();
  const waited = new Map<number, number>();
  let overlaps = 0;
  let together = 0;
  for (let h = 0; h < DAYS * 24 && log.length === 0; h++) {
    advanceOneHour(s);
    watch(s, log);
    overlaps += vehicleOverlapsNow(s).length;
    if (conflictNodes(s).some((n) => s.trains.filter((t) => occupies(s, t, n)).length > 1))
      together++;
    for (const t of s.trains) {
      const now = t.status === "loading";
      if (now && !loading.get(t.id)) arrivals.set(t.id, (arrivals.get(t.id) ?? 0) + 1);
      loading.set(t.id, now);
      const stands = t.crossingWait || t.status === "waitingForBlock" || t.status === "stuck";
      waited.set(t.id, stands ? (waited.get(t.id) ?? 0) + 1 : 0);
      if (waited.get(t.id)! > WAIT_LIMIT_HOURS) log.push(`train ${t.id} stuck at tick ${s.ticks}`);
    }
  }
  setCrossingForcedReporter(undefined);
  for (const t of s.trains)
    if ((arrivals.get(t.id) ?? 0) < 2) log.push(`train ${t.id} arrived ${arrivals.get(t.id) ?? 0}`);
  const total = [...arrivals.values()].reduce((a, b) => a + b, 0);
  return { log: log.slice(0, 8), overlaps, together, total };
}

describe("signal boxes at every junction under load", () => {
  for (const layout of LAYOUTS) {
    for (const seed of SEEDS) {
      it(`${layout.name}, seed ${seed}: no touching paths, no deadlock`, () => {
        const boxed = runLayout(layout, seed, "box");
        expect(boxed.log).toEqual([]);
        expect(boxed.overlaps).toBe(0);
      }, 90_000);
    }
  }
});

describe("flyovers under load", () => {
  for (const layout of LAYOUTS.filter((l) => l.name.includes("crossing"))) {
    for (const seed of SEEDS.slice(0, -1)) {
      it(`${layout.name}, seed ${seed}: lines do not stop each other`, () => {
        const r = runLayout(layout, seed, "flyover");
        expect(r.log).toEqual([]);
      }, 90_000);
    }
  }
});
