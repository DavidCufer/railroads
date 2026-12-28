/**
 * Crossing / junction interlock (PLAN Phase 25A, SPEC §7.5 addendum).
 *
 * The block model keeps opposing trains off the same *block*, but a junction or crossing node
 * (degree ≥ 3, not a station) is a block boundary, so two trains from different blocks could pass
 * through it at the same time. On top of the section reservation each train therefore keeps
 * **node claims**: as its head comes within `CROSSING_CLAIM_LOOKAHEAD_TILES` of a junction node it
 * claims it (together with every further junction node that lies within one train length of it —
 * a *cluster*, claimed all-or-nothing) and releases each node once its tail is
 * `CROSSING_CLEARANCE_TILES` past. If another train holds a node of the cluster, the train brakes
 * to a stop just short of the first node and retries every tick.
 *
 * Why this cannot deadlock (see docs/PROGRESS.md): a train waiting for a cluster holds no claim
 * (the previous cluster is more than one train length + lookahead behind it, so its tail has
 * cleared it), and never claims past a train that is ahead of it on its own line. Stopped trains
 * in a station release their claims (stations are the passing places, §7.5).
 */
import {
  CROSSING_CLAIM_LOOKAHEAD_TILES,
  CROSSING_CLEARANCE_TILES,
  CAR_LENGTH_TILES,
  LOCO_LENGTH_TILES,
} from "../../data/trains";
import type { GameState } from "../state";
import { boxClaimDistance, worksAllow } from "../works/interlocking";
import { computeConflictMap, edgeCrossingKey, type ConflictMap } from "../track/conflicts";
import { edgeLengthTiles } from "./geometry";
import type { NodeClaim, Train } from "./types";

/** Physical length of `train`'s consist in tiles. */
export function trainBodyLength(train: Train): number {
  return LOCO_LENGTH_TILES + train.cars.length * CAR_LENGTH_TILES;
}

/** A node where routes cross or merge: three or more legs, and not a station (stations have their
 * own slot logic). */
export function isConflictNode(
  state: GameState,
  stationTiles: ReadonlySet<number>,
  node: number,
): boolean {
  return !stationTiles.has(node) && state.trackGraph.neighborsOf(node).length >= 3;
}

const conflictCache = new WeakMap<GameState, { version: number; map: ConflictMap }>();

/** Geometric conflict points of the current track (PLAN Phase 27 B), recomputed when `trackVersion` changes. */
export function getConflictMap(state: GameState): ConflictMap {
  const hit = conflictCache.get(state);
  if (hit && hit.version === state.trackVersion) return hit.map;
  const map = computeConflictMap(
    state.trackGraph,
    new Set(state.stations.map((s) => s.tile)),
    state.map.width,
    state.map.height,
  );
  conflictCache.set(state, { version: state.trackVersion, map });
  return map;
}

/** Whether two claims on the same node can coexist: opposing movements over the same pair of
 * legs on double track use separate lanes. */
function compatible(state: GameState, node: number, a: NodeClaim, b: NodeClaim): boolean {
  if (a.inNode < 0 || a.outNode < 0 || b.inNode < 0 || b.outNode < 0) return false;
  // Phase 114: a signal box or flyover lets movements that do not touch each other run together.
  if (state.interlockings && worksAllow(state, node, a, b)) return true;
  if (a.inNode !== b.outNode || a.outNode !== b.inNode) return false;
  // A mid-tile crossing point lies on the edge itself: opposing trains on its two lanes are apart.
  if (node >= state.map.width * state.map.height) {
    const e = state.trackGraph.getEdge(a.inNode, a.outNode);
    return !!e && e.double;
  }
  const e1 = state.trackGraph.getEdge(node, a.inNode);
  const e2 = state.trackGraph.getEdge(node, a.outNode);
  return !!e1 && !!e2 && e1.double && e2.double;
}

/** True when `front` and `back` are both on a block in the same direction and `front`'s head is further
 * along it — `back` is queued behind `front` (directly or through other trains). */
export function isAheadOnSharedBlock(front: Train, back: Train): boolean {
  for (const f of front.heldBlocks)
    for (const b of back.heldBlocks) {
      if (f.blockId !== b.blockId || f.direction !== b.direction) continue;
      const intoFront = front.distanceTraveled - f.enteredAtDistance;
      const intoBack = back.distanceTraveled - b.enteredAtDistance;
      // Both heads must already be on the block: a train that has yet to enter it is not queued
      // behind anybody (two lines merging into the block are ordered by the claims instead).
      if (intoBack >= 0 && intoFront <= f.lengthTiles && intoFront > intoBack + 1e-9) return true;
    }
  return false;
}

/** Phase 58: whether `other` is stuck, directly or through a queue of trains each behind the next, behind a train that
 * waits for `train` to take a junction. `other` then cannot reach any node before `train` does, so its claims must not
 * stall `train`: the queue is `train`'s own wait-for cycle (long trains make the queues long, a 40-car train claims
 * junctions its short leaders have yet to pass). */
function queuedBehindWaiterOf(train: Train, other: Train, all: readonly Train[]): boolean {
  // nobody (but `other` itself, which does not count) waits for `train`: no queue can lead to one who does
  if (
    !all.some(
      (t) =>
        t.crossingWait !== undefined &&
        t.id !== train.id &&
        t.id !== other.id &&
        t.crossingWait.trainIds.includes(train.id),
    )
  )
    return false;
  const seen = new Set<number>([other.id]);
  const stack = [other];
  while (stack.length > 0) {
    const back = stack.pop() as Train;
    for (const front of all) {
      if (front.id === train.id || seen.has(front.id)) continue;
      if (!isAheadOnSharedBlock(front, back)) continue;
      if (front.crossingWait?.trainIds.includes(train.id)) return true;
      seen.add(front.id);
      stack.push(front);
    }
  }
  return false;
}

/** Phase 114: whether the way the waiting train `other` wants through touches this train's claims: if the works let
 * both run at once there is nothing to be polite about. */
function waiterTouches(state: GameState, other: Train, mine: readonly NodeClaim[]): boolean {
  const node = other.crossingWait!.node;
  const claim = mine.find((c) => c.node === node);
  if (!claim) return true;
  const i = other.route.indexOf(node, other.routeIndex);
  const theirs = {
    node,
    atDistance: 0,
    inNode: i > 0 ? (other.route[i - 1] as number) : -1,
    outNode: i >= 0 ? (other.route[i + 1] ?? -1) : -1,
  };
  return !worksAllow(state, node, claim, theirs);
}

/** Hours a train waits at a junction before it checks whether it is in a wait-for cycle (Phase 109: a week; it was a month, in which a busy
 * line stood still although the check is sure of the cycle). */
export const CROSSING_PATIENCE_TICKS = 168;
/** Phase 109: hours between two such checks for a train that merely lets others go first: nobody holds the junction, so it may simply go. */
const COURTESY_CHECK_TICKS = 24;

let crossingForcedReporter: ((message: string) => void) | undefined;
/** Diagnostics hook (tests count calls; `?debug=1` may log). Never used by game logic. */
export function setCrossingForcedReporter(fn: ((message: string) => void) | undefined): void {
  crossingForcedReporter = fn;
}

export interface CrossingResult {
  /** Tiles the head may still advance before it must stop (Infinity = free). */
  limit: number;
}

/** Releases claims whose node the tail has cleared, and drops future claims that are no longer on
 * the route (re-plans). Cheap; called every tick a train moves. */
export function releaseClaims(train: Train): void {
  const claims = train.nodeClaims;
  if (!claims || claims.length === 0) return;
  const tail = train.distanceTraveled - trainBodyLength(train);
  train.nodeClaims = claims.filter((c) => {
    if (c.atDistance + (c.clearance ?? CROSSING_CLEARANCE_TILES) < tail) return false;
    if (c.atDistance > train.distanceTraveled + 1e-6) {
      return train.route.indexOf(c.node, train.routeIndex + 1) >= 0;
    }
    return true;
  });
}

/** Called once per tick for a moving train that already holds its section reservation. Claims the
 * next junction cluster if free; otherwise returns the stopping limit and records `crossingWait`.
 * `leaderHeadDist` (asked only when there is a junction to claim) is the distance from this train's nose to the nose of the nearest same-way
 * leader ahead on its line (a train that is in the way must not be overtaken for a claim). */
export function updateCrossing(
  state: GameState,
  train: Train,
  stationTiles: ReadonlySet<number>,
  endIndex: number,
  leaderHeadDist: () => number,
  breaksDeadlock: (blockers: readonly number[]) => boolean,
): CrossingResult {
  releaseClaims(train);
  const claims = (train.nodeClaims ??= []);
  const route = train.route;
  const last = Math.min(endIndex, route.length - 1);
  const length = trainBodyLength(train);
  const graph = state.trackGraph;

  // Conflict items ahead, in route order: junction nodes and mid-tile crossing points, each with its
  // distance from the nose and its geometric clearance.
  const conflicts = getConflictMap(state);
  interface Item {
    i: number;
    node: number;
    dist: number;
    clearance: number;
    inNode: number;
    outNode: number;
  }
  const conflict: Item[] = [];
  const headEdge =
    train.routeIndex + 1 < route.length
      ? graph.getEdge(route[train.routeIndex] as number, route[train.routeIndex + 1] as number)
      : undefined;
  let nodeDist = headEdge ? -train.edgeProgress * edgeLengthTiles(headEdge) : 0;
  for (let i = train.routeIndex; i <= last; i++) {
    const node = route[i] as number;
    if (i > train.routeIndex && nodeDist > CROSSING_CLAIM_LOOKAHEAD_TILES + length * 4 + 8) break;
    // Nothing to claim yet: what lies farther on matters only as part of a cluster that starts within the lookahead.
    if (conflict.length === 0 && nodeDist > CROSSING_CLAIM_LOOKAHEAD_TILES) break;
    // (`clearance` lists exactly the junction nodes: degree ≥ 3 and not a station.)
    if ((i > train.routeIndex || train.edgeProgress === 0) && conflicts.clearance.has(node))
      conflict.push({
        i,
        node,
        dist: Math.max(0, nodeDist),
        clearance: conflicts.clearance.get(node) ?? CROSSING_CLEARANCE_TILES,
        inNode: i > 0 ? (route[i - 1] as number) : -1,
        outNode: i + 1 < route.length ? (route[i + 1] as number) : -1,
      });
    if (i >= last) break;
    const e = graph.getEdge(node, route[i + 1] as number);
    if (!e) break;
    const len = edgeLengthTiles(e);
    const points =
      conflicts.crossingsOnEdge.size === 0
        ? undefined
        : conflicts.crossingsOnEdge.get(edgeCrossingKey(conflicts.mapSize, e.a, e.b));
    for (const pt of points ?? []) {
      const d = nodeDist + (node === e.a ? pt.frac : 1 - pt.frac) * len;
      if (d < -1e-9) continue; // the nose is already past it
      conflict.push({
        i,
        node: pt.id,
        dist: Math.max(0, d),
        clearance: conflicts.clearance.get(pt.id) ?? CROSSING_CLEARANCE_TILES,
        inNode: node,
        outNode: route[i + 1] as number,
      });
    }
    nodeDist += len;
  }

  const previousWait = train.crossingWait;
  delete train.crossingWait;
  let cursor = 0;
  while (cursor < conflict.length) {
    const start = cursor;
    const first = conflict[cursor] as (typeof conflict)[number];
    if (first.dist > CROSSING_CLAIM_LOOKAHEAD_TILES) break;
    // Phase 114: with a signal box the road is asked for, and held, only close to the junction.
    const near = state.interlockings && boxClaimDistance(state, first.node, first.clearance);
    if (near !== undefined && first.dist > near) break;
    // Cluster: successive junction nodes closer than a train length (+lookahead + clearance).
    const cluster = [first];
    let k = cursor + 1;
    while (k < conflict.length) {
      const prev = cluster[cluster.length - 1] as (typeof conflict)[number];
      const next = conflict[k] as (typeof conflict)[number];
      if (
        next.dist - prev.dist >
        length + CROSSING_CLAIM_LOOKAHEAD_TILES + prev.clearance + next.clearance
      )
        break;
      cluster.push(next);
      k++;
    }
    cursor = k;
    if (
      cluster.every((c) =>
        claims.some(
          (m) =>
            m.node === c.node &&
            m.atDistance >= train.distanceTraveled + c.dist - 1e-6 &&
            m.atDistance <= train.distanceTraveled + c.dist + 1e-6,
        ),
      )
    )
      continue;

    const mine: NodeClaim[] = cluster.map((c) => ({
      node: c.node,
      atDistance: train.distanceTraveled + c.dist,
      inNode: c.inNode,
      outNode: c.outNode,
      clearance: c.clearance,
    }));
    const blockers = new Set<number>();
    for (const other of state.trains) {
      if (other.id === train.id || !other.nodeClaims) continue;
      // A train stuck behind this one (this one is its leader) can never get to its nodes before
      // us, so its claims must not stall us — otherwise the two would wait for each other (e.g.
      // two trains leaving a station in the same tick, or one running back over its own tail
      // after reversing at a dead end).
      // (The claims are compared first: that is cheap, and rules out nearly every train.)
      if (
        other.nodeClaims.some((oc) =>
          mine.some((mc) => oc.node === mc.node && !compatible(state, mc.node, mc, oc)),
        ) &&
        !isAheadOnSharedBlock(train, other) &&
        !queuedBehindWaiterOf(train, other, state.trains)
      )
        blockers.add(other.id);
    }
    const stopAt = first.dist - first.clearance;
    const leaderInTheWay = leaderHeadDist() < first.dist;
    const since = previousWait?.node === first.node ? previousWait.since : state.ticks;
    const held = blockers.size > 0;
    if (!held && !leaderInTheWay) {
      // First come, first served (PLAN 28A, Bug 4): a junction that has just come free goes to the train
      // that has waited longest for it, not to whichever happens to be checked (or arrive) first —
      // otherwise a busy junction starves the trains waiting at a terminal next to it for months.
      for (const other of state.trains) {
        const w = other.crossingWait;
        if (other.id === train.id || other.status !== "moving" || !w) continue;
        if (!cluster.some((c) => c.node === w.node)) continue;
        if (w.since > since || (w.since === since && other.id > train.id)) continue;
        if (state.interlockings && !waiterTouches(state, other, mine)) continue;
        if (isAheadOnSharedBlock(train, other)) continue; // queued behind me: I cannot wait for it
        blockers.add(other.id);
      }
    }
    // Phase 109: those let go first may themselves stand in a queue that waits for this train (a double line that several branches join):
    // politeness alone would then stop them all for good.
    if (
      !held &&
      blockers.size > 0 &&
      state.ticks > since &&
      (state.ticks - since) % COURTESY_CHECK_TICKS === 0 &&
      breaksDeadlock([...blockers])
    )
      blockers.clear();
    if (blockers.size === 0 && !leaderInTheWay) {
      claims.push(...mine);
      continue;
    }
    if (stopAt < -1e-6) {
      // Already on top of the node (a junction built under the train, or no room left to brake):
      // there is no stopping any more, so take this one node (others yield to us) and treat the
      // rest of the cluster, which we can still stop short of, as a cluster of its own.
      claims.push(mine[0] as NodeClaim);
      cursor = start + 1;
      continue;
    }
    if (blockers.size > 0) {
      train.crossingWait = {
        node: first.node,
        trainIds: [...blockers],
        since,
        ...(held ? {} : { courtesy: true }),
      };
      // Safety net (should never fire; the stress test asserts it does not): if the wait has
      // dragged on and it is part of a wait-for cycle, the cycle member with the lowest id goes.
      if (
        state.ticks - since >= CROSSING_PATIENCE_TICKS &&
        blockers.size > 0 &&
        breaksDeadlock([...blockers])
      ) {
        crossingForcedReporter?.(`${train.name} forced through junction ${first.node}`);
        claims.push(...mine);
        delete train.crossingWait;
        continue;
      }
    }
    return { limit: Math.max(0, stopAt) };
  }
  return { limit: Infinity };
}
