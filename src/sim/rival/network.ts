/**
 * The rival's track (Phase 113), kept as a small game of its own: a copy of the world with only the rival's rails and stations and no end of money,
 * so its lines obey the same building rules as the player's and can be handed over when it is bought.
 */
import { createContractsState } from "../contracts/types";
import { cityTile, tileDistance } from "../contracts/places";
import type { City, Industry } from "../economy/types";
import { STATION_TYPE_DEFS } from "../../data/stations";
import { stationCatchmentTiles } from "../stations/placement";
import { createFinanceState } from "../finance/types";
import { DIRS8, inBounds, tileIndex } from "../map/grid";
import { computeBuildPlan } from "../commands";
import { landPrices } from "../economy/land";
import { WORLD_SCALE } from "../../data/scale";
import { evaluatePath, isLand } from "../track/cost";
import { directionIndex, TrackGraph } from "../track/graph";
import { findBuildPath } from "../track/pathfind";
import { registerBuildRoutes, snapshotLegs } from "../track/routes";
import type { GameState } from "../state";
import { calendarFromTicks } from "../time";
import type { RivalLine, RivalState } from "./types";

const worlds = new WeakMap<RivalState, { key: string; world: GameState }>();

/** The rival's own world. Built again when a line is added or the player's track changed. */
export function rivalWorld(state: GameState, rival: RivalState): GameState {
  const key = `${rival.lines.length}:${rival.towns.length}:${rival.revision ?? 0}`;
  const known = worlds.get(rival);
  if (known?.key === key) {
    Object.assign(known.world, { ticks: state.ticks, foreignTrack: tilesOf(state.trackGraph) });
    return known.world;
  }
  const stationTiles = [
    ...rival.towns.map((t) => t.tile),
    ...rival.lines.flatMap((l) => (l.freight ? [l.freight.fromTile, l.freight.toTile] : [])),
  ];
  const world: GameState = {
    ...state,
    cash: 1e12,
    difficulty: "normal",
    trackGraph: new TrackGraph(),
    stations: stationTiles.map((tile, id) => ({
      id,
      tile,
      type: "station",
      name: "",
      hasEngineShed: true,
      hasWaterTower: true,
      improvements: [],
    })),
    trains: [],
    washouts: [],
    contracts: createContractsState(0),
    finance: createFinanceState(),
    foreignTrack: tilesOf(state.trackGraph),
  };
  // the player's board, scenario and rival are no part of it
  delete world.board;
  delete world.scenario;
  delete world.rival;
  for (const line of rival.lines) layTrack(world, line.path);
  worlds.set(rival, { key, world });
  return world;
}

function tilesOf(graph: TrackGraph): Set<number> {
  return new Set(graph.allEdges().flatMap((e) => [e.a, e.b]));
}

/** Lays a line that was checked when it was planned. */
function layTrack(world: GameState, path: readonly number[]): void {
  const { year } = calendarFromTicks(world.startYear, world.ticks);
  const w = world.map.width;
  const steps = evaluatePath(world.map, path, { year, buildCostMult: 1 }).filter(
    (s) => !world.trackGraph.hasEdge(s.a, s.b),
  );
  const before = snapshotLegs(
    world.trackGraph,
    steps.flatMap((s) => [s.a, s.b]),
  );
  for (const s of steps) {
    const [a, b] = [Math.min(s.a, s.b), Math.max(s.a, s.b)];
    world.trackGraph.addEdge({
      a,
      b,
      direction: directionIndex(
        Math.sign((b % w) - (a % w)),
        Math.sign(Math.floor(b / w) - Math.floor(a / w)),
      ),
      double: false,
      electrified: false,
      bridge: s.bridge,
      bridgeSpan: s.bridgeSpan,
      cost: s.cost,
      laid: year,
    });
  }
  registerBuildRoutes(world.trackGraph, before, path);
  world.trackVersion++;
}

/** Where the rival puts its station in a town: beside the houses, clear of the player's track, on the side of `towards`. */
export function stationSite(state: GameState, city: City, towards: number): number | undefined {
  const { map } = state;
  const w = map.width;
  const own = new Set(city.tiles);
  const taken = tilesOf(state.trackGraph);
  for (const s of state.stations) taken.add(s.tile);
  const free = (t: number): boolean =>
    isLand(map, t) && (map.cityId[t] ?? -1) < 0 && (map.industryId[t] ?? -1) < 0 && !taken.has(t);
  const near = new Set<number>();
  for (const t of own)
    for (const [dx, dy] of DIRS8) {
      const [x, y] = [(t % w) + dx, Math.floor(t / w) + dy];
      if (inBounds(map, x, y)) near.add(tileIndex(map, x, y));
    }
  const home = cityTile(state, city);
  return [...near]
    .filter(free)
    .map((t) => ({ t, d: tileDistance(w, t, towards) + 1.5 * tileDistance(w, t, home) }))
    .sort((a, b) => a.d - b.d || a.t - b.t)[0]?.t;
}

export interface RivalPlan {
  path: number[];
  cost: number;
}
/** Where its station stands at a mine or works: within reach of a station there, nearest the side of `towards`. */
export function industrySite(state: GameState, industry: Industry, towards: number) {
  const { map } = state;
  const w = map.width;
  const taken = tilesOf(state.trackGraph);
  for (const s of state.stations) taken.add(s.tile);
  const home = tileIndex(map, industry.x, industry.y);
  return stationCatchmentTiles(map, home, STATION_TYPE_DEFS.station.catchmentRadius)
    .filter(
      (t) =>
        isLand(map, t) &&
        (map.cityId[t] ?? -1) < 0 &&
        (map.industryId[t] ?? -1) < 0 &&
        !taken.has(t),
    )
    .map((t) => ({ t, d: tileDistance(w, t, towards) + 1.5 * tileDistance(w, t, home) }))
    .sort((a, b) => a.d - b.d || a.t - b.t)[0]?.t;
}

/** The line from a station of the rival to `goal`, by the rules every builder has; null where none is possible. */
export function planLine(state: GameState, rival: RivalState, from: number, goal: number) {
  const world = rivalWorld(state, rival);
  const { year } = calendarFromTicks(state.startYear, state.ticks);
  // the plain search only: looking for a way round its own junctions can take seconds
  const path = findBuildPath(state.map, from, goal, year, {
    respectTurns: {
      graph: world.trackGraph,
      stationTiles: new Set(world.stations.map((s) => s.tile)),
    },
    land: landPrices(world),
    searchPadding: 6 * WORLD_SCALE,
  });
  if (!path || path.length < 2) return null;
  const plan = computeBuildPlan(world, path);
  if (!plan.valid || plan.toBuild.length === 0) return null;
  return { path, cost: plan.cost } satisfies RivalPlan;
}

/** Station to station over the rival's track. */
export function lineRoute(state: GameState, rival: RivalState, line: RivalLine): number[] {
  const world = rivalWorld(state, rival);
  const [a, b] = line.freight
    ? [line.freight.fromTile, line.freight.toTile]
    : [line.a, line.b].map((id) => rival.towns.find((t) => t.cityId === id)!.tile);
  const { year } = calendarFromTicks(state.startYear, state.ticks);
  return (
    findBuildPath(state.map, a!, b!, year, { existingAnyTrack: world.trackGraph }) ?? line.path
  );
}
