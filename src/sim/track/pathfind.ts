/**
 * A* pathfinder for the Track/Double drag-to-build UX (SPEC §5.2): "prefer straight lines and
 * cheaper terrain, with a penalty for direction changes" so dragging a finger across the map
 * traces a path that feels intentional rather than jagged. Also used by Double mode, restricted
 * to existing single track.
 *
 * Nodes only ever land on buildable land tiles; a step to a non-adjacent tile represents a bridge
 * jumping the water/river tiles in between (see track/cost.ts `spanTilesBetween`).
 */
import { WORLD_SCALE } from "../../data/scale";
import { DIAGONAL_FACTOR, TRACK_BASE_COST_PER_TILE } from "../../data/track";
import { insideTunnel } from "./tunnels";
import { DIRS8, inBounds, tileIndex } from "../map/grid";
import { terrainAt } from "../map/terrain";
import type { GameMap } from "../map/types";
import { directionIndex, directionSteps, type TrackGraph } from "./graph";
import { legsConnect, outwardLegs } from "./turn";
import {
  bridgeCost,
  cheapestBridgeType,
  edgeLandCost,
  isLand,
  normalEdgeCost,
  type CostContext,
} from "./cost";
import type { LandPrices } from "../economy/land";

/** Extra cost per 45° of direction change, to bias the search toward straight runs. Comparable in
 * magnitude to the cheapest per-tile track cost so it meaningfully discourages zigzagging without
 * making a genuinely-needed turn prohibitively expensive. */
const TURN_PENALTY_PER_STEP = 2_500;

/** STYLE §7 / PLAN Phase 13: "the A* track preview should penalize two 45° turns in consecutive
 * tiles (prefer straight runs, then one clean bend)". Charged in addition to `TURN_PENALTY_PER_STEP`
 * whenever a 45° turn immediately follows another 45° turn (no straight tile between them) — large
 * enough that a route with one straight run and one clean bend beats an equal-length zig-zag, but
 * still small enough that a genuinely tight, unavoidable double-bend (e.g. threading between two
 * close obstacles) remains buildable rather than effectively blocked. */
const CONSECUTIVE_TURN_PENALTY = 6_000;

/** Max tiles of water/river a single bridge jump is allowed to scan past while searching — the
 * largest span any bridge type can cover (steel, SPEC §5.3). */
const MAX_BRIDGE_SEARCH_SPAN = 8 * WORLD_SCALE;

/** Safety cap on explored states so a drag toward an unreachable/far corner can't hang a frame. */
const MAX_EXPANSIONS = 20_000 * WORLD_SCALE * WORLD_SCALE;

export interface PathfindOptions {
  /** Restrict travel to existing single (non-double) edges of this graph — Double mode. */
  existingTrackOnly?: TrackGraph;
  /** Restrict travel to any existing edge (single or double) of this graph — Electrify mode (SPEC
   * §5.2: "drag along existing track (single or double)"). */
  existingAnyTrack?: TrackGraph;
  /** New-track mode (PLAN Phase 18 A): never route through a turn sharper than 45°, nor join existing
   * track at one (the build itself would be refused, see `findSharpSteps`). Station tiles are exempt. */
  respectTurns?: { graph: TrackGraph; stationTiles: ReadonlySet<number> };
  /** Phase 114: price hills and mountains like plain ground, to find the straight way a tunnel could take. */
  throughHills?: boolean;
  /** Extra tiles of margin around the start/goal bounding box the search may explore. */
  searchPadding?: number;
  /** Land prices (Phase 30A): the search then avoids dear land (city centres) like it avoids mountains. */
  land?: LandPrices;
  /** Cost of a step over track that is already there (with `respectTurns`), so a line reuses it; unset: as new. */
  builtCost?: number;
  /** Multiplies the distance-to-go guess: above 1 the search heads for the goal and finds long ways in a fraction of the work. */
  heuristicWeight?: number;
}

interface Neighbor {
  tile: number;
  cost: number;
}

function rocky(map: GameMap, tile: number): boolean {
  const t = terrainAt(map, tile % map.width, Math.floor(tile / map.width));
  return t === "hills" || t === "mountain";
}

function candidateNeighbors(
  map: GameMap,
  tile: number,
  ctx: CostContext,
  options: PathfindOptions,
): Neighbor[] {
  if (options.existingTrackOnly) {
    const graph = options.existingTrackOnly;
    const out: Neighbor[] = [];
    for (const n of graph.neighborsOf(tile)) {
      const edge = graph.getEdge(tile, n);
      if (edge && !edge.double) out.push({ tile: n, cost: 0 });
    }
    return out;
  }
  if (options.existingAnyTrack) {
    const graph = options.existingAnyTrack;
    const out: Neighbor[] = [];
    for (const n of graph.neighborsOf(tile)) {
      if (graph.getEdge(tile, n)) out.push({ tile: n, cost: 0 });
    }
    return out;
  }

  const x = tile % map.width;
  const y = Math.floor(tile / map.width);
  const out: Neighbor[] = [];

  for (const [dx, dy] of DIRS8) {
    let nx = x + dx;
    let ny = y + dy;
    if (!inBounds(map, nx, ny)) continue;

    let steps = 1;
    while (!isLand(map, tileIndex(map, nx, ny))) {
      steps++;
      if (steps > MAX_BRIDGE_SEARCH_SPAN + 1) {
        steps = -1;
        break;
      }
      nx = x + dx * steps;
      ny = y + dy * steps;
      if (!inBounds(map, nx, ny)) {
        steps = -1;
        break;
      }
    }
    if (steps < 0) continue;

    const landing = tileIndex(map, nx, ny);
    // PLAN Phase 27 A: a diagonal step may not cross an existing diagonal mid-tile (the build would be
    // refused) — the search goes around, or crosses at a node instead.
    if (
      steps === 1 &&
      dx !== 0 &&
      dy !== 0 &&
      options.respectTurns?.graph.hasEdge(tileIndex(map, x + dx, y), tileIndex(map, x, y + dy))
    )
      continue;
    // Phase 114: new track neither joins nor crosses a tunnel underground.
    const built = options.respectTurns?.graph;
    if (
      built &&
      !built.hasEdge(tile, landing) &&
      (insideTunnel(built, tile) || insideTunnel(built, landing))
    )
      continue;
    if (steps === 1) {
      const hill =
        options.throughHills &&
        (rocky(map, tile) || rocky(map, landing)) &&
        TRACK_BASE_COST_PER_TILE * 1.2 * (dx !== 0 && dy !== 0 ? DIAGONAL_FACTOR : 1);
      out.push({
        tile: landing,
        cost:
          (hill || normalEdgeCost(map, tile, landing, ctx)) + edgeLandCost(map, tile, landing, ctx),
      });
      continue;
    }

    // Bridge jump: everything strictly between `tile` and `landing` is the span it crosses.
    const spanTiles: number[] = [];
    for (let s = 1; s < steps; s++) {
      spanTiles.push(tileIndex(map, x + dx * s, y + dy * s));
    }
    const kind = spanTiles.every(
      (t) => terrainAt(map, t % map.width, Math.floor(t / map.width)) === "river",
    )
      ? ("river" as const)
      : ("water" as const);
    const type = cheapestBridgeType(kind, spanTiles.length, ctx.year);
    if (!type) continue;
    out.push({ tile: landing, cost: bridgeCost(type, kind, spanTiles.length, ctx) });
  }
  return out;
}

/** Direction slots of a search state: the 8 compass directions plus "no direction yet" (the start). */
const DIR_SLOTS = 9;

/**
 * Working memory of a search, kept between calls so that a search allocates nothing (drag previews and the bench players run
 * thousands). A search state is `tile * DIR_SLOTS + dir + 1`; an entry counts only while its stamp is the current search's, so nothing
 * carries over from one search to the next.
 */
class Scratch {
  readonly states: number;
  stamp = 0;
  readonly seen: Int32Array;
  readonly closed: Int32Array;
  readonly g: Float64Array;
  /** The state each state was reached from (-1 = the start). */
  readonly from: Int32Array;
  /** Per tile: the steps out of it, worked out once per search and not once per direction it is entered from. */
  readonly expanded: Int32Array;
  readonly stepCount: Uint8Array;
  readonly stepTile: Int32Array;
  readonly stepCost: Float64Array;
  readonly stepDir: Uint8Array;
  /** 1 = there is track on this step already. */
  readonly stepBuilt: Uint8Array;
  readonly heap = new MinHeap();

  constructor(readonly tiles: number) {
    this.states = tiles * DIR_SLOTS;
    this.seen = new Int32Array(this.states);
    this.closed = new Int32Array(this.states);
    this.g = new Float64Array(this.states);
    this.from = new Int32Array(this.states);
    this.expanded = new Int32Array(tiles);
    this.stepCount = new Uint8Array(tiles);
    this.stepTile = new Int32Array(tiles * 8);
    this.stepCost = new Float64Array(tiles * 8);
    this.stepDir = new Uint8Array(tiles * 8);
    this.stepBuilt = new Uint8Array(tiles * 8);
  }
}
let scratch: Scratch | undefined;

/** Binary min-heap of search states ordered by `f`. */
class MinHeap {
  private f: number[] = [];
  private state: number[] = [];

  get size(): number {
    return this.f.length;
  }

  clear(): void {
    this.f.length = 0;
    this.state.length = 0;
  }

  push(f: number, state: number): void {
    const fs = this.f;
    const ss = this.state;
    let i = fs.length;
    fs.push(f);
    ss.push(state);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const pf = fs[parent] as number;
      if (pf <= f) break;
      fs[i] = pf;
      ss[i] = ss[parent] as number;
      i = parent;
    }
    fs[i] = f;
    ss[i] = state;
  }

  /** Removes the state with the smallest `f` (call only when `size` > 0). */
  pop(): number {
    const fs = this.f;
    const ss = this.state;
    const top = ss[0] as number;
    const f = fs.pop() as number;
    const state = ss.pop() as number;
    const n = fs.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        let sf = f;
        if (l < n && (fs[l] as number) < sf) {
          smallest = l;
          sf = fs[l] as number;
        }
        if (r < n && (fs[r] as number) < sf) {
          smallest = r;
          sf = fs[r] as number;
        }
        if (smallest === i) break;
        fs[i] = sf;
        ss[i] = ss[smallest] as number;
        i = smallest;
      }
      fs[i] = f;
      ss[i] = state;
    }
    return top;
  }
}

function octileHeuristic(map: GameMap, a: number, b: number): number {
  const ax = a % map.width;
  const ay = Math.floor(a / map.width);
  const bx = b % map.width;
  const by = Math.floor(b / map.width);
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  const straight = Math.abs(dx - dy);
  const diag = Math.min(dx, dy);
  return (straight + diag * 1.41) * 3_000; // ~cheapest plausible per-tile cost, keeps it near-admissible
}

/** Can a new edge leaving `node` in direction `dir` connect to what is already there? */
function endAccepts(
  graph: TrackGraph,
  stationTiles: ReadonlySet<number>,
  node: number,
  dir: number,
): boolean {
  if (stationTiles.has(node)) return true;
  const legs = outwardLegs(graph, node);
  return legs.length === 0 || legs.some((leg) => legsConnect(dir, leg));
}

/**
 * Finds a build path from `start` to `goal` (both tile indices). Returns the node list (land
 * tiles only — bridges skip their spanned tiles) or null if no path was found within the search
 * bound/expansion cap.
 */
export function findBuildPath(
  map: GameMap,
  start: number,
  goal: number,
  year: number,
  options: PathfindOptions = {},
): number[] | null {
  if (start === goal) return [start];

  const padding = options.searchPadding ?? 24 * WORLD_SCALE;
  const sx = start % map.width;
  const sy = Math.floor(start / map.width);
  const gx = goal % map.width;
  const gy = Math.floor(goal / map.width);
  const minX = Math.max(0, Math.min(sx, gx) - padding);
  const maxX = Math.min(map.width - 1, Math.max(sx, gx) + padding);
  const minY = Math.max(0, Math.min(sy, gy) - padding);
  const maxY = Math.min(map.height - 1, Math.max(sy, gy) + padding);

  const ctx: CostContext = {
    year,
    buildCostMult: 1,
    ...(options.land ? { land: options.land } : {}),
  };
  const tiles = map.width * map.height;
  if (!scratch || scratch.tiles !== tiles) scratch = new Scratch(tiles);
  const w = scratch;
  const stamp = ++w.stamp;
  const { seen, closed, g, from, heap } = w;
  heap.clear();

  const startState = start * DIR_SLOTS;
  seen[startState] = stamp;
  g[startState] = 0;
  from[startState] = -1;
  const weight = options.heuristicWeight ?? 1;
  heap.push(octileHeuristic(map, start, goal) * weight, startState);

  let expansions = 0;
  let goalState = -1;

  while (heap.size > 0) {
    const current = heap.pop();
    if (closed[current] === stamp) continue; // stale heap entry, already expanded with a better g
    closed[current] = stamp;
    if (expansions++ > MAX_EXPANSIONS) break;
    const tile = Math.floor(current / DIR_SLOTS);
    const dirIn = (current % DIR_SLOTS) - 1;
    if (tile === goal) {
      goalState = current;
      break;
    }

    const x = tile % map.width;
    const y = Math.floor(tile / map.width);
    const currentG = g[current] as number;
    // Whether the step that brought the search to `current` was itself a 45° turn (i.e. not
    // straight-through) — used to detect and penalize a second consecutive turn (a zig-zag).
    const cameFrom = from[current] as number;
    const priorDir = cameFrom >= 0 ? (cameFrom % DIR_SLOTS) - 1 : -1;
    const arrivedViaTurn = dirIn >= 0 && priorDir >= 0 && directionSteps(priorDir, dirIn) === 1;

    if (w.expanded[tile] !== stamp) {
      w.expanded[tile] = stamp;
      let n = 0;
      for (const step of candidateNeighbors(map, tile, ctx, options)) {
        const nx = step.tile % map.width;
        const ny = Math.floor(step.tile / map.width);
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        w.stepTile[tile * 8 + n] = step.tile;
        w.stepCost[tile * 8 + n] = step.cost;
        w.stepDir[tile * 8 + n] = directionIndex(Math.sign(nx - x), Math.sign(ny - y));
        w.stepBuilt[tile * 8 + n] = options.respectTurns?.graph.hasEdge(tile, step.tile) ? 1 : 0;
        n++;
      }
      w.stepCount[tile] = n;
    }
    const end = tile * 8 + (w.stepCount[tile] as number);
    for (let k = tile * 8; k < end; k++) {
      const next = w.stepTile[k] as number;
      const dir = w.stepDir[k] as number;
      const turnSteps = dirIn < 0 ? 0 : directionSteps(dirIn, dir);
      if (options.respectTurns) {
        if (turnSteps > 1) continue;
        if (w.stepBuilt[k] === 0) {
          const { graph, stationTiles } = options.respectTurns;
          if (dirIn < 0 && !endAccepts(graph, stationTiles, tile, dir)) continue;
          if (next === goal && !endAccepts(graph, stationTiles, goal, (dir + 4) % 8)) continue;
        }
      }
      const turnPenalty = turnSteps * TURN_PENALTY_PER_STEP;
      const zigzagPenalty = turnSteps === 1 && arrivedViaTurn ? CONSECUTIVE_TURN_PENALTY : 0;
      const reuse = options.builtCost !== undefined && w.stepBuilt[k] === 1;
      const step = reuse ? (options.builtCost as number) : (w.stepCost[k] as number);
      const tentativeG = currentG + step + turnPenalty + zigzagPenalty;
      const nextState = next * DIR_SLOTS + dir + 1;
      if (seen[nextState] !== stamp || tentativeG < (g[nextState] as number)) {
        seen[nextState] = stamp;
        g[nextState] = tentativeG;
        from[nextState] = current;
        heap.push(tentativeG + octileHeuristic(map, next, goal) * weight, nextState);
      }
    }
  }

  if (goalState < 0) return null;

  const path: number[] = [];
  for (let at = goalState; at >= 0; at = from[at] as number) path.push(Math.floor(at / DIR_SLOTS));
  path.reverse();
  return path;
}
