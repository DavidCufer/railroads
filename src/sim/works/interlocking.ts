/**
 * Signal boxes and flyovers (Phase 114): which train movements through a junction can run at the same time, and the
 * commands that build and remove the works. Pure.
 */
import {
  INTERLOCKING_DEFS,
  SIGNAL_BOX_APPROACH_TILES,
  type InterlockingKind,
} from "../../data/works";
import { BULLDOZE_REFUND_FRACTION } from "../../data/track";
import { eraInflation } from "../../data/finance";
import { note } from "../finance/books";
import { addExpense } from "../finance/ledger";
import { costContext, type CommandResult } from "../commands";
import type { GameState } from "../state";
import { directionSteps } from "../track/graph";
import { legDirection, routesAt } from "../track/routes";
import { legsFormCrossing } from "../track/turn";
import type { NodeClaim } from "../trains/types";
import type { Interlocking } from "./types";

export function interlockingAt(state: GameState, node: number): Interlocking | undefined {
  return state.interlockings?.find((i) => i.node === node);
}

/** Angle of one lane of the leg to `n` on a circle round `node`: a double leg has its two lanes side by side (trains
 * keep right), a single leg one. `inbound` is the lane a train runs on towards the node. */
function laneAngle(state: GameState, node: number, n: number, inbound: boolean): number {
  const dir = legDirection(state.trackGraph, node, n);
  const double = state.trackGraph.getEdge(node, n)?.double === true;
  return dir + (double ? (inbound ? -0.25 : 0.25) : 0);
}

/** True if two movements (in leg, out leg) through `node` do not touch each other: no lane shared and their paths
 * across the junction do not cross. The same movement (one train following another) counts as clear. */
export function movementsClear(
  state: GameState,
  node: number,
  a: NodeClaim,
  b: NodeClaim,
): boolean {
  if (a.inNode < 0 || a.outNode < 0 || b.inNode < 0 || b.outNode < 0) return false;
  if (a.inNode === b.inNode && a.outNode === b.outNode) return true;
  const a1 = laneAngle(state, node, a.inNode, true);
  const a2 = laneAngle(state, node, a.outNode, false);
  const b1 = laneAngle(state, node, b.inNode, true);
  const b2 = laneAngle(state, node, b.outNode, false);
  if (a1 === b1 || a1 === b2 || a2 === b1 || a2 === b2) return false;
  const span = (a2 - a1 + 8) % 8;
  const between = (x: number): boolean => (x - a1 + 8) % 8 < span;
  return between(b1) === between(b2);
}

/** Which of a flyover's two straight lines the movement is on. */
function lineOf(state: GameState, node: number, c: NodeClaim): number {
  const n = c.inNode >= 0 ? c.inNode : c.outNode;
  return legDirection(state.trackGraph, node, n) % 4;
}

/** Whether the works at `node` let the two movements run at the same time. False where there are none. */
export function worksAllow(state: GameState, node: number, a: NodeClaim, b: NodeClaim): boolean {
  const works = interlockingAt(state, node);
  if (!works) return false;
  if (works.kind === "box") return movementsClear(state, node, a, b);
  if (a.inNode === b.inNode && a.outNode === b.outNode) return true;
  return lineOf(state, node, a) !== lineOf(state, node, b);
}

/** How far ahead of the nose the junction `node` is claimed, or undefined where there is no signal box. */
export function boxClaimDistance(
  state: GameState,
  node: number,
  clearance: number,
): number | undefined {
  return interlockingAt(state, node)?.kind === "box"
    ? clearance + SIGNAL_BOX_APPROACH_TILES
    : undefined;
}

/** Two straight lines crossing, with no turning between them. */
function isPlainCrossing(state: GameState, node: number): "yes" | "no" | "turns" {
  const g = state.trackGraph;
  const legs = g.neighborsOf(node);
  if (legs.length !== 4 || !legsFormCrossing(legs.map((n) => legDirection(g, node, n))))
    return "no";
  const turns = routesAt(g, node).some(
    ([a, b]) => directionSteps(legDirection(g, node, a), legDirection(g, node, b)) !== 4,
  );
  return turns ? "turns" : "yes";
}

export type InterlockingReason =
  | "not-junction"
  | "not-crossing"
  | "trains-turn-here"
  | "not-era-available"
  | "already-improved"
  | "cant-afford";

export interface InterlockingPlan {
  cost: number;
  valid: boolean;
  reason?: InterlockingReason;
}

export function computeInterlockingPlan(
  state: GameState,
  node: number,
  kind: InterlockingKind,
): InterlockingPlan {
  const def = INTERLOCKING_DEFS[kind];
  const ctx = costContext(state);
  const cost = def.cost * eraInflation(ctx.year) * ctx.buildCostMult;
  const no = (reason: InterlockingReason): InterlockingPlan => ({ cost, valid: false, reason });
  if (state.trackGraph.neighborsOf(node).length < 3 || state.stations.some((s) => s.tile === node))
    return no("not-junction");
  if (ctx.year < def.availableYear) return no("not-era-available");
  const here = interlockingAt(state, node);
  if (here && (here.kind === kind || here.kind === "flyover")) return no("already-improved");
  if (kind === "flyover") {
    const crossing = isPlainCrossing(state, node);
    if (crossing !== "yes") return no(crossing === "turns" ? "trains-turn-here" : "not-crossing");
  }
  return { cost, valid: true };
}

/** Builds a signal box or a flyover at a junction. A flyover takes the place of a signal box there. */
export function buildInterlocking(
  state: GameState,
  node: number,
  kind: InterlockingKind,
): CommandResult {
  const plan = computeInterlockingPlan(state, node, kind);
  if (!plan.valid) return { ok: false, reason: plan.reason as InterlockingReason };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };
  const list = (state.interlockings ??= []);
  const old = list.findIndex((i) => i.node === node);
  if (old >= 0) list.splice(old, 1);
  list.push({ node, kind, cost: plan.cost });
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:signal");
  return { ok: true, cost: plan.cost };
}

export function interlockingRefund(works: Interlocking): number {
  return works.cost * BULLDOZE_REFUND_FRACTION;
}

export function removeInterlocking(state: GameState, node: number): CommandResult {
  const works = interlockingAt(state, node);
  if (!works) return { ok: false, reason: "nothing-to-bulldoze" };
  // Two trains crossing on a flyover right now cannot be put on one level.
  const holders = state.trains.filter((t) => t.nodeClaims?.some((c) => c.node === node));
  if (works.kind === "flyover" && holders.length > 1)
    return { ok: false, reason: "train-on-track" };
  const refund = interlockingRefund(works);
  drop(state, works);
  state.cash += refund;
  note(state, "sold", refund);
  if (state.works && !state.works.vetoed.includes(node)) state.works.vetoed.push(node);
  return { ok: true, cost: -refund };
}

function drop(state: GameState, works: Interlocking): void {
  const list = state.interlockings as Interlocking[];
  list.splice(list.indexOf(works), 1);
  state.finance.capitalInvested -= works.cost;
}

/** After track has been removed: works whose junction is gone go with it, with their refund. */
export function pruneInterlockings(state: GameState): void {
  for (const works of [...(state.interlockings ?? [])]) {
    const legs = state.trackGraph.neighborsOf(works.node).length;
    const stands = works.kind === "box" ? legs >= 3 : isPlainCrossing(state, works.node) === "yes";
    if (stands) continue;
    const refund = interlockingRefund(works);
    state.cash += refund;
    note(state, "sold", refund);
    drop(state, works);
  }
}

/** Monthly upkeep of all signal boxes and flyovers at 1830 prices. */
export function interlockingUpkeep(state: GameState): number {
  let sum = 0;
  for (const i of state.interlockings ?? []) sum += INTERLOCKING_DEFS[i.kind].upkeepMonthly;
  return sum;
}
