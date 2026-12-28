/**
 * Tunnels (Phase 114): the one place that knows how high the rail lies, where a tunnel may go and what it costs. A tunnel
 * is a run of ordinary one-tile edges marked `tunnel`; the graph, the routes and the interlock see plain track. Nothing may
 * join it, cross it or stand on it underground. Pure.
 */
import { eraInflation } from "../../data/finance";
import {
  DIAGONAL_FACTOR,
  TUNNEL_COST_PER_DEPTH,
  TUNNEL_COST_PER_LENGTH,
  TUNNEL_COST_PER_TILE,
  TUNNEL_MAX_TILES,
  TUNNEL_MIN_CLIMB_SAVED,
  TUNNEL_MIN_TILES,
} from "../../data/track";
import {
  CAR_WEIGHT_EMPTY,
  CAR_WEIGHT_LOADED,
  CURVE_SPEED_FACTOR,
  GRADE_EFFORT_FACTOR,
  KMH_PER_TILE_PER_DAY,
  LOCO_WEIGHT_UNITS,
  MAX_SPEED_FACTOR,
  MIN_SPEED_FACTOR,
  buyableLocomotivesIn,
  type LocomotiveDef,
} from "../../data/trains";
import { terrainAt } from "../map/terrain";
import type { GameMap } from "../map/types";
import { directionIndex, directionSteps, type TrackGraph } from "./graph";
import type { TrackEdge, TunnelEdge } from "./types";

/** Levels climbed running from tile `a` to tile `b` (0 downhill): the hill on the open line, the even portal-to-portal
 * grade in a tunnel. Every user of elevation for speed or running time goes through here. */
export function edgeClimb(
  map: GameMap,
  edge: Pick<TrackEdge, "a" | "tunnel"> | undefined,
  a: number,
  b: number,
): number {
  const t = edge?.tunnel;
  const rise = t
    ? (b === edge.a ? t.ea : t.eb) - (a === edge.a ? t.ea : t.eb)
    : (map.elevation[b] ?? 0) - (map.elevation[a] ?? 0);
  return Math.max(0, rise);
}

/** Share of its top speed a train of `load` weight units reaches climbing `climb` levels a tile (SPEC §7.4). */
export function climbSpeedFactor(loco: LocomotiveDef, load: number, climb: number): number {
  const effort = load * (1 + GRADE_EFFORT_FACTOR * climb);
  return Math.max(MIN_SPEED_FACTOR, Math.min(MAX_SPEED_FACTOR, loco.power / effort));
}

export function tunnelMaxTiles(year: number): number {
  let tiles = 0;
  for (const step of TUNNEL_MAX_TILES) if (year >= step.fromYear) tiles = step.tiles;
  return tiles;
}

/** Whether `tile` is underground: a node inside a tunnel. */
export function insideTunnel(graph: TrackGraph, tile: number): boolean {
  return graph.neighborsOf(tile).some((n) => {
    const e = graph.getEdge(tile, n) as TrackEdge;
    return e.tunnel !== undefined && (e.a === tile ? e.tunnel.inA : e.tunnel.inB);
  });
}

/** `edges` plus the rest of every tunnel one of them is part of: a tunnel is bulldozed, doubled and wired whole. */
export function withWholeTunnels(graph: TrackGraph, edges: readonly TrackEdge[]): TrackEdge[] {
  const out = new Set(edges);
  for (const edge of out) {
    // a Set grows while it is walked, so the run is followed to both portals
    const t = edge.tunnel;
    if (!t) continue;
    for (const node of [t.inA ? edge.a : -1, t.inB ? edge.b : -1])
      if (node >= 0) for (const next of graph.edgesAt(node)) if (next.tunnel) out.add(next);
  }
  return [...out];
}

const terrainOf = (map: GameMap, tile: number): string =>
  terrainAt(map, tile % map.width, Math.floor(tile / map.width));

/** Dry ground with no town or industry on it: what a tunnel can run under (if it is high enough there). */
function canRunUnder(map: GameMap, tile: number): boolean {
  const t = terrainOf(map, tile);
  return (
    t !== "water" &&
    t !== "river" &&
    (map.cityId[tile] ?? -1) < 0 &&
    (map.industryId[tile] ?? -1) < 0
  );
}

/** The train a tunnel is judged by: a full goods train behind the strongest engine of the year (who feels the grades). */
export function referenceTrain(year: number): { loco: LocomotiveDef; load: number } {
  const buyable = buyableLocomotivesIn(year);
  const loco = buyable.reduce((best, l) => (l.power > best.power ? l : best), buyable[0]!);
  const car = (CAR_WEIGHT_EMPTY + CAR_WEIGHT_LOADED) / 2;
  return { loco, load: LOCO_WEIGHT_UNITS + loco.maxCars * car };
}

function step(map: GameMap, a: number, b: number): { dir: number; length: number } {
  const dx = (b % map.width) - (a % map.width);
  const dy = Math.floor(b / map.width) - Math.floor(a / map.width);
  return {
    dir: directionIndex(dx, dy),
    length: dx !== 0 && dy !== 0 ? Math.SQRT2 : Math.max(Math.abs(dx), Math.abs(dy)),
  };
}

/** Days the reference train takes along `path` there and back. `climb(i, a, b)` gives the levels climbed on step `i`. */
export function runningDays(
  map: GameMap,
  path: readonly number[],
  year: number,
  climb: (i: number, a: number, b: number) => number,
): number {
  const { loco, load } = referenceTrain(year);
  const perDay = loco.maxSpeedKmh / KMH_PER_TILE_PER_DAY;
  let days = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i] as number;
    const b = path[i + 1] as number;
    const { dir, length } = step(map, a, b);
    const prev = path[i - 1];
    const curve =
      prev !== undefined && directionSteps(step(map, prev, a).dir, dir) === 1
        ? CURVE_SPEED_FACTOR
        : 1;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const)
      days += length / (perDay * curve * climbSpeedFactor(loco, load, climb(i, from, to)));
  }
  return days;
}

export interface TunnelSpan {
  /** Path indices of the two portals. */
  from: number;
  to: number;
  /** Elevation levels of climbing and descending the tunnel takes away (there and back counts once). */
  climbSaved: number;
  /** Rock above the rail at the deepest point, in levels. */
  depth: number;
  /** Price of the whole tunnel. */
  cost: number;
  /** Days the reference train saves on a round trip. */
  savedDays: number;
  /** The reference train's time over the hill divided by its time through, on this stretch. */
  faster: number;
  /** One per step `from..to`, oriented to the canonical (`a < b`) edge. */
  steps: Array<{ cost: number; tunnel: TunnelEdge }>;
}

export interface TunnelSite {
  map: GameMap;
  graph: TrackGraph;
  stationTiles: ReadonlySet<number>;
  year: number;
  buildCostMult: number;
}

/** The tunnel between path indices `from` and `to`, or undefined if one can't be bored there. */
export function tunnelBetween(
  site: TunnelSite,
  path: readonly number[],
  from: number,
  to: number,
): TunnelSpan | undefined {
  const { map, graph, year } = site;
  const n = to - from;
  if (n < TUNNEL_MIN_TILES || n > tunnelMaxTiles(year)) return undefined;
  const h0 = map.elevation[path[from] as number] as number;
  const h1 = map.elevation[path[to] as number] as number;
  const lengths: number[] = [];
  let total = 0;
  for (let i = from; i < to; i++) {
    const a = path[i] as number;
    const b = path[i + 1] as number;
    const s = step(map, a, b);
    if (s.length > 1.5 || graph.hasEdge(a, b)) return undefined; // bridges, and track already there
    lengths.push(s.length);
    total += s.length;
  }
  const rail: number[] = [h0];
  let depth = 0;
  let along = 0;
  let over = Math.abs((map.elevation[path[from + 1] as number] as number) - h0);
  let rock = false;
  for (let k = 1; k <= n; k++) {
    along += lengths[k - 1] as number;
    const tile = path[from + k] as number;
    const height = h0 + ((h1 - h0) * along) / total;
    rail.push(height);
    if (k === n) break;
    if (!canRunUnder(map, tile) || graph.hasTrack(tile) || site.stationTiles.has(tile))
      return undefined;
    const above = (map.elevation[tile] as number) - height;
    if (above < -1e-9) return undefined; // a valley: that is a bridge's job
    depth = Math.max(depth, above);
    const t = terrainOf(map, tile);
    if (t === "hills" || t === "mountain") rock = true;
    over += Math.abs(
      (map.elevation[path[from + k + 1] as number] as number) - map.elevation[tile]!,
    );
  }
  const climbSaved = over - Math.abs(h1 - h0);
  if (!rock || climbSaved < TUNNEL_MIN_CLIMB_SAVED) return undefined;

  const perTile =
    TUNNEL_COST_PER_TILE *
    (1 + TUNNEL_COST_PER_LENGTH * (n - TUNNEL_MIN_TILES)) *
    (1 + TUNNEL_COST_PER_DEPTH * depth) *
    eraInflation(year) *
    site.buildCostMult;
  const steps = lengths.map((length, k) => {
    const a = path[from + k] as number;
    const b = path[from + k + 1] as number;
    const forward = a < b;
    const ha = rail[k] as number;
    const hb = rail[k + 1] as number;
    const inA = k > 0;
    const inB = k + 1 < n;
    return {
      cost: perTile * (length > 1 ? DIAGONAL_FACTOR : 1),
      tunnel: forward
        ? { ea: ha, eb: hb, inA, inB, len: n }
        : { ea: hb, eb: ha, inA: inB, inB: inA, len: n },
    };
  });
  const section = path.slice(from, to + 1);
  const open = runningDays(map, section, year, (_, a, b) => edgeClimb(map, undefined, a, b));
  const through = runningDays(map, section, year, (i, a, b) => {
    const rise = (rail[i + 1] as number) - (rail[i] as number);
    return Math.max(0, a === section[i] && b === section[i + 1] ? rise : -rise);
  });
  return {
    from,
    to,
    climbSaved,
    depth,
    cost: steps.reduce((sum, s) => sum + s.cost, 0),
    savedDays: open - through,
    faster: open / through,
    steps,
  };
}

/**
 * The best tunnels along `path`, with price and running time saved. For each run of hills: of the tunnels that save at
 * least 70 % of the most any one saves there, the cheapest; then the same on what is left of the run, on both sides.
 */
export function planTunnels(site: TunnelSite, path: readonly number[]): TunnelSpan[] {
  const max = tunnelMaxTiles(site.year);
  const out: TunnelSpan[] = [];
  const search = (lo: number, hi: number): void => {
    const found: TunnelSpan[] = [];
    for (let from = lo; from <= hi - TUNNEL_MIN_TILES; from++)
      for (let to = from + TUNNEL_MIN_TILES; to <= Math.min(hi, from + max); to++) {
        const span = tunnelBetween(site, path, from, to);
        if (span && span.savedDays > 0) found.push(span);
      }
    if (found.length === 0) return;
    const most = Math.max(...found.map((s) => s.savedDays));
    const best = found
      .filter((s) => s.savedDays >= 0.7 * most)
      .reduce((a, b) => (b.cost < a.cost ? b : a));
    search(lo, best.from - 1);
    out.push(best);
    search(best.to + 1, hi);
  };
  search(0, path.length - 1);
  return out;
}
