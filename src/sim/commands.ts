/**
 * All player-triggered state changes go through here (CLAUDE.md hard rule; SPEC §12). Each
 * command validates money/terrain/era and returns `{ok: true, cost}` or `{ok: false, reason}` —
 * `reason` is a code, not user-facing text (src/sim must stay DOM/UI-free); the UI maps it to a
 * string from `ui/strings.ts` and shows it as a toast. `cost` is the cash delta applied: positive
 * when charged, negative when refunded (bulldoze).
 *
 * The `compute*Plan` functions are the pure, non-mutating halves of each command — the UI reuses
 * them to price the live drag preview (SPEC §5.2's floating cost label) without side effects.
 */
import { chooseCourseImpl, courseMult } from "./board";
import { applyTownEvent } from "./townEvents";
import type { CourseId } from "../data/board";
import { estimateRoundTripDays, evenGapDays } from "./trains/headway";
import { addRoute, registerBuildRoutes, removeRoute, snapshotLegs } from "./track/routes";
import { DIFFICULTY, LOAN_INCREMENT } from "../data/finance";
import { BULLDOZE_REFUND_FRACTION, ELECTRIFICATION_ERA, type BridgeType } from "../data/track";
import {
  STATION_IMPROVEMENTS,
  STATION_TYPE_DEFS,
  STATION_UPGRADE_ORDER,
  ENGINE_SHED_COST,
  WATER_TOWER_COST,
  type StationImprovementType,
  type StationType,
} from "../data/stations";
import {
  CIVIC_INVESTMENT_COOLDOWN_YEARS,
  CIVIC_INVESTMENT_COST_BY_TIER,
  CIVIC_INVESTMENT_POP_BOOST,
} from "../data/cities";
import { calendarFromTicks } from "./time";
import type { GameState } from "./state";
import { applyCivicInvestmentGrowth, getOrCreateCityGrowth } from "./economy/cityGrowth";
import type { City } from "./economy/types";
import {
  abandonContractImpl,
  acceptContractImpl,
  contractSubsidy,
  declineContractImpl,
} from "./contracts/progress";
import { clearNews, pushNews } from "./news";
import { directionIndex } from "./track/graph";
import { edgeWearRatio, relayCost, relayEdge, wornEdges } from "./track/condition";
import { LOCO_OVERHAUL_DAYS, RELAY_OFFER_RATIO, RETURN_TO_SERVICE_DAYS } from "../data/economy";
import { computeOverhaulPlan, mechanicalAgeYears } from "./trains/ageing";
import { findLayoutViolations, type LayoutViolation } from "./track/layout";
import { findSharpSteps } from "./track/turn";
import {
  bridgeCost,
  validBridgeTypes,
  doubleUpgradeCost,
  electrifyCost,
  evaluatePath,
  pathIsValid,
  type CostContext,
  type PathStep,
} from "./track/cost";
import { insideTunnel, planTunnels, withWholeTunnels, type TunnelSpan } from "./track/tunnels";
import type { TrackEdge } from "./track/types";
import { applyLayUp } from "./trains/layup";
import { canPlaceStationAt, stationAtTile, stationCatchmentTiles } from "./stations/placement";
import { bridgeKind, type Washout } from "./track/washout";
import { landPrices, passingLoopLandCost, stationLandCost } from "./economy/land";
import { passingLoopCost, stationCost, stationUpgradeCost } from "./stations/cost";
import { defaultStationName } from "./stations/naming";
import { collectPickups } from "./stations/pickups";
import { computeStationEconomies } from "./stations/economy";
import { destinationSets, passengerNetwork } from "./stations/destinations";
import type { Station } from "./stations/types";
import { CARGO, type CargoType } from "../data/cargo";
import {
  CONSIST_EDIT_REFUND_FRACTION,
  locomotiveById,
  SELL_REFUND_FRACTION,
  STEAM_PHASE_OUT_YEAR,
  TRADE_IN_AGE_REDUCTION_PER_YEAR,
  TRADE_IN_BASE_FRACTION,
  TRADE_IN_MIN_FRACTION,
} from "../data/trains";
import { eraInflation } from "../data/finance";
import { note, noteShare } from "./finance/books";
import { addExpense, computeCreditLimit } from "./finance/ledger";
import { issueLoan, repayPrincipal } from "./finance/credit";
import { emptyTrainProfit, recordTrainRepair } from "./trains/profit";
import { DAYS_PER_YEAR, HOURS_PER_DAY } from "./time";
import { buyRivalImpl } from "./rival/merge";
import { interlockingAt, pruneInterlockings } from "./works/interlocking";
import { applyRivalShare } from "./rival/share";
import { dropCarCargo } from "./trains/loading";
import { carPrice, carPriceOf, newCar, newCarCapacity } from "./trains/capacity";
import { tileXY } from "./trains/geometry";
import type { LoadingRule, Train, TrainCar, TrainOrder } from "./trains/types";

export type CommandReasonCode =
  | "no-path"
  | "blocked"
  | "sharpTurn"
  | "midTileCrossing"
  | "junctionOnBend"
  | "tooManyBranches"
  | "junctionsTooClose"
  | "stationBend"
  | "cant-afford"
  | "no-track-to-upgrade"
  | "no-track-to-relay"
  | "no-bridge-to-rebuild"
  | "overhaul-not-needed"
  | "not-era-available"
  | "already-improved"
  | "nothing-to-bulldoze"
  | "train-on-track"
  | "station-no-track"
  | "station-occupied"
  | "invalid-station"
  | "station-in-use"
  | "last-engine-shed"
  | "invalid-station-upgrade"
  | "invalid-station-name"
  | "no-engine-shed"
  | "invalid-locomotive"
  | "steam-phased-out"
  | "too-many-cars"
  | "invalid-consist"
  | "invalid-train"
  | "invalid-orders"
  | "not-at-station"
  | "not-laid-up"
  | "invalid-loan-amount"
  | "credit-limit-exceeded"
  | "invalid-city"
  | "city-not-connected"
  | "civic-investment-cooldown"
  | "invalid-contract"
  | "too-many-contracts"
  | "course-not-offered"
  | "rival-not-for-sale"
  | "not-junction"
  | "not-crossing"
  | "trains-turn-here"
  | "flyover-here"
  | "tunnel-here";

export type CommandResult = { ok: true; cost: number } | { ok: false; reason: CommandReasonCode };

export function costContext(state: GameState): CostContext {
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  return {
    year,
    buildCostMult: DIFFICULTY[state.difficulty].buildCostMult * courseMult(state, "building"),
    land: landPrices(state),
  };
}

function edgeDirection(state: GameState, a: number, b: number): number {
  const width = state.map.width;
  const ax = a % width;
  const ay = Math.floor(a / width);
  const bx = b % width;
  const by = Math.floor(b / width);
  return directionIndex(Math.sign(bx - ax), Math.sign(by - ay));
}

/** Land credit from goals that a bill of `land` dollars would use up (Phase 30A). */
function landGrantFor(state: GameState, land: number): number {
  return Math.min(Math.max(0, state.finance.landCredit ?? 0), land);
}

/** Uses `grant` dollars of the land credit. */
function spendLandGrant(state: GameState, grant: number): void {
  if (grant > 0) state.finance.landCredit = Math.max(0, (state.finance.landCredit ?? 0) - grant);
}

export interface BuildPlan {
  steps: PathStep[];
  /** Steps not already built — these are what will actually be charged/added. */
  toBuild: PathStep[];
  /** What the build costs in cash: construction plus `land`, less `landGrant`. */
  cost: number;
  /** Land and way-leave part of the bill (Phase 30A), shown as its own line in the build preview. */
  land: number;
  /** Part of `land` paid from the land credit of completed goals, not cash (Phase 30A). */
  landGrant: number;
  valid: boolean;
  /** New steps that would meet track at a turn sharper than 45° (PLAN Phase 18 A) — a subset of
   * `toBuild`; non-empty makes the plan invalid. */
  sharpSteps: PathStep[];
  /** Junction layout rules the build would break (PLAN Phase 27 A, `track/layout.ts`); non-empty makes the
   * plan invalid. The violation `kind` is also the refusal reason. */
  layoutViolations: LayoutViolation[];
  /** Phase 114: the tunnels the build bores (only when they were asked for). */
  tunnels: TunnelSpan[];
}

const onFlyover = (state: GameState, tile: number): boolean =>
  interlockingAt(state, tile)?.kind === "flyover";

/** Prices `path` as a Track-mode build (SPEC §5.3), without mutating state. Edges that already
 * exist are free (re-dragging over existing track is forgiving, matching `buildTrack`). */
export function computeBuildPlan(
  state: GameState,
  path: readonly number[],
  preferredBridgeType?: BridgeType,
  tunnel = false,
): BuildPlan {
  if (path.length < 2)
    return {
      steps: [],
      toBuild: [],
      cost: 0,
      land: 0,
      landGrant: 0,
      valid: false,
      sharpSteps: [],
      layoutViolations: [],
      tunnels: [],
    };
  const ctx = costContext(state);
  const steps = evaluatePath(state.map, path, ctx, preferredBridgeType);
  const tunnels = tunnel
    ? planTunnels(
        {
          map: state.map,
          graph: state.trackGraph,
          stationTiles: new Set(state.stations.map((st) => st.tile)),
          year: ctx.year,
          buildCostMult: ctx.buildCostMult,
        },
        path,
      )
    : [];
  for (const span of tunnels)
    span.steps.forEach((bore, k) => {
      const s = steps[span.from + k] as PathStep;
      const portals = (k === 0 ? 1 : 0) + (k === span.steps.length - 1 ? 1 : 0);
      // under the hill no land is bought, only the ground at the two mouths
      Object.assign(s, { cost: bore.cost, tunnel: bore.tunnel, land: (s.land * portals) / 2 });
    });
  const toBuild = steps.filter((s) => !state.trackGraph.hasEdge(s.a, s.b));
  const sharpSteps = findSharpSteps(
    state.trackGraph,
    state.map.width,
    new Set(state.stations.map((st) => st.tile)),
    toBuild,
  );
  const layoutViolations = findLayoutViolations(
    state.trackGraph,
    state.map.width,
    new Set(state.stations.map((st) => st.tile)),
    toBuild,
  );
  const valid =
    pathIsValid(steps) &&
    sharpSteps.length === 0 &&
    layoutViolations.length === 0 &&
    !toBuild.some((s) => onFlyover(state, s.a) || onFlyover(state, s.b)) &&
    !toBuild.some((s) => inTunnel(state, s));
  const land = toBuild.reduce((sum, s) => sum + s.land, 0);
  const landGrant = landGrantFor(state, land);
  const cost = toBuild.reduce((sum, s) => sum + s.cost, 0) + land - landGrant;
  return { steps, toBuild, cost, land, landGrant, valid, sharpSteps, layoutViolations, tunnels };
}

/** A new step that would join, cross or meet a tunnel underground. */
const inTunnel = (state: GameState, s: PathStep): boolean =>
  insideTunnel(state.trackGraph, s.a) || insideTunnel(state.trackGraph, s.b);

export interface UpgradePlan {
  edges: TrackEdge[];
  cost: number;
  /** False if any step of the path has no existing single track to upgrade. */
  valid: boolean;
}

/** Prices `path` as a Double-mode upgrade, without mutating state. */
export function computeUpgradePlan(state: GameState, path: readonly number[]): UpgradePlan {
  if (path.length < 2) return { edges: [], cost: 0, valid: false };
  const edges: TrackEdge[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i] as number;
    const b = path[i + 1] as number;
    const edge = state.trackGraph.getEdge(a, b);
    if (!edge) return { edges: [], cost: 0, valid: false };
    if (!edge.double) edges.push(edge);
  }
  const all = withWholeTunnels(state.trackGraph, edges).filter((e) => !e.double);
  const cost = all.reduce((sum, e) => sum + doubleUpgradeCost(e), 0);
  return { edges: all, cost, valid: true };
}

export interface BulldozePlan {
  /** Exactly the edges the drag removes (Phase 28B, Bug 5): those the path runs along. */
  edges: TrackEdge[];
  /** Stations left with no track at all once `edges` are gone — removed with it. */
  stations: Station[];
  refund: number;
  valid: boolean;
}

/** Prices `path` (the tiles a bulldoze drag ran along the existing track) as a Bulldoze-mode removal,
 * without mutating state. An edge is removed only when the path runs along it: its two tiles are
 * consecutive in `path` (ordinary edges) or both on `path` (a bridge, whose spanned tiles aren't graph
 * nodes). Edges merely meeting the path at a junction stay — dragging a one-tile stub beside a station
 * no longer takes the main line with it (PLAYTEST-1 Bug 5). */
export function computeBulldozePlan(state: GameState, path: readonly number[]): BulldozePlan {
  const none: BulldozePlan = { edges: [], stations: [], refund: 0, valid: false };
  if (path.length < 2) return none;
  const width = state.map.width;
  const indexOf = new Map<number, number>();
  path.forEach((tile, i) => indexOf.set(tile, i));
  const seen = new Set<string>();
  const run: TrackEdge[] = [];
  path.forEach((tile, i) => {
    for (const n of state.trackGraph.neighborsOf(tile)) {
      const j = indexOf.get(n);
      if (j === undefined) continue;
      const adjacent =
        Math.abs((tile % width) - (n % width)) <= 1 &&
        Math.abs(Math.floor(tile / width) - Math.floor(n / width)) <= 1;
      if (adjacent && Math.abs(i - j) !== 1) continue;
      const edge = state.trackGraph.getEdge(tile, n);
      if (!edge) continue;
      const key = `${edge.a}|${edge.b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      run.push(edge);
    }
  });
  if (run.length === 0) return none;
  const edges = withWholeTunnels(state.trackGraph, run);
  const removedAt = new Map<number, number>();
  for (const e of edges) {
    removedAt.set(e.a, (removedAt.get(e.a) ?? 0) + 1);
    removedAt.set(e.b, (removedAt.get(e.b) ?? 0) + 1);
  }
  const stations = state.stations.filter(
    (st) =>
      (removedAt.get(st.tile) ?? 0) > 0 &&
      removedAt.get(st.tile) === state.trackGraph.edgesAt(st.tile).length,
  );
  const refund =
    edges.reduce((sum, e) => sum + e.cost * BULLDOZE_REFUND_FRACTION, 0) +
    stations.reduce((sum, st) => sum + stationRefund(state, st), 0);
  return { edges, stations, refund, valid: true };
}

/** What removing `station` pays back: a fraction of its current build price (improvements are lost). */
export function stationRefund(state: GameState, station: Station): number {
  const price = station.passingLoop
    ? passingLoopCost(costContext(state))
    : stationCost(station.type, costContext(state));
  return price * BULLDOZE_REFUND_FRACTION;
}

/** Why `station` can't be removed right now, or null: trains still stop there, or it is the last Engine Shed. */
export function stationRemovalBlocker(
  state: GameState,
  station: Station,
): { reason: "station-in-use" | "last-engine-shed"; trainNames: string[] } | null {
  const users = state.trains.filter((t) => t.orders.some((o) => o.stationId === station.id));
  if (users.length > 0) return { reason: "station-in-use", trainNames: users.map((t) => t.name) };
  if (station.hasEngineShed && state.stations.filter((s) => s.hasEngineShed).length <= 1) {
    return { reason: "last-engine-shed", trainNames: [] };
  }
  return null;
}

function dropStation(state: GameState, station: Station): void {
  state.stations.splice(state.stations.indexOf(station), 1);
  state.stationEconomy.delete(station.id);
  state.stationCargo.delete(station.id);
  state.stationTransfer.delete(station.id);
}

/** Builds plain single track along `path` (a sequence of ≥2 tile indices, as produced by
 * track/pathfind.ts). Edges that already exist are skipped (free, not an error) so re-dragging
 * over existing track is forgiving. */
export function buildTrack(
  state: GameState,
  path: readonly number[],
  preferredBridgeType?: BridgeType,
  tunnel = false,
): CommandResult {
  if (path.length < 2) return { ok: false, reason: "no-path" };
  const plan = computeBuildPlan(state, path, preferredBridgeType, tunnel);
  if (plan.sharpSteps.length > 0) return { ok: false, reason: "sharpTurn" };
  if (plan.layoutViolations.length > 0)
    return { ok: false, reason: (plan.layoutViolations[0] as LayoutViolation).kind };
  if (plan.toBuild.some((s) => onFlyover(state, s.a) || onFlyover(state, s.b)))
    return { ok: false, reason: "flyover-here" };
  if (plan.toBuild.some((s) => inTunnel(state, s))) return { ok: false, reason: "tunnel-here" };
  if (!plan.valid) return { ok: false, reason: "blocked" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  const routeSnapshot = snapshotLegs(
    state.trackGraph,
    plan.toBuild.flatMap((s) => [s.a, s.b]),
  );
  for (const step of plan.toBuild) {
    const a = Math.min(step.a, step.b);
    const b = Math.max(step.a, step.b);
    const edge: TrackEdge = {
      a,
      b,
      direction: edgeDirection(state, a, b),
      double: false,
      electrified: false,
      bridge: step.bridge,
      bridgeSpan: step.bridgeSpan,
      cost: step.cost,
      laid: costContext(state).year,
      ...(step.tunnel ? { tunnel: step.tunnel } : {}),
    };
    state.trackGraph.addEdge(edge);
  }
  registerBuildRoutes(state.trackGraph, routeSnapshot, path);
  // a bridge the player rebuilds by hand across a washout gap closes that gap
  if (state.washouts.length > 0)
    state.washouts = state.washouts.filter((w) => !state.trackGraph.hasEdge(w.a, w.b));
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  state.finance.landSpent = (state.finance.landSpent ?? 0) + plan.land;
  spendLandGrant(state, plan.landGrant);
  addExpense(state, "construction", plan.cost, "b:track");
  noteShare(state, "b:track", "b:land", plan.land - plan.landGrant);
  noteShare(
    state,
    "b:track",
    "b:tunnel",
    plan.toBuild.reduce((sum, s) => sum + (s.tunnel ? s.cost : 0), 0),
  );
  if (plan.toBuild.length > 0) state.trackVersion++;
  // Phase 45: a town that wants a connection refunds its share of the track built towards it
  const subsidy = contractSubsidy(state, plan.toBuild, plan.cost);
  return { ok: true, cost: plan.cost - subsidy };
}

/** Turns the route between two legs of a junction on or off (Track mode, tap a node): e.g. a crossing gets a slip,
 * or loses one. Legs are the neighbour tiles of `node`; a route must respect the ≤45° rule. */
export function setNodeRoute(
  state: GameState,
  node: number,
  legA: number,
  legB: number,
  enabled: boolean,
): CommandResult {
  const g = state.trackGraph;
  if (!g.hasEdge(node, legA) || !g.hasEdge(node, legB) || legA === legB)
    return { ok: false, reason: "no-path" };
  if (enabled && onFlyover(state, node)) return { ok: false, reason: "flyover-here" };
  if (enabled) {
    if (!addRoute(g, node, legA, legB)) return { ok: false, reason: "sharpTurn" };
  } else removeRoute(g, node, legA, legB);
  state.trackVersion++;
  return { ok: true, cost: 0 };
}

/** Upgrades existing single track along `path` to double (Double mode drag, SPEC §5.2/§5.3).
 * Edges already double are skipped (free, not an error). */
export function upgradeTrack(state: GameState, path: readonly number[]): CommandResult {
  if (path.length < 2) return { ok: false, reason: "no-path" };
  const plan = computeUpgradePlan(state, path);
  if (!plan.valid) return { ok: false, reason: "no-track-to-upgrade" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  for (const edge of plan.edges) {
    edge.cost += doubleUpgradeCost(edge);
    edge.double = true;
  }
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:track");
  if (plan.edges.length > 0) state.trackVersion++;
  return { ok: true, cost: plan.cost };
}

export interface RebuildOption {
  type: BridgeType;
  /** Cash price of rebuilding in this material, including double track / catenary the lost bridge carried. */
  cost: number;
  /** Wooden bridges can wash out again (1 % a year); stone and steel never do. */
  washable: boolean;
}

export interface RebuildBridgePlan {
  washout: Washout | undefined;
  /** Every legal material for this crossing and year, cheapest first. */
  options: RebuildOption[];
  valid: boolean;
}

function rebuiltEdge(state: GameState, w: Washout, type: BridgeType): TrackEdge {
  const ctx = costContext(state);
  const edge: TrackEdge = {
    a: w.a,
    b: w.b,
    direction: w.direction,
    double: false,
    electrified: false,
    bridge: type,
    bridgeSpan: [...w.span],
    cost: bridgeCost(type, w.kind, w.span.length, ctx),
    laid: ctx.year,
  };
  if (w.double) {
    edge.cost += doubleUpgradeCost(edge);
    edge.double = true;
  }
  return edge;
}

/** Prices rebuilding the washed-out bridge `washoutId` in each material the era and the span allow (Phase 30A). */
export function computeRebuildBridgePlan(state: GameState, washoutId: number): RebuildBridgePlan {
  const washout = state.washouts.find((w) => w.id === washoutId);
  if (!washout) return { washout, options: [], valid: false };
  const ctx = costContext(state);
  const options = validBridgeTypes(washout.kind, washout.span.length, ctx.year).map((type) => {
    const edge = rebuiltEdge(state, washout, type);
    const catenary = washout.electrified ? electrifyCost(edge, ctx) : 0;
    return { type, cost: edge.cost + catenary, washable: type === "wood" };
  });
  return { washout, options, valid: options.length > 0 };
}

/** Rebuilds a washed-out bridge in `type` (default: the cheapest legal one): the line is whole again and the marker goes. */
export function rebuildBridge(
  state: GameState,
  washoutId: number,
  type?: BridgeType,
): CommandResult {
  const plan = computeRebuildBridgePlan(state, washoutId);
  if (!plan.washout || !plan.valid) return { ok: false, reason: "no-bridge-to-rebuild" };
  const option = type ? plan.options.find((o) => o.type === type) : plan.options[0];
  if (!option) return { ok: false, reason: "not-era-available" };
  if (option.cost > state.cash) return { ok: false, reason: "cant-afford" };
  const edge = rebuiltEdge(state, plan.washout, option.type);
  if (plan.washout.electrified) edge.electrified = true;
  // the junction routes through the bridge's end nodes were dropped when it went: give the new leg its routes back
  const routeSnapshot = snapshotLegs(state.trackGraph, [edge.a, edge.b]);
  state.trackGraph.addEdge(edge);
  registerBuildRoutes(state.trackGraph, routeSnapshot, [edge.a, edge.b]);
  state.washouts = state.washouts.filter((w) => w.id !== washoutId);
  state.cash -= option.cost;
  state.finance.capitalInvested += option.cost;
  addExpense(state, "construction", option.cost, "b:track");
  state.trackVersion++;
  return { ok: true, cost: option.cost };
}

export interface UpgradeBridgePlan {
  edge: TrackEdge | undefined;
  /** Stone and steel prices this crossing and year allow, cheapest first. */
  options: RebuildOption[];
  valid: boolean;
}

/** Prices replacing the standing wooden bridge `a`-`b` in a heavier material (Phase 41). */
export function computeUpgradeBridgePlan(
  state: GameState,
  a: number,
  b: number,
): UpgradeBridgePlan {
  const edge = state.trackGraph.getEdge(a, b);
  if (!edge || edge.bridge !== "wood") return { edge, options: [], valid: false };
  const ctx = costContext(state);
  const kind = bridgeKind(state, edge);
  const options = validBridgeTypes(kind, edge.bridgeSpan.length, ctx.year)
    .filter((type) => type !== "wood")
    .map((type) => {
      const single = bridgeCost(type, kind, edge.bridgeSpan.length, ctx);
      const cost = edge.double
        ? single + doubleUpgradeCost({ cost: single, bridge: type })
        : single;
      return { type, cost, washable: false };
    });
  return { edge, options, valid: options.length > 0 };
}

/** Replaces a standing wooden bridge with stone or steel (default: the cheapest): heavy engines can cross it and it never
 * washes out. The old timber is scrapped; the new bridge is paid in full. */
export function upgradeBridge(
  state: GameState,
  a: number,
  b: number,
  type?: BridgeType,
): CommandResult {
  const plan = computeUpgradeBridgePlan(state, a, b);
  if (!plan.edge || !plan.valid) return { ok: false, reason: "no-bridge-to-rebuild" };
  const option = type ? plan.options.find((o) => o.type === type) : plan.options[0];
  if (!option) return { ok: false, reason: "not-era-available" };
  if (option.cost > state.cash) return { ok: false, reason: "cant-afford" };
  plan.edge.bridge = option.type;
  plan.edge.cost += option.cost;
  state.cash -= option.cost;
  state.finance.capitalInvested += option.cost;
  addExpense(state, "construction", option.cost, "b:track");
  state.trackVersion++;
  return { ok: true, cost: option.cost };
}

export interface RelayPlan {
  edges: TrackEdge[];
  cost: number;
  valid: boolean;
}

/** Prices relaying the worn track along `path` (every edge of the path at or above the offer threshold); with no
 * path, all worn track on the map. Without mutating state. */
export function computeRelayPlan(state: GameState, path?: readonly number[]): RelayPlan {
  const edges: TrackEdge[] = [];
  if (path) {
    for (let i = 0; i + 1 < path.length; i++) {
      const edge = state.trackGraph.getEdge(path[i] as number, path[i + 1] as number);
      if (edge && edgeWearRatio(state, edge) >= RELAY_OFFER_RATIO) edges.push(edge);
    }
  } else {
    for (const w of wornEdges(state)) edges.push(w.edge);
  }
  const cost = edges.reduce((sum, e) => sum + relayCost(state, e), 0);
  return { edges, cost, valid: edges.length > 0 };
}

/** Relays worn track (Phase 30A): new rail and sleepers of the current year's quality, at the renewal share of the
 * wear they took. Along `path`, or everywhere that needs it. The cost is track wear in the ledger. */
export function relayTrack(state: GameState, path?: readonly number[]): CommandResult {
  const plan = computeRelayPlan(state, path);
  if (!plan.valid) return { ok: false, reason: "no-track-to-relay" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };
  const year = costContext(state).year;
  for (const edge of plan.edges) relayEdge(edge, year);
  state.cash -= plan.cost;
  addExpense(state, "trackWear", plan.cost, "relay");
  return { ok: true, cost: plan.cost };
}

export interface ElectrifyPlan {
  edges: TrackEdge[];
  cost: number;
  valid: boolean;
}

/** Prices `path` as an Electrify-mode upgrade (SPEC §5.2/§5.3: drag along existing single or double
 * track), without mutating state. Era-gated from `ELECTRIFICATION_ERA` (1905). */
export function computeElectrifyPlan(state: GameState, path: readonly number[]): ElectrifyPlan {
  if (path.length < 2) return { edges: [], cost: 0, valid: false };
  const ctx = costContext(state);
  if (ctx.year < ELECTRIFICATION_ERA) return { edges: [], cost: 0, valid: false };
  const edges: TrackEdge[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i] as number;
    const b = path[i + 1] as number;
    const edge = state.trackGraph.getEdge(a, b);
    if (!edge) return { edges: [], cost: 0, valid: false };
    if (!edge.electrified) edges.push(edge);
  }
  const all = withWholeTunnels(state.trackGraph, edges).filter((e) => !e.electrified);
  const cost = all.reduce((sum, e) => sum + electrifyCost(e, ctx), 0);
  return { edges: all, cost, valid: true };
}

/** Electrifies existing track along `path` (Electrify mode drag). Edges already electrified are
 * skipped (free, not an error), matching Double mode's re-drag behavior. */
export function electrifyTrack(state: GameState, path: readonly number[]): CommandResult {
  if (path.length < 2) return { ok: false, reason: "no-path" };
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (year < ELECTRIFICATION_ERA) return { ok: false, reason: "not-era-available" };
  const plan = computeElectrifyPlan(state, path);
  if (!plan.valid) return { ok: false, reason: "no-track-to-upgrade" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  for (const edge of plan.edges) edge.electrified = true;
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:track");
  // Electrified-ness gates electric-loco routing (src/sim/trains/route.ts) — bump so any train
  // already routed (or parked `noRoute`) recomputes against the newly electrified edges.
  if (plan.edges.length > 0) state.trackVersion++;
  return { ok: true, cost: plan.cost };
}

/** The first train whose remaining route (the edge it is on and every edge ahead) runs over `edge` (PLAYTEST-3 B1). */
function trainUsingEdge(state: GameState, edge: TrackEdge): Train | undefined {
  return state.trains.find((t) => {
    for (let i = t.routeIndex; i + 1 < t.route.length; i++) {
      const a = t.route[i] as number;
      const b = t.route[i + 1] as number;
      if ((a === edge.a && b === edge.b) || (a === edge.b && b === edge.a)) return true;
    }
    return false;
  });
}

/** Removes the track the drag ran along, refunding 25% of each edge's recorded build cost (SPEC §5.2),
 * plus any station left with no track (refused while trains stop there — see `stationRemovalBlocker`). */
export function bulldoze(state: GameState, path: readonly number[]): CommandResult {
  if (path.length < 2) return { ok: false, reason: "no-path" };
  const plan = computeBulldozePlan(state, path);
  if (!plan.valid) return { ok: false, reason: "nothing-to-bulldoze" };
  for (const station of plan.stations) {
    const blocker = stationRemovalBlocker(state, station);
    if (blocker) return { ok: false, reason: blocker.reason };
  }
  if (plan.edges.some((e) => trainUsingEdge(state, e)))
    return { ok: false, reason: "train-on-track" };

  for (const edge of plan.edges) state.trackGraph.removeEdge(edge.a, edge.b);
  for (const station of plan.stations) dropStation(state, station);
  pruneInterlockings(state);
  state.cash += plan.refund;
  note(state, "sold", plan.refund);
  state.finance.capitalInvested -= plan.edges.reduce((sum, e) => sum + e.cost, 0);
  state.trackVersion++;
  if (plan.stations.length > 0) refreshStationEconomy(state);
  return { ok: true, cost: -plan.refund };
}

/** Removes a station (Bulldoze tool, tap a station) and refunds part of its price; the track stays. */
export function removeStation(state: GameState, stationId: number): CommandResult {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-station" };
  const blocker = stationRemovalBlocker(state, station);
  if (blocker) return { ok: false, reason: blocker.reason };
  const refund = stationRefund(state, station);
  dropStation(state, station);
  state.cash += refund;
  // Phase 114: the works department does not put back a loop the player took up.
  if (station.passingLoop) state.works?.vetoed.push(station.tile);
  note(state, "sold", refund);
  state.trackVersion++; // the station no longer splits its block
  refreshStationEconomy(state);
  return { ok: true, cost: -refund };
}

/**
 * Demolishes a station from its panel (PLAN Phase 29 B): unlike the Bulldoze tap it does not refuse while trains
 * stop there — every such stop is taken out of the trains' orders (a train left with fewer than two stops shows up
 * in the stuck indicator), cargo waiting at the station is lost, the track stays and part of the price is refunded.
 * Refused only for the last Engine Shed.
 */
export function demolishStation(state: GameState, stationId: number): CommandResult {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-station" };
  if (station.hasEngineShed && state.stations.filter((s) => s.hasEngineShed).length <= 1)
    return { ok: false, reason: "last-engine-shed" };
  let affected = 0;
  const stranded: number[] = [];
  for (const train of state.trains) {
    const removedHere = (i: number): boolean => train.orders[i]?.stationId === stationId;
    const touched = train.orders.some((o) => o.stationId === stationId);
    if (touched) {
      affected++;
      let index = train.currentOrderIndex;
      for (let i = 0; i < train.currentOrderIndex; i++) if (removedHere(i)) index--;
      train.orders = train.orders.filter((o) => o.stationId !== stationId);
      train.currentOrderIndex = train.orders.length > 0 ? index % train.orders.length : 0;
      if (train.orders.length < 2) stranded.push(train.id);
    }
    const atDemolished =
      train.inYardOf === stationId || train.route[train.routeIndex] === station.tile;
    if (train.inYardOf === stationId) {
      delete train.inYardOf;
      delete train.yardSince;
    }
    if (train.waitingForStationId === stationId) delete train.waitingForStationId;
    if (train.sectionTargetStationId === stationId) delete train.sectionTargetStationId;
    if (train.noRouteReportedStationId === stationId) delete train.noRouteReportedStationId;
    if (train.waitingOn?.stationId === stationId) delete train.waitingOn;
    // A train standing at (loading in) the station leaves for its next stop from the same tile.
    if (atDemolished && train.status === "loading") {
      train.route = [train.route[train.routeIndex] as number];
      train.routeIndex = 0;
      train.edgeProgress = 0;
      train.status = "moving";
      train.waitTicks = 0;
      train.loadTicksLeft = -1;
      train.loadExtraWaitDays = 0;
      delete train.headwayHold;
      delete train.headwayWaitTicks;
    }
  }
  const refund = stationRefund(state, station);
  pushNews(state, {
    kind: "stationDemolished",
    name: station.name,
    trains: affected,
  });
  for (const trainId of stranded) pushNews(state, { kind: "fewStops", trainId });
  dropStation(state, station);
  state.cash += refund;
  note(state, "sold", refund);
  state.trackVersion++;
  refreshStationEconomy(state);
  return { ok: true, cost: -refund };
}

// --- Stations (SPEC §6.1, §6.3) --------------------------------------------------------------

/** Recomputes every station's cached supply/acceptance (SPEC §6.3) — call after any command that
 * changes `state.stations` (a new station or overlapping catchment changes what each one draws). */
export function refreshStationEconomy(state: GameState): void {
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  state.stationEconomy = computeStationEconomies(
    state.map,
    state.cities,
    state.industries,
    state.stations,
    year,
    state.industryEconomy,
    destinationSets(state.trains),
    passengerNetwork(state),
    collectPickups(state),
  );
  applyTownEvent(state);
  applyRivalShare(state);
}

export interface StationBuildPlan {
  /** What the station costs in cash: building plus `land`, less `landGrant`. */
  cost: number;
  /** Land part of the bill (Phase 30A). */
  land: number;
  /** Part of `land` covered by goal land credit. */
  landGrant: number;
  /** False if the tile can't take a station at all (wrong track shape or already occupied) —
   * distinct from affordability, which the UI checks separately against `cost`. */
  valid: boolean;
}

/** Prices building a `type` station at `tile`, without mutating state. */
export function computeStationBuildPlan(
  state: GameState,
  tile: number,
  type: StationType,
): StationBuildPlan {
  const valid =
    canPlaceStationAt(state.map, state.trackGraph, tile) && !stationAtTile(state.stations, tile);
  const land = stationLandCost(landPrices(state), type, tile);
  const landGrant = landGrantFor(state, land);
  return { cost: stationCost(type, costContext(state)) + land - landGrant, land, landGrant, valid };
}

/** Builds a `type` station at `tile` (SPEC §6.1: on a straight/diagonal through-track tile or a
 * dead-end, one per tile). Name defaults per SPEC §6.1; the first station built ever gets a free
 * Engine Shed (SPEC §6.2, flag only — Phase 6 reads it to gate where trains can be bought). */
export function buildStation(state: GameState, tile: number, type: StationType): CommandResult {
  if (stationAtTile(state.stations, tile)) return { ok: false, reason: "station-occupied" };
  if (!canPlaceStationAt(state.map, state.trackGraph, tile)) {
    return { ok: false, reason: "station-no-track" };
  }
  const land = stationLandCost(landPrices(state), type, tile);
  const landGrant = landGrantFor(state, land);
  const cost = stationCost(type, costContext(state)) + land - landGrant;
  if (cost > state.cash) return { ok: false, reason: "cant-afford" };

  const existingNames = new Set(state.stations.map((s) => s.name));
  const name = defaultStationName(
    state.map,
    state.trackGraph,
    state.cities,
    state.industries,
    tile,
    type,
    existingNames,
  );
  const station: Station = {
    id: state.nextStationId++,
    tile,
    type,
    name,
    hasEngineShed: state.stations.length === 0,
    hasWaterTower: false,
    improvements: [],
  };
  state.stations.push(station);
  state.cash -= cost;
  state.finance.capitalInvested += cost;
  state.finance.landSpent = (state.finance.landSpent ?? 0) + land;
  spendLandGrant(state, landGrant);
  addExpense(state, "construction", cost, "b:station");
  noteShare(state, "b:station", "b:land", land - landGrant);
  state.trackVersion++; // a station is a block boundary (SPEC §7.5) — splits whatever block it sits in
  refreshStationEconomy(state);
  return { ok: true, cost };
}

/** Prices a passing loop at `tile` (a plain single-track tile between two other tiles, not a station), without
 * mutating state. `valid` is false on a double track, a bridge, a junction, a bend, a dead end or a station. */
export function computePassingLoopPlan(state: GameState, tile: number): StationBuildPlan {
  const edges = state.trackGraph.edgesAt(tile);
  const straight =
    edges.length === 2 &&
    canPlaceStationAt(state.map, state.trackGraph, tile) &&
    !stationAtTile(state.stations, tile);
  // Phase 55: a loop on double track is a refuge where a fast train overtakes a slow one.
  const plain = edges.every((e) => !e.bridge);
  const land = passingLoopLandCost(landPrices(state), tile);
  const landGrant = landGrantFor(state, land);
  return {
    cost: passingLoopCost(costContext(state)) + land - landGrant,
    land,
    landGrant,
    valid: straight && plain,
  };
}

/** Builds a passing loop at `tile` (Phase 30A, PLAYTEST-2 Top 10 #6): the cheap way to let trains meet on a single
 * line. Trains reserve the line from loop to loop instead of end to end (SPEC §7.5), so opposing trains can wait
 * in the loop instead of at the far terminal. */
export function buildPassingLoop(state: GameState, tile: number): CommandResult {
  const plan = computePassingLoopPlan(state, tile);
  if (!plan.valid) {
    return {
      ok: false,
      reason: stationAtTile(state.stations, tile) ? "station-occupied" : "station-no-track",
    };
  }
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };
  const station: Station = {
    id: state.nextStationId++,
    tile,
    type: "depot",
    name: defaultLoopName(state),
    hasEngineShed: false,
    hasWaterTower: false,
    improvements: [],
    passingLoop: true,
  };
  state.stations.push(station);
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  state.finance.landSpent = (state.finance.landSpent ?? 0) + plan.land;
  spendLandGrant(state, plan.landGrant);
  addExpense(state, "construction", plan.cost, "b:signal");
  noteShare(state, "b:signal", "b:land", plan.land - plan.landGrant);
  state.trackVersion++;
  refreshStationEconomy(state);
  return { ok: true, cost: plan.cost };
}

function defaultLoopName(state: GameState): string {
  const n = state.stations.filter((s) => s.passingLoop).length + 1;
  return `Passing loop ${n}`;
}

export interface StationUpgradePlan {
  /** Building difference plus `land` for the bigger footprint, less `landGrant`, in cash. */
  cost: number;
  /** Extra land part of the bill (Phase 30A). */
  land: number;
  landGrant: number;
  valid: boolean;
}

/** Prices upgrading `stationId` to `type` (must be strictly above its current type in
 * Depot→Station→Terminal order), without mutating state. */
export function computeStationUpgradePlan(
  state: GameState,
  stationId: number,
  type: StationType,
): StationUpgradePlan {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { cost: 0, land: 0, landGrant: 0, valid: false };
  if (station.passingLoop) return { cost: 0, land: 0, landGrant: 0, valid: false };
  if (STATION_UPGRADE_ORDER.indexOf(type) <= STATION_UPGRADE_ORDER.indexOf(station.type)) {
    return { cost: 0, land: 0, landGrant: 0, valid: false };
  }
  const prices = landPrices(state);
  const land =
    stationLandCost(prices, type, station.tile) -
    stationLandCost(prices, station.type, station.tile);
  const landGrant = landGrantFor(state, land);
  return {
    cost: stationUpgradeCost(station.type, type, costContext(state)) + land - landGrant,
    land,
    landGrant,
    valid: true,
  };
}

/** Upgrades `stationId` in place to `type`, paying the difference (SPEC §6.1). */
export function upgradeStation(
  state: GameState,
  stationId: number,
  type: StationType,
): CommandResult {
  const plan = computeStationUpgradePlan(state, stationId, type);
  if (!plan.valid) return { ok: false, reason: "invalid-station-upgrade" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  const station = state.stations.find((s) => s.id === stationId) as Station;
  station.type = type;
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  state.finance.landSpent = (state.finance.landSpent ?? 0) + plan.land;
  spendLandGrant(state, plan.landGrant);
  addExpense(state, "construction", plan.cost, "b:station");
  noteShare(state, "b:station", "b:land", plan.land - plan.landGrant);
  refreshStationEconomy(state);
  return { ok: true, cost: plan.cost };
}

/** Renames a station (SPEC §6.1's default name is just that — a default). Free, always succeeds
 * unless the trimmed name is empty. */
export function renameStation(state: GameState, stationId: number, name: string): CommandResult {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, reason: "invalid-station-name" };
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-station-name" };
  station.name = trimmed;
  return { ok: true, cost: 0 };
}

/** Prices building a Water Tower at `stationId` (SPEC §6.2), without mutating state. */
export function computeWaterTowerPlan(
  state: GameState,
  stationId: number,
): { cost: number; valid: boolean } {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station || station.passingLoop || station.hasWaterTower) return { cost: 0, valid: false };
  return { cost: WATER_TOWER_COST * eraInflation(costContext(state).year), valid: true };
}

/** Builds a Water Tower at `stationId` (SPEC §6.2: refills steam locomotives stopping here). */
export function buildWaterTower(state: GameState, stationId: number): CommandResult {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-station-name" };
  if (station.hasWaterTower) return { ok: false, reason: "already-improved" };
  const plan = computeWaterTowerPlan(state, stationId);
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  station.hasWaterTower = true;
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:station");
  return { ok: true, cost: plan.cost };
}

/** Prices building an Engine Shed at `stationId` (SPEC §6.2), without mutating state. */
export function computeEngineShedPlan(
  state: GameState,
  stationId: number,
): { cost: number; valid: boolean } {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station || station.passingLoop || station.hasEngineShed) return { cost: 0, valid: false };
  const ctx = costContext(state);
  return { cost: ENGINE_SHED_COST * eraInflation(ctx.year) * ctx.buildCostMult, valid: true };
}

/** Builds an Engine Shed at `stationId` (PLAN Phase 28A): trains can be bought and serviced there, and repair
 * crews dispatch from the nearest shed. */
export function buildEngineShed(state: GameState, stationId: number): CommandResult {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-station-name" };
  if (station.hasEngineShed) return { ok: false, reason: "already-improved" };
  const plan = computeEngineShedPlan(state, stationId);
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  station.hasEngineShed = true;
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:station");
  return { ok: true, cost: plan.cost };
}

export interface ImprovementBuildPlan {
  cost: number;
  valid: boolean;
}

/** Prices building `type` at `stationId` (SPEC §6.2's remaining improvement roster: Post Office,
 * Hotel, Warehouse, Cold Storage, Freight Yard, Livestock Pens — Engine Shed/Water Tower keep their
 * own bespoke commands above), without mutating state. */
export function computeImprovementPlan(
  state: GameState,
  stationId: number,
  type: StationImprovementType,
): ImprovementBuildPlan {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station || station.passingLoop || station.improvements.includes(type)) {
    return { cost: 0, valid: false };
  }
  const def = STATION_IMPROVEMENTS[type];
  const year = costContext(state).year;
  if (def.availableYear !== undefined && year < def.availableYear) {
    return { cost: 0, valid: false };
  }
  return { cost: def.cost * eraInflation(year), valid: true };
}

/** Builds improvement `type` at `stationId`, once per station (SPEC §6.2). */
export function buildImprovement(
  state: GameState,
  stationId: number,
  type: StationImprovementType,
): CommandResult {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-station-name" };
  if (station.improvements.includes(type)) return { ok: false, reason: "already-improved" };
  const plan = computeImprovementPlan(state, stationId, type);
  if (!plan.valid) return { ok: false, reason: "not-era-available" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  station.improvements.push(type);
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:station");
  // Post Office changes this station's mail supply figure (SPEC §6.2) — refresh so it's reflected
  // before tomorrow's cargo accrual reads it.
  refreshStationEconomy(state);
  return { ok: true, cost: plan.cost };
}

// --- Cities (SPEC §8.3) -------------------------------------------------------------------------

/** A city counts as "connected by rail" (SPEC §8.3's Civic Investment gate) once some built
 * station's catchment covers at least one of its footprint tiles — the same coverage concept SPEC
 * §6.3 already uses for supply/acceptance splitting. */
function cityIsRailConnected(state: GameState, city: City): boolean {
  const cityTiles = new Set(city.tiles);
  for (const station of state.stations) {
    const radius = STATION_TYPE_DEFS[station.type].catchmentRadius;
    for (const tile of stationCatchmentTiles(state.map, station.tile, radius)) {
      if (cityTiles.has(tile)) return true;
    }
  }
  return false;
}

export interface CivicInvestmentPlan {
  cost: number;
  valid: boolean;
}

/** Prices a Civic Investment in `cityId` (SPEC §8.3: "$100k × tier, once per 5 years per city"),
 * without mutating state. Tier rank is 1 (Village) through 4 (Metropolis). */
export function computeCivicInvestmentPlan(state: GameState, cityId: number): CivicInvestmentPlan {
  const city = state.cities.find((c) => c.id === cityId);
  if (!city) return { cost: 0, valid: false };
  if (!cityIsRailConnected(state, city)) return { cost: 0, valid: false };
  const growth = state.cityGrowth.get(cityId);
  if (growth?.lastCivicInvestmentTick !== undefined) {
    const yearsSince =
      (state.ticks - growth.lastCivicInvestmentTick) / (HOURS_PER_DAY * DAYS_PER_YEAR);
    if (yearsSince < CIVIC_INVESTMENT_COOLDOWN_YEARS) return { cost: 0, valid: false };
  }
  const cost = CIVIC_INVESTMENT_COST_BY_TIER[city.tier] * eraInflation(costContext(state).year);
  return { cost, valid: true };
}

/** Civic Investment (SPEC §8.3): the player pays into a connected city for +15% population and a
 * one-off growth tick (footprint/tier updates included), "the upgrading cities lever". */
export function civicInvestment(state: GameState, cityId: number): CommandResult {
  const city = state.cities.find((c) => c.id === cityId);
  if (!city) return { ok: false, reason: "invalid-city" };
  if (!cityIsRailConnected(state, city)) return { ok: false, reason: "city-not-connected" };
  const plan = computeCivicInvestmentPlan(state, cityId);
  if (!plan.valid) return { ok: false, reason: "civic-investment-cooldown" };
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  applyCivicInvestmentGrowth(state, city, CIVIC_INVESTMENT_POP_BOOST);
  getOrCreateCityGrowth(state, cityId).lastCivicInvestmentTick = state.ticks;
  state.cash -= plan.cost;
  state.finance.capitalInvested += plan.cost;
  addExpense(state, "construction", plan.cost, "b:civic");
  pushNews(state, { kind: "civicInvestment", cityId });
  return { ok: true, cost: plan.cost };
}

// --- Trains (SPEC §7.1, §7.2) -----------------------------------------------------------------

export interface BuyTrainPlan {
  cost: number;
  valid: boolean;
}

/** Prices buying `locoModelId` with `cars` at the current year, without mutating state. Doesn't
 * check the engine-shed/cash gates — those are cheap and only meaningful against a specific
 * station/cash balance, so `buyTrain` checks them itself. */
export function computeBuyTrainPlan(
  state: GameState,
  locoModelId: string,
  cars: readonly CargoType[],
): BuyTrainPlan {
  const loco = locomotiveById(locoModelId);
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (!loco || loco.introYear > year) return { cost: 0, valid: false };
  // SPEC §7.6: "steam models can't be bought after 1960" (existing steam trains already in service
  // keep running — this only blocks new purchases).
  if (loco.type === "steam" && year > STEAM_PHASE_OUT_YEAR) return { cost: 0, valid: false };
  if (cars.length > loco.maxCars) return { cost: 0, valid: false };
  if (loco.passengerMailOnly && cars.some((c) => c !== "passengers" && c !== "mail")) {
    return { cost: 0, valid: false };
  }
  const ctx = costContext(state);
  const mult = eraInflation(ctx.year) * ctx.buildCostMult;
  const cost =
    loco.cost * mult +
    cars.reduce((sum, c) => sum + carPrice(c, newCarCapacity(c, ctx.year)) * mult, 0);
  return { cost, valid: true };
}

/** Buys a new train at `stationId` (must have an Engine Shed, SPEC §7's "must be at a station with
 * an Engine Shed") with the given locomotive and cars. The train starts empty-ordered (`loading`
 * with no orders) — set its route with `setOrders`. */
export function buyTrain(
  state: GameState,
  stationId: number,
  locoModelId: string,
  cars: readonly CargoType[],
): CommandResult {
  const station = state.stations.find((s) => s.id === stationId);
  if (!station) return { ok: false, reason: "invalid-train" };
  if (!station.hasEngineShed) return { ok: false, reason: "no-engine-shed" };

  const plan = computeBuyTrainPlan(state, locoModelId, cars);
  if (!plan.valid) {
    const loco = locomotiveById(locoModelId);
    const year = calendarFromTicks(state.startYear, state.ticks).year;
    return {
      ok: false,
      reason:
        cars.length > (loco?.maxCars ?? 0)
          ? "too-many-cars"
          : loco && loco.type === "steam" && year > STEAM_PHASE_OUT_YEAR
            ? "steam-phased-out"
            : "invalid-locomotive",
    };
  }
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };

  const [tx, ty] = tileXY(station.tile, state.map.width);
  const centerX = tx + 0.5;
  const centerY = ty + 0.5;
  const id = state.nextTrainId++;
  const train: Train = {
    id,
    name: `Train ${id + 1}`,
    locoModelId,
    cars: cars.map((cargoType) =>
      newCar(cargoType, calendarFromTicks(state.startYear, state.ticks).year),
    ),
    orders: [],
    currentOrderIndex: 0,
    status: "loading",
    route: [station.tile],
    routeIndex: 0,
    edgeProgress: 0,
    speed: 0,
    direction: -1,
    waitTicks: 0,
    routeTrackVersion: state.trackVersion,
    lastApproachNode: -1,
    heldBlocks: [],
    distanceTraveled: 0,
    blockPenalties: new Map(),
    loadTicksLeft: -1,
    loadExtraWaitDays: 0,
    purchasePrice: plan.cost,
    purchaseTick: state.ticks,
    breakdownTicksLeft: 0,
    lastServicedTick: state.ticks, // bought at a station with an Engine Shed — freshly serviced
    tilesSinceWaterTower: 0,
    lifetimeRevenue: 0,
    profit: emptyTrainProfit(),
    renderFromX: centerX,
    renderFromY: centerY,
    renderToX: centerX,
    renderToY: centerY,
  };
  state.trains.push(train);
  state.cash -= plan.cost;
  addExpense(state, "rollingStock", plan.cost, "b:train");
  return { ok: true, cost: plan.cost };
}

/** Sets `trainId`'s orders (SPEC §7.2: "an ordered list of 2–8 stations, looping"). Resets progress
 * to the top of the new list — the train picks up its route toward `orders[0]` once it next
 * finishes loading (or immediately, if it was idle for lack of orders). */
export function setOrders(
  state: GameState,
  trainId: number,
  orders: readonly TrainOrder[],
): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  if (orders.length < 2 || orders.length > 8) return { ok: false, reason: "invalid-orders" };
  const stationIds = new Set(state.stations.map((s) => s.id));
  if (orders.some((o) => !stationIds.has(o.stationId)))
    return { ok: false, reason: "invalid-orders" };
  // A passing loop is not a stop (Phase 30A).
  if (orders.some((o) => state.stations.find((s) => s.id === o.stationId)?.passingLoop))
    return { ok: false, reason: "invalid-orders" };

  train.orders = orders.map((o) => ({ ...o }));
  train.currentOrderIndex = 0;
  // Which destinations are reachable follows the orders (Phase 35 item 2).
  refreshStationEconomy(state);
  return { ok: true, cost: 0 };
}

/** Changes only the loading rule of one stop of `trainId`'s orders, keeping its progress through the
 * list (unlike `setOrders`, which restarts at the top). Train panel: tap a stop's rule chip. */
export function setOrderRule(
  state: GameState,
  trainId: number,
  orderIndex: number,
  rule: LoadingRule,
): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  const order = train.orders[orderIndex];
  if (!order) return { ok: false, reason: "invalid-orders" };
  order.rule = rule;
  return { ok: true, cost: 0 };
}

/** Sets (or, with `undefined`, clears) the minimum days between departures at one stop of `trainId`'s orders
 * (Phase 30A `minGapDays`), keeping the train's progress. Train panel: the stop's "Min. days between departures". */
export function setOrderGap(
  state: GameState,
  trainId: number,
  orderIndex: number,
  days: number | undefined,
): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  const order = train.orders[orderIndex];
  if (!order) return { ok: false, reason: "invalid-orders" };
  if (days !== undefined && (!Number.isFinite(days) || days < 1 || days > 60))
    return { ok: false, reason: "invalid-orders" };
  if (days === undefined) delete order.minGapDays;
  else order.minGapDays = Math.round(days);
  return { ok: true, cost: 0 };
}

/** Lines view "Space trains evenly": gives every stop (but pass-through ones) of every train in `trainIds` a minimum
 * gap of (round-trip time ÷ number of trains), so the trains of one line run spread out instead of bunched. */
export function spaceTrainsEvenly(
  state: GameState,
  trainIds: readonly number[],
): CommandResult & { gapDays?: number } {
  const trains = trainIds.map((id) => state.trains.find((t) => t.id === id));
  if (trains.length < 2 || trains.some((t) => !t)) return { ok: false, reason: "invalid-train" };
  const members = trains as Train[];
  const round = Math.max(...members.map((t) => estimateRoundTripDays(state, t)));
  const gapDays = evenGapDays(round, members.length);
  for (const t of members)
    for (const o of t.orders) {
      if (o.rule === "passThrough") delete o.minGapDays;
      else o.minGapDays = gapDays;
    }
  return { ok: true, cost: 0, gapDays };
}

/** Matches a new car list against the train's current cars by cargo type, in order, so cars that
 * persist keep their existing load rather than being treated as sold-and-rebought (PLAN Phase 15's
 * "Edit consist on an existing train"). Greedy: the first `newTypes[i]` of a given type reuses the
 * oldest still-unmatched old car of that type. `addedTypes` are the new-list entries with no old car
 * left to match (charged full price); `removedCars` are old cars nothing in the new list matched
 * (refunded, cargo dropped). */
function reconcileConsist(
  oldCars: readonly TrainCar[],
  newTypes: readonly CargoType[],
  year: number,
): { cars: TrainCar[]; addedTypes: CargoType[]; removedCars: TrainCar[] } {
  const pools = new Map<CargoType, TrainCar[]>();
  for (const car of oldCars) {
    const list = pools.get(car.cargoType) ?? [];
    list.push(car);
    pools.set(car.cargoType, list);
  }
  const cars: TrainCar[] = [];
  const addedTypes: CargoType[] = [];
  for (const type of newTypes) {
    const existing = pools.get(type)?.shift();
    if (existing) cars.push(existing);
    else {
      cars.push(newCar(type, year));
      addedTypes.push(type);
    }
  }
  const removedCars = Array.from(pools.values()).flat();
  return { cars, addedTypes, removedCars };
}

/** The cars the train is paid up for: those of a change still queued for the next stop, else the ones it pulls. */
export function paidCars(train: Train): readonly TrainCar[] {
  return train.pendingConsist?.cars ?? train.cars;
}

export interface EditConsistPlan {
  /** `addedCost - refund`, less what a change still queued for the next stop has already cost (this edit replaces it).
   * May be negative (a net refund). */
  netCost: number;
  addedCost: number;
  refund: number;
  valid: boolean;
}

/** Prices an "Edit cars" change on an existing train (PLAN Phase 15) without mutating state — cars
 * that persist (same cargo type, matched in order by `reconcileConsist`) are free; a genuinely new
 * car is charged at car price (era-adjusted, like `buyTrain`); a removed car refunds
 * `CONSIST_EDIT_REFUND_FRACTION` of its price. */
export function computeEditConsistPlan(
  state: GameState,
  trainId: number,
  cars: readonly CargoType[],
): EditConsistPlan {
  const invalid = { netCost: 0, addedCost: 0, refund: 0, valid: false };
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return invalid;
  const loco = locomotiveById(train.locoModelId);
  if (!loco) return invalid;
  if (cars.length > loco.maxCars) return invalid;
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (cars.some((c) => CARGO[c].era > year)) return invalid;
  if (loco.passengerMailOnly && cars.some((c) => c !== "passengers" && c !== "mail")) {
    return invalid;
  }

  const ctx = costContext(state);
  const mult = eraInflation(ctx.year) * ctx.buildCostMult;
  const change = (to: readonly CargoType[]): { addedCost: number; refund: number } => {
    const { addedTypes, removedCars } = reconcileConsist(train.cars, to, ctx.year);
    return {
      addedCost: addedTypes.reduce(
        (sum, c) => sum + carPrice(c, newCarCapacity(c, ctx.year)) * mult,
        0,
      ),
      refund: removedCars.reduce(
        (sum, c) => sum + carPriceOf(c) * mult * CONSIST_EDIT_REFUND_FRACTION,
        0,
      ),
    };
  };
  const { addedCost, refund } = change(cars);
  const queued = change(paidCars(train).map((c) => c.cargoType));
  const alreadyPaid = queued.addedCost - queued.refund;
  return { netCost: addedCost - refund - alreadyPaid, addedCost, refund, valid: true };
}

/** Applies an "Edit cars" change (PLAN Phase 15): pays/refunds immediately. If the train is
 * currently at a station (`status === "loading"`) the new consist applies right away — cargo in any
 * removed car is dropped there (paid if the station accepts it, wasted otherwise, SPEC-equivalent
 * to a normal unload). Otherwise the change is queued on `train.pendingConsist` and applied at the
 * train's next stop (`applyPendingConsist` in loading.ts), same cargo-drop rule, at whichever
 * station that turns out to be. */
export function editConsist(
  state: GameState,
  trainId: number,
  cars: readonly CargoType[],
): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  const plan = computeEditConsistPlan(state, trainId, cars);
  if (!plan.valid) return { ok: false, reason: "invalid-consist" };
  if (plan.netCost > state.cash) return { ok: false, reason: "cant-afford" };

  const { cars: reconciledCars, removedCars } = reconcileConsist(
    train.cars,
    cars,
    calendarFromTicks(state.startYear, state.ticks).year,
  );
  state.cash -= plan.netCost;
  addExpense(state, "rollingStock", plan.netCost, "b:train");
  // The price the books measure against ("Paid back N %", net worth) follows the cars: a removed car takes its share of
  // what the train cost, an added one adds what was paid for it.
  const removedValue = plan.refund / CONSIST_EDIT_REFUND_FRACTION;
  const valueNow = trainListValue(state, train, train.cars);
  const priceBefore = train.pendingConsist?.priceBefore ?? train.purchasePrice;
  train.purchasePrice =
    priceBefore * (valueNow > 0 ? 1 - removedValue / valueNow : 1) + plan.addedCost;

  // Keyed off the train's actual position rather than its orders — a train that's `"loading"`
  // but has no orders yet (just bought, before `setOrders`) is still genuinely at a station.
  const currentStation =
    train.status === "loading"
      ? state.stations.find((s) => s.tile === train.route[train.routeIndex])
      : undefined;
  if (currentStation) {
    for (const car of removedCars) dropCarCargo(state, train, currentStation, car);
    train.cars = reconciledCars;
    delete train.pendingConsist;
    train.loadTicksLeft = -1; // recompute this stop's dwell time for the new car count
  } else {
    train.pendingConsist = {
      cars: reconciledCars,
      removedLoaded: removedCars.filter((c) => c.loadedUnits > 0),
      priceBefore,
    };
  }
  return { ok: true, cost: plan.netCost };
}

/** Era inflation × the difficulty's price level: what rolling stock costs today against its table price. */
function priceMult(state: GameState): number {
  const ctx = costContext(state);
  return eraInflation(ctx.year) * ctx.buildCostMult;
}

/** What the train's engine and `cars` would cost new today. */
function trainListValue(
  state: GameState,
  train: Train,
  cars: readonly TrainCar[] = paidCars(train),
): number {
  const mult = priceMult(state);
  const loco = (locomotiveById(train.locoModelId)?.cost ?? 0) * mult;
  return loco + cars.reduce((sum, c) => sum + carPriceOf(c) * mult, 0);
}

/** Share of today's price a used engine fetches, sold or traded in alike, so neither route beats the other. */
function engineResaleFraction(state: GameState, train: Train): number {
  const ageYears = (state.ticks - train.purchaseTick) / (HOURS_PER_DAY * DAYS_PER_YEAR);
  return Math.max(
    TRADE_IN_MIN_FRACTION,
    TRADE_IN_BASE_FRACTION - TRADE_IN_AGE_REDUCTION_PER_YEAR * ageYears,
  );
}

export interface SellTrainPlan {
  refund: number;
  valid: boolean;
}

export function computeSellTrainPlan(state: GameState, trainId: number): SellTrainPlan {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { refund: 0, valid: false };
  const loco = locomotiveById(train.locoModelId);
  if (!loco) return { refund: 0, valid: false };
  const locoValue = loco.cost * priceMult(state);
  const carsValue = trainListValue(state, train) - locoValue;
  return {
    refund: locoValue * engineResaleFraction(state, train) + carsValue * SELL_REFUND_FRACTION,
    valid: true,
  };
}

/** Sells `trainId`: 50% of the cars' current (era-adjusted) price and the engine's trade-in value (SPEC §7.6,
 * placeholder rate — replacing just the locomotive with a trade-in credit, SPEC §7.6, is
 * `replaceLocomotive` below instead). */
export function sellTrain(state: GameState, trainId: number): CommandResult {
  const plan = computeSellTrainPlan(state, trainId);
  if (!plan.valid) return { ok: false, reason: "invalid-train" };
  const index = state.trains.findIndex((t) => t.id === trainId);
  state.trains.splice(index, 1);
  state.cash += plan.refund;
  addExpense(state, "rollingStock", -plan.refund, "b:sale");
  refreshStationEconomy(state);
  return { ok: true, cost: -plan.refund };
}

/** Empties the news history (News panel "Clear all"). */
export function clearAllNews(state: GameState): CommandResult {
  clearNews(state);
  return { ok: true, cost: 0 };
}

export interface ReplaceLocoPlan {
  /** New loco price minus the trade-in credit — may be negative (a refund) when trading down. */
  netCost: number;
  newLocoCost: number;
  tradeInValue: number;
  valid: boolean;
}

/** Prices replacing `trainId`'s locomotive with `newLocoModelId` (SPEC §7.6: "pay new loco price
 * minus 30% trade-in of the old loco's price, reduced 3%/year of age, min 10%"), without mutating
 * state. Cars and orders are kept, so the new locomotive must still fit them (max cars,
 * passenger/mail-only). */
export function computeReplaceLocoPlan(
  state: GameState,
  trainId: number,
  newLocoModelId: string,
): ReplaceLocoPlan {
  const invalid = { netCost: 0, newLocoCost: 0, tradeInValue: 0, valid: false };
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return invalid;
  const oldLoco = locomotiveById(train.locoModelId);
  const newLoco = locomotiveById(newLocoModelId);
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (!oldLoco || !newLoco || newLoco.introYear > year) return invalid;
  if (newLoco.type === "steam" && year > STEAM_PHASE_OUT_YEAR) return invalid;
  if (Math.max(train.cars.length, paidCars(train).length) > newLoco.maxCars) return invalid;
  if (
    newLoco.passengerMailOnly &&
    [...train.cars, ...paidCars(train)].some(
      (c) => c.cargoType !== "passengers" && c.cargoType !== "mail",
    )
  ) {
    return invalid;
  }

  const ctx = costContext(state);
  const mult = eraInflation(ctx.year) * ctx.buildCostMult;
  const tradeInValue = oldLoco.cost * mult * engineResaleFraction(state, train);
  const newLocoCost = newLoco.cost * mult;
  return { netCost: newLocoCost - tradeInValue, newLocoCost, tradeInValue, valid: true };
}

export interface OverhaulCommandPlan {
  cost: number;
  ageAfter: number;
  /** False when the engine is too young to need it, or is not standing at a station with an Engine Shed. */
  valid: boolean;
}

/** Prices a general overhaul of `trainId`'s locomotive (Phase 30A) without mutating state. It happens in an Engine
 * Shed, so the train must be standing (loading) at a station that has one. */
export function computeOverhaulCommandPlan(state: GameState, trainId: number): OverhaulCommandPlan {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { cost: 0, ageAfter: 0, valid: false };
  const plan = computeOverhaulPlan(state, train);
  const tile = train.route[train.routeIndex];
  const station = tile === undefined ? undefined : stationAtTile(state.stations, tile);
  const inShed = !!station?.hasEngineShed && train.status === "loading" && !train.inYardOf;
  return { cost: plan.cost, ageAfter: plan.ageAfter, valid: plan.valid && inShed };
}

/** Overhauls `trainId`'s locomotive in the shed it is standing in: pays `LOCO_OVERHAUL_COST_SHARE` of its price, takes
 * `LOCO_OVERHAUL_DAYS` out of service, and takes `LOCO_OVERHAUL_AGE_RESET` off its mechanical age. */
export function overhaulLocomotive(state: GameState, trainId: number): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  const plan = computeOverhaulCommandPlan(state, trainId);
  if (!plan.valid) {
    const tile = train.route[train.routeIndex];
    const station = tile === undefined ? undefined : stationAtTile(state.stations, tile);
    return {
      ok: false,
      reason:
        station?.hasEngineShed && train.status === "loading"
          ? "overhaul-not-needed"
          : "no-engine-shed",
    };
  }
  if (plan.cost > state.cash) return { ok: false, reason: "cant-afford" };
  train.ageCreditYears =
    (train.ageCreditYears ?? 0) + (mechanicalAgeYears(state, train) - plan.ageAfter);
  delete train.wornOutNoticed;
  train.breakdownTicksLeft = LOCO_OVERHAUL_DAYS * HOURS_PER_DAY;
  train.inOverhaul = true;
  train.lastServicedTick = state.ticks;
  state.cash -= plan.cost;
  addExpense(state, "breakdownRepairs", plan.cost, `rep:${train.id}`);
  recordTrainRepair(train, plan.cost);
  return { ok: true, cost: plan.cost };
}

/** Replaces `trainId`'s locomotive, paying the price difference after trade-in (SPEC §7.6). Resets
 * the train's age (purchase tick, service/water-tower/breakdown state) to the new locomotive's —
 * cars, their loads, and orders are untouched. */
export function replaceLocomotive(
  state: GameState,
  trainId: number,
  newLocoModelId: string,
): CommandResult {
  const plan = computeReplaceLocoPlan(state, trainId, newLocoModelId);
  if (!plan.valid) return { ok: false, reason: "invalid-locomotive" };
  if (plan.netCost > state.cash) return { ok: false, reason: "cant-afford" };

  const train = state.trains.find((t) => t.id === trainId) as Train;
  const ctx = costContext(state);
  const mult = eraInflation(ctx.year) * ctx.buildCostMult;
  const priceWith = (cars: readonly TrainCar[]): number =>
    plan.newLocoCost + cars.reduce((sum, c) => sum + carPriceOf(c) * mult, 0);

  train.locoModelId = newLocoModelId;
  train.purchasePrice = priceWith(paidCars(train));
  if (train.pendingConsist) train.pendingConsist.priceBefore = priceWith(train.cars);
  train.booksStartTick ??= train.purchaseTick; // the books carry on; only the engine is new
  train.purchaseTick = state.ticks;
  delete train.ageCreditYears;
  train.serviceOdometerTiles = train.distanceTraveled;
  delete train.wornOutNoticed;
  train.breakdownTicksLeft = 0;
  delete train.inOverhaul;
  train.lastServicedTick = state.ticks;
  train.tilesSinceWaterTower = 0;
  state.cash -= plan.netCost;
  addExpense(state, "rollingStock", plan.netCost, "b:train");
  return { ok: true, cost: plan.netCost };
}

// --- Loans (SPEC §9.1) --------------------------------------------------------------------------

/** Credit limit: 50% of net worth, min $500k (SPEC §9.1) — exposed so the Finance panel can show
 * how much more the player can still borrow. */
export function creditLimit(state: GameState): number {
  return computeCreditLimit(state);
}

/** Borrows `amount` (must be a positive multiple of $100k, SPEC §9.1) up to the credit limit. */
export function takeLoan(state: GameState, amount: number): CommandResult {
  if (amount <= 0 || amount % LOAN_INCREMENT !== 0) {
    return { ok: false, reason: "invalid-loan-amount" };
  }
  if (state.finance.loans + amount > computeCreditLimit(state)) {
    return { ok: false, reason: "credit-limit-exceeded" };
  }
  issueLoan(state, amount);
  state.cash += amount;
  note(state, "borrowed", amount);
  return { ok: true, cost: -amount };
}

/** Repays `amount` (a positive multiple of $100k) of the outstanding loan balance. */
export function repayLoan(state: GameState, amount: number): CommandResult {
  if (amount <= 0 || amount % LOAN_INCREMENT !== 0) {
    return { ok: false, reason: "invalid-loan-amount" };
  }
  const payment = Math.min(amount, state.finance.loans);
  if (payment > state.cash) return { ok: false, reason: "cant-afford" };
  repayPrincipal(state, payment);
  state.cash -= payment;
  note(state, "repaid", payment);
  return { ok: true, cost: payment };
}

// --- Contracts (Phase 45) -----------------------------------------------------------------------------------------

/** Chooses one of the courses the board has on the table (Phase 111). */
export function chooseCourse(state: GameState, course: CourseId): CommandResult {
  return chooseCourseImpl(state, course)
    ? { ok: true, cost: 0 }
    : { ok: false, reason: "course-not-offered" };
}

/** Buys a quarter of the rival railway; the last one brings its lines, stations and trains (Phase 113). */
export function buyRivalQuarter(state: GameState): CommandResult {
  return buyRivalImpl(state);
}

/** Accepts an open offer; only deliveries and track after this moment count towards it. */
export function acceptContract(state: GameState, contractId: number): CommandResult {
  const reason = acceptContractImpl(state, contractId);
  return reason ? { ok: false, reason } : { ok: true, cost: 0 };
}

/** Turns an offer down (no penalty). */
export function declineContract(state: GameState, contractId: number): CommandResult {
  const reason = declineContractImpl(state, contractId);
  return reason ? { ok: false, reason } : { ok: true, cost: 0 };
}

/** Gives up an accepted contract: counts as a failure (penalty, and the towns are wary for a while). */
export function abandonContract(state: GameState, contractId: number): CommandResult {
  const reason = abandonContractImpl(state, contractId);
  return reason ? { ok: false, reason } : { ok: true, cost: 0 };
}

/** Phase 66/74: lays `trainId` up in the sidings of the station it stands at (any station: every station has a yard).
 * A train standing at a stop is laid up at once; a running one (or one queued, broken down or mid-stop) is queued and
 * lays up at its next station (`layUpQueued`, see `stepTrainInner`). A laid-up train holds no platform or block, pays
 * no crew and `LAID_UP_SERVICING_SHARE` of its servicing, still ages and still counts in net worth. */
export function layUpTrain(state: GameState, trainId: number): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  if (train.laidUp) return { ok: false, reason: "invalid-train" };
  if (train.layUpQueued) return { ok: true, cost: 0 };
  if (applyLayUp(state, train)) return { ok: true, cost: 0 };
  train.layUpQueued = true;
  return { ok: true, cost: 0 };
}

/** Phase 74: cancels a queued "lay up at the next station". */
export function cancelLayUp(state: GameState, trainId: number): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  delete train.layUpQueued;
  return { ok: true, cost: 0 };
}

/** Phase 66: starts returning a laid-up train to service; it resumes its orders after `RETURN_TO_SERVICE_DAYS`. */
export function returnTrainToService(state: GameState, trainId: number): CommandResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "invalid-train" };
  if (!train.laidUp || train.returnTicksLeft !== undefined)
    return { ok: false, reason: "not-laid-up" };
  train.returnTicksLeft = RETURN_TO_SERVICE_DAYS * HOURS_PER_DAY;
  return { ok: true, cost: 0 };
}
