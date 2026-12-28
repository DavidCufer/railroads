/** Phase 114: is the works department worth it, and do signal boxes and flyovers pay?
 * `npx tsx tools/bench/works.ts <line|junction|real> [years=3]` - the same network with the department off and on.
 * `npx tsx tools/bench/works.ts box|flyover [years=3]` - a busy and a quiet junction / crossing without and with it. */
import * as commands from "../../src/sim/commands";
import type { City } from "../../src/sim/economy/types";
import { netWorth } from "../../src/sim/finance/ledger";
import { createGameState, type GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { findBuildPath } from "../../src/sim/track/pathfind";
import { buildInterlocking } from "../../src/sim/works/interlocking";
import { setWorks } from "../../src/sim/works/works";
import type { CargoType } from "../../src/data/cargo";
import { makeTestMap, makeTestState, tileAt } from "../../tests/sim/track/helpers";

type Pt = [number, number];

function ok<T extends { ok: boolean }>(r: T, what: string): T {
  if (!r.ok) throw new Error(`${what}: ${JSON.stringify(r)}`);
  return r;
}

export function town(state: GameState, id: number, [x, y]: Pt, pop: number): void {
  const tiles: number[] = [];
  for (let dy = -1; dy <= 2; dy++)
    for (let dx = -1; dx <= 2; dx++) {
      const tile = tileAt(state.map, x + dx, y + dy);
      state.map.cityId[tile] = id;
      tiles.push(tile);
    }
  state.cities.push({
    id,
    name: `T${id}`,
    tier: pop >= 100000 ? "city" : "town",
    population: pop,
    anchorX: x,
    anchorY: y,
    coastal: false,
    tiles,
  } as unknown as City);
}

export function lay(state: GameState, from: Pt, to: Pt): void {
  const path = findBuildPath(state.map, tileAt(state.map, ...from), tileAt(state.map, ...to), 1900);
  if (!path) throw new Error("no path");
  ok(commands.buildTrack(state, path), "track");
}

export function station(state: GameState, at: Pt): number {
  ok(commands.buildStation(state, tileAt(state.map, ...at), "station"), `station ${at}`);
  const s = state.stations[state.stations.length - 1]!;
  s.hasEngineShed = true;
  return s.id;
}

export function train(state: GameState, stops: number[], year: number): void {
  const cars: CargoType[] = ["passengers", "passengers", "passengers", "mail"];
  const loco = year < 1900 ? "american-4-4-0" : "atlantic-4-4-2";
  ok(commands.buyTrain(state, stops[0]!, loco, cars), "train");
  const t = state.trains[state.trains.length - 1]!;
  ok(
    commands.setOrders(
      state,
      t.id,
      stops.map((stationId) => ({ stationId, rule: "auto" as const })),
    ),
    "orders",
  );
}

export function flat(width: number, height: number, year: number): GameState {
  const map = makeTestMap(Array.from({ length: height }, () => "p".repeat(width)));
  return makeTestState(map, { startYear: year, cash: 1e8, seed: 3 });
}

/** A single line between two cities, `n` trains. */
export function lineGame(n: number, year = 1870): GameState {
  const s = flat(90, 30, year);
  town(s, 0, [12, 14], 140_000);
  town(s, 1, [70, 14], 110_000);
  lay(s, [12, 14], [70, 14]);
  const a = station(s, [12, 14]);
  const b = station(s, [70, 14]);
  for (let i = 0; i < n; i++) train(s, i % 2 ? [b, a] : [a, b], year);
  return s;
}

/** Three cities joined at one junction. `n` trains on each of the three pairs. */
export function junctionGame(n: number, year = 1870): GameState {
  const s = flat(70, 60, year);
  const towns: Pt[] = [
    [8, 30],
    [56, 30],
    [46, 12],
  ];
  towns.forEach((t, i) => town(s, i, t, 110_000));
  lay(s, [8, 30], [56, 30]);
  const branch = [
    [28, 30],
    [29, 29],
    [34, 24],
    [46, 12],
  ] as Pt[];
  for (let i = 0; i + 1 < branch.length; i++) lay(s, branch[i]!, branch[i + 1]!);
  const ids = towns.map((t) => station(s, t));
  for (const [a, b] of [
    [0, 1],
    [0, 2],
    [1, 2],
  ] as const) {
    if (a === 1) continue; // 1-2 would need a sharp turn
    for (let i = 0; i < n; i++) train(s, i % 2 ? [ids[b]!, ids[a]!] : [ids[a]!, ids[b]!], year);
  }
  return s;
}

/** Two double lines crossing, `n` trains on each, stations a few tiles from the crossing so it is busy. */
export function crossingGame(n: number, year = 1880, double = true): GameState {
  const s = flat(50, 50, year);
  const ends: Pt[] = [
    [9, 24],
    [39, 24],
    [24, 9],
    [24, 39],
  ];
  ends.forEach((t, i) => town(s, i, t, 110_000));
  lay(s, ends[0]!, ends[1]!);
  lay(s, ends[2]!, ends[3]!);
  if (double)
    for (const [a, b] of [
      [ends[0]!, ends[1]!],
      [ends[2]!, ends[3]!],
    ]) {
      const path = findBuildPath(s.map, tileAt(s.map, ...a!), tileAt(s.map, ...b!), year)!;
      ok(commands.upgradeTrack(s, path), "double");
    }
  const ids = ends.map((t) => station(s, t));
  for (const [a, b] of [
    [0, 1],
    [2, 3],
  ] as const)
    for (let i = 0; i < n; i++) train(s, i % 2 ? [ids[b]!, ids[a]!] : [ids[a]!, ids[b]!], year);
  return s;
}

/** A real map with a single-track network: the eight biggest towns of Central Europe joined in a tree. */
export function realGame(): GameState {
  const s = createGameState({ seed: 1, region: "central-eu", startYear: 1870 });
  s.cash = 4_000_000;
  const year = 1870;
  const towns = [...s.cities]
    .filter((c) => (c.foundingYear ?? 0) <= year)
    .sort((a, b) => b.population - a.population);
  const linked: number[] = [];
  const lines: Array<[number, number]> = [];
  const ids = new Map<number, number>();
  const at = (i: number): number => tileAt(s.map, towns[i]!.anchorX, towns[i]!.anchorY);
  const dist = (i: number, j: number): number =>
    Math.hypot(towns[i]!.anchorX - towns[j]!.anchorX, towns[i]!.anchorY - towns[j]!.anchorY);
  const addStation = (i: number): boolean => {
    if (ids.has(i)) return true;
    if (!commands.buildStation(s, at(i), "station").ok) return false;
    const st = s.stations[s.stations.length - 1]!;
    st.hasEngineShed = true;
    ids.set(i, st.id);
    return true;
  };
  linked.push(0);
  for (let i = 1; i < towns.length && linked.length < 9; i++) {
    const near = [...linked].sort((a, b) => dist(a, i) - dist(b, i))[0]!;
    if (dist(near, i) > 70 || dist(near, i) < 14) continue;
    const path = findBuildPath(s.map, at(near), at(i), year, {
      respectTurns: { graph: s.trackGraph, stationTiles: new Set(s.stations.map((x) => x.tile)) },
    });
    if (!path || !commands.buildTrack(s, path).ok) continue;
    if (!addStation(near) || !addStation(i)) continue;
    linked.push(i);
    lines.push([near, i]);
  }
  for (const [a, b] of lines)
    for (let i = 0; i < 3; i++) {
      const stops = i % 2 ? [ids.get(b)!, ids.get(a)!] : [ids.get(a)!, ids.get(b)!];
      try {
        train(s, stops, year);
      } catch {
        // no money or no route: fewer trains
      }
    }
  return s;
}

export interface Result {
  units: number;
  revenue: number;
  worth: number;
  works: string;
  waitHours: number;
}

export function run(s: GameState, years: number): Result {
  const before = netWorth(s);
  let units = 0;
  let revenue = 0;
  let waitHours = 0;
  for (let h = 0; h < years * 360 * 24; h++) {
    advanceOneHour(s);
    for (const t of s.trains)
      if (t.status === "waitingForBlock" || t.status === "stuck" || t.crossingWait) waitHours++;
    for (const d of s.pendingDeliveries) {
      units += d.units ?? 0;
      revenue += d.revenue;
    }
    s.pendingDeliveries.length = 0;
    s.pendingNews.length = 0;
  }
  const loops = s.stations.filter((x) => x.passingLoop).length;
  const boxes = s.interlockings?.filter((i) => i.kind === "box").length ?? 0;
  const fly = s.interlockings?.filter((i) => i.kind === "flyover").length ?? 0;
  return {
    units: Math.round(units),
    revenue: Math.round(revenue),
    worth: Math.round(netWorth(s) - before),
    works: `${loops} loops ${boxes} boxes ${fly} flyovers`,
    waitHours,
  };
}

function show(label: string, r: Result): void {
  console.log(
    `${label.padEnd(26)} units ${r.units}\trevenue ${r.revenue}\tworth+ ${r.worth}\twait h ${r.waitHours}\t${r.works}`,
  );
}

const [, , what = "line", yearsArg = "3"] = process.argv;
const years = Number(yearsArg);
if (process.argv[1]?.endsWith("works.ts")) {
  if (what === "box" || what === "flyover") {
    for (const [name, make, node] of what === "box"
      ? ([
          ["junction busy (6+6)", () => junctionGame(6), [28, 30]],
          ["junction quiet (1+1)", () => junctionGame(1), [28, 30]],
          ["crossing busy (8+8)", () => crossingGame(8), [24, 24]],
          ["crossing quiet (1+1)", () => crossingGame(1), [24, 24]],
        ] as const)
      : ([
          ["crossing busy (8+8)", () => crossingGame(8), [24, 24]],
          ["crossing fair (4+4)", () => crossingGame(4), [24, 24]],
          ["crossing quiet (1+1)", () => crossingGame(1), [24, 24]],
        ] as const)) {
      show(`${name} plain`, run(make(), years));
      const s = make();
      ok(buildInterlocking(s, tileAt(s.map, node[0], node[1]), what), what);
      show(`${name} ${what}`, run(s, years));
    }
  } else {
    const games: Array<[string, () => GameState]> =
      what === "line"
        ? [2, 3, 4, 5, 6].map((n) => [`line, ${n} trains`, () => lineGame(n)])
        : what === "junction"
          ? [2, 4].map((n) => [`junction, ${n}+${n} trains`, () => junctionGame(n)])
          : [["central Europe", realGame]];
    for (const [name, make] of games) {
      show(`${name} off`, run(make(), years));
      const s = make();
      setWorks(s, { auto: true });
      show(`${name} on`, run(s, years));
    }
  }
}
