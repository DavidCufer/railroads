/**
 * Benchmark: a strong, owner-like player (PLAN Phase 59 item 2). Keep `goodPlayer.ts` as the cautious reference.
 * `npx tsx tools/bench/strongPlayer.ts [region] [startYear] [difficulty] [endYear] [seed]`.
 *
 * Policy: spend cash as soon as a profitable build is available (reserve: one month of operating costs); every ten days
 * rank the candidate projects by payback (track + stations + the first train over the train's yearly profit, from
 * `paybackEstimate.ts`) and build the best affordable one:
 *   - passenger lines through towns (a new town extends the nearest line, as the owner does, or gets its own line),
 *   - freight lines: raw producers and processors to the industries or towns that take their cargo, Terminals and
 *     "wait for full load" where the output is big,
 * then add trains wherever cargo is piling up at a line's stations, double the track of busy lines, and borrow for a good
 * project when cash is short (never past a third of net worth). Output: the same text lines as goodPlayer (`NW`, `MINCASH`,
 * `BANKRUPT`) plus a `YEAR` row per year with the books and `IDLE20` (the first year cash > 20 % of net worth at a
 * year end, the owner's "cannot build as fast as I make money").
 *
 * Phase 77 (V2; the Phase 59-69 bot is kept as `strongPlayerV1.ts`): plays more like a good human.
 *   - engine per route by the route's own payback, and engines are replaced when a much better one appears;
 *   - consists are right-sized from the trains' load history (cars off trains under ~40 % full, cars on where cargo piles);
 *   - the long-haul chain (silver / uranium) is a candidate project of its own;
 *   - feeder lines: a small town into the nearest big station;
 *   - full-load waits at big freight sources, double track only where trains were seen waiting for a block.
 */
import { estimateNewTrain } from "../../src/sim/trains/estimate";
import "./p79Env";
import "./pairEnv";
import * as commands from "../../src/sim/commands";
import type { GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { findBuildPath } from "../../src/sim/track/pathfind";
import { buyableLocomotivesIn, locomotiveById } from "../../src/data/trains";
import { CARGO, type CargoType } from "../../src/data/cargo";
import {
  INDUSTRIES,
  INDUSTRY_TYPES,
  LONG_HAUL_CHAINS,
  longHaulChainFor,
} from "../../src/data/industries";
import {
  CAR_WEIGHT_LOADED,
  KMH_PER_TILE_PER_DAY,
  LOCO_WEIGHT_UNITS,
  TICKS_PER_CAR_HANDLED,
  turnaroundTicks,
  type LocomotiveDef,
} from "../../src/data/trains";
import { computeRevenue } from "../../src/sim/trains/loading";
import { AVERAGE_SPEED_SHARE } from "../../src/sim/trains/headway";
import { PARTY_SIZE, ROUTE_DEMAND, tripsPerHeadPerMonth } from "../../src/data/economy";
import { previewStationEconomy } from "../../src/sim/stations/economy";
import {
  DIFFICULTY,
  eraInflation,
  ledgerOperatingCosts,
  ledgerOperatingProfit,
  ledgerRevenue,
  type LedgerPeriod,
} from "../../src/data/finance";
import { activePanic } from "../../src/sim/finance/panics";
import { netWorth } from "../../src/sim/finance/ledger";
import { landPrices } from "../../src/sim/economy/land";
import { cityTileAcceptance } from "../../src/sim/economy/cityStats";
import { calendarFromTicks } from "../../src/sim/time";
import { stationMonthlyCost, trackEdgeMonthlyCost } from "../../src/sim/finance/costs";
import * as economy from "../../src/data/economy";
import type { TrackEdge } from "../../src/sim/track/types";
import { createLayUpPolicy } from "./layUp";
import { booksProfit } from "../../src/sim/trains/profit";
import { fixWeightBridges } from "./fixBridges";
import { estimateFreightPayback, estimatePayback } from "./paybackEstimate";
import { routeDemandPerMonth } from "../../src/sim/stations/passengerFlows";
import type { City, Industry } from "../../src/sim/economy/types";
import type { Station } from "../../src/sim/stations/types";
import { ENGINE_SHED_COST, STATION_IMPROVEMENTS, type StationType } from "../../src/data/stations";

// the head office's share of running costs exists from Phase 59's cost proposal on (branch phase-59-costs); 0 before
const GENERAL_ADMIN_MARKUP =
  (economy as unknown as Record<string, number | undefined>)["GENERAL_ADMIN_MARKUP"] ?? 0;
const { PROPERTY_TAX_RATE } = economy;

type LegCache = Map<string, { tick: number; path: number[] | null }>;
export interface BotMemory {
  legCache?: LegCache;
  lines: unknown[];
  connected: number[];
  servedIndustries: number[];
  failed: string[];
  sheds: number[];
  chainBuilt: boolean;
  lastEdit: Array<[number, number]>;
  layUp: ReturnType<ReturnType<typeof createLayUpPolicy>["exportState"]>;
  /** Phase 82b: the scenario goal settings a fork must keep. */
  goalLabels?: string[];
  goalPair?: [string, string] | null;
  repayKeep?: number;
  wideMoves?: number;
}

/** The V2 strong player as an object: `createStrongBot(state)` plays `state` (any state, a fork too). */
export function createStrongBot(state: GameState, memory?: BotMemory) {
  const W = state.map.width;
  const DAY = 24;
  const year = (): number => calendarFromTicks(state.startYear, state.ticks).year;
  const xy = (t: number): [number, number] => [t % W, Math.floor(t / W)];
  const dist = (a: number, b: number): number => {
    const [ax, ay] = xy(a);
    const [bx, by] = xy(b);
    return Math.hypot(ax - bx, ay - by);
  };
  const cityCentre = (c: City): number => c.anchorY * W + c.anchorX;
  const indTile = (i: Industry): number => i.y * W + i.x;
  const ok = (r: unknown): boolean => {
    if (process.env["OKDEBUG"] && r && !(r as { ok: boolean }).ok)
      console.log("FAIL", JSON.stringify(r).slice(0, 300));
    return !!r && (r as { ok: boolean }).ok;
  };
  const sum = (a: LedgerPeriod, b: LedgerPeriod): number => ledgerRevenue(a) + ledgerRevenue(b);
  void sum;

  /** Longest line the bot will build (tiles), and the payback (years) it accepts for a whole project. */
  const MAX_LINE_TILES = 70;
  const MAX_PAYBACK_YEARS = Number(process.env["PAYBACK"] ?? 9);
  /** Share of net worth the bot will borrow up to. */
  const MAX_DEBT_SHARE = 0.33;
  const BORROW_LIMIT_SHARE = 0.5;

  /** A line the bot runs: stops in order, the cargo, and its trains. */
  interface Line {
    kind: "pax" | "freight";
    stops: Station[];
    cities: City[];
    cargo: CargoType;
    trains: number[];
    path: number[];
    /** Phase 109: the paths of all legs, once a line has been extended (undefined: `path` alone). */
    legs?: number[][];
    doubled: boolean;
    /** Freight: carloads a month the source puts out when the line was built. */
    carloadsPerMonth: number;
    /** Phase 77: cars per train now (right-sized from the load history); absent = the opening size. */
    cars?: number;
    /** Phase 77: a leg of the long-haul chain (ore pays nothing itself, so it is not judged by its own payback). */
    chain?: boolean;
    /** Phase 77: ten-day samples, and those in which a train of the line stood waiting for a block. */
    samples: number;
    blocked: number;
    /** Phase 82b: the engine every train of this line uses (the chain: the fastest freight engine, as the solver's plan). */
    locoId?: string;
    /** Phase 82b: wait for a full load at the source, but at most this many days (the solver's plan: 12), so a bar train at
     * the shared smelter station never blocks the ore trains for long. */
    maxWaitDays?: number;
    /** Phase 82b: tick of the last train added to a goal-chain line (one a month, as the solver's monthly loop). */
    lastAddTick?: number;
    /** Phase 82b: never wait at the source (a bar train that waits inside the shared smelter station while an ore train waits
     * for the platform deadlocks the single line). */
    noWait?: boolean;
    /** Phase 77: feeder lines share the hub's station and have no stops of their own to extend. */
    feeder?: boolean;
  }
  const layUp = createLayUpPolicy({ returnOnTraffic: true });
  const lines: Line[] = [];
  const connected = new Set<number>();
  const servedIndustries = new Set<number>();
  const failed = new Set<string>();

  let simMs = 0;
  function day(n: number): void {
    const t0 = Date.now();
    for (let i = 0; i < n * DAY; i++) advanceOneHour(state);
    simMs += Date.now() - t0;
  }

  /** One month of operating costs: what a cash reserve has to cover. */
  function reserve(): number {
    const last = state.finance.monthHistory[state.finance.monthHistory.length - 1];
    const month = last ? ledgerOperatingCosts(last) : ledgerOperatingCosts(state.finance.thisMonth);
    // Phase 109: a company with long lines runs many trains and keeps a quarter's costs, so a panic does not empty its cash
    return Math.max(25_000, throughLines ? 3 * month : month);
  }

  /** Phase 83: the "cautious" difficulty-report player borrows only this share of what V2 would (1 = V2, byte-identical). */
  let borrowScale = 1;
  const setBorrowScale = (x: number): void => {
    borrowScale = x;
  };

  /** What the bot will still borrow: a third of net worth at most, and at most half the lenders' limit, so a panic (which cuts
   * the limit to 60 %) or a lean year does not leave debt over the limit, the lenders call it, and the call empties the cash. */
  function borrowRoom(forGoal = goalBuilding): number {
    // the very first line is financed from the start-up credit, as any player does: nothing yet to lose to a panic
    if (lines.length === 0 || forGoal)
      return Math.max(0, 0.9 * commands.creditLimit(state) - state.finance.loans);
    const room = Math.min(
      BORROW_LIMIT_SHARE * commands.creditLimit(state),
      MAX_DEBT_SHARE * netWorth(state),
    );
    return Math.max(0, borrowScale * room - state.finance.loans);
  }

  function ensureCash(needed: number): boolean {
    if (state.cash >= needed) return true;
    if (state.cash + borrowRoom() < needed) return false;
    let guard = 0;
    while (state.cash < needed && guard++ < 80) if (!ok(commands.takeLoan(state, 100_000))) break;
    return state.cash >= needed;
  }

  function repayIfIdle(): void {
    while (
      state.finance.loans >= 100_000 &&
      (state.cash > state.finance.loans + 6 * reserve() ||
        (repayKeep > 0 && state.cash > repayKeep + 100_000))
    )
      if (!ok(commands.repayLoan(state, 100_000))) break;
  }

  // --- engines and consists ---------------------------------------------------------------------------------------

  const paxLocos = () => buyableLocomotivesIn(year()).filter((l) => l.type !== "electric");
  const freightLocos = () =>
    buyableLocomotivesIn(year()).filter((l) => l.type !== "electric" && !l.passengerMailOnly);

  function paxCars(cities: readonly City[]): number {
    const pops = cities.map((c) => c.population).sort((p, q) => q - p);
    const pop = Math.min(pops[0] ?? 0, pops[1] ?? 0);
    return pop < 8_000 ? 4 : pop < 16_000 ? 5 : 6;
  }
  function paxConsist(locoId: string, cars: number): CargoType[] {
    const n = Math.min(locomotiveById(locoId)!.maxCars, 8, cars);
    const mail = n >= 4 ? 1 : 0;
    return Array.from({ length: n }, (_, i) => (i < n - mail ? "passengers" : "mail"));
  }

  /** People a month both ways between every pair of a line's towns: what a player reads off the route numbers (a hub is capped
   * like the game does). */
  function lineDemandPerMonth(cities: readonly City[]): number {
    let sum = 0;
    for (const a of cities)
      for (const b of cities)
        if (a !== b)
          sum += routeDemandPerMonth(
            a.population,
            b.population,
            dist(cityCentre(a), cityCentre(b)),
            year(),
          );
    return sum;
  }

  function bestPaxLoco(
    cities: readonly City[],
    d: number,
    cars: number = paxCars(cities),
  ): { id: string; payback: number; profit: number; revenue: number; costs: number } {
    let best:
      { id: string; payback: number; profit: number; revenue: number; costs: number } | undefined;
    // Phase 90: the line's visible route demand caps its estimated earnings
    const demand = cities.length >= 2 ? lineDemandPerMonth(cities) : undefined;
    for (const l of paxLocos()) {
      const n = paxConsist(l.id, cars).length;
      const e = estimatePayback(state, l, n, d, demand);
      if (!best || e.payback < best.payback)
        best = {
          id: l.id,
          payback: e.payback,
          profit: e.profit,
          revenue: e.revenue,
          costs: e.costs,
        };
    }
    return best ?? { id: paxLocos()[0]!.id, payback: Infinity, profit: 0, revenue: 0, costs: 0 };
  }

  /** Phase 98 (`setReadsDemand`, the balance report's good player): the people a month a new passenger leg can carry both ways, as the
   * station preview and the route sheet show them: only the part of a town in the station's reach travels, and a town sends at
   * most `townCap` times its own people. */
  function legDemandPerMonth(
    ends: ReadonlyArray<{ city: City; tile: number; type: StationType }>,
    d: number,
  ): number {
    const [a, b] = ends as [(typeof ends)[number], (typeof ends)[number]];
    const demand = routeDemandPerMonth(a.city.population, b.city.population, d, year());
    return ends.reduce((sum, { city, tile, type }) => {
      const total = city.population * (tripsPerHeadPerMonth(year()) / PARTY_SIZE);
      const seen = previewStationEconomy(
        state.map,
        state.cities,
        state.industries,
        state.stations.filter((x) => x.tile !== tile),
        tile,
        type,
        year(),
      );
      // Phase 109: the supply is in game passengers already (Phases 98-108 divided by the party once more: a third of the people)
      const reach = Math.min(total, seen.supply.passengers ?? 0);
      return sum + Math.min((demand * reach) / total, ROUTE_DEMAND.townCap * reach);
    }, 0);
  }

  /** Income of a leg over its people's fares: about 85 % of them board (as in paybackEstimate.ts), and the mail adds as much again. */
  const CAUGHT = 1;
  /** The engine and number of trains (at most `maxTrains`) with the shortest payback of `fixed` and the trains: trains of one line share its people. */
  function planPaxTrains(
    demand: number,
    d: number,
    cars: number,
    fixed: number,
    upkeep: number,
    maxTrains: number,
  ): { trains: number; total: number; payback: number; locoId: string } {
    let best = { trains: 1, total: fixed, payback: Infinity, locoId: paxLocos()[0]!.id };
    for (const l of paxLocos()) {
      const consist = paxConsist(l.id, cars);
      const price = commands.computeBuyTrainPlan(state, l.id, consist).cost;
      const one = estimatePayback(state, l, consist.length, d); // as many people as it has seats for
      const all =
        CAUGHT * demand * 12 * PARTY_SIZE * (one.fullCarFare! / CARGO.passengers.capacity); // everybody
      for (let n = 1; n <= maxTrains; n++) {
        const profit = Math.min(n * one.revenue, all) - n * one.costs - upkeep;
        const total = fixed + n * price;
        const payback = profit > 0 ? total / profit : Infinity;
        if (payback < best.payback) best = { trains: n, total, payback, locoId: l.id };
      }
    }
    return best;
  }

  /** Phase 109: like `planPaxTrains`, but people give up after `MAX_WAIT_DAYS`, so few trains on a long line do not carry everybody. */
  function planThroughTrains(
    demand: number,
    d: number,
    cars: number,
    fixed: number,
    upkeep: number,
    maxTrains: number,
  ): { trains: number; total: number; payback: number; locoId: string } {
    let best = { trains: 1, total: fixed, payback: Infinity, locoId: paxLocos()[0]!.id };
    for (const l of paxLocos()) {
      const consist = paxConsist(l.id, cars);
      const price = commands.computeBuyTrainPlan(state, l.id, consist).cost;
      const one = estimatePayback(state, l, consist.length, d);
      const all = demand * 12 * PARTY_SIZE * (one.fullCarFare! / CARGO.passengers.capacity);
      const round = roundTripDaysOf(l, consist.length, d, 2);
      for (let n = 1; n <= maxTrains; n++) {
        const caught = Math.min(1, (economy.MAX_WAIT_DAYS * n) / round);
        const profit = Math.min(n * one.revenue, all * caught) - n * one.costs - upkeep;
        const total = fixed + n * price;
        const payback = profit > 0 ? total / profit : Infinity;
        if (payback < best.payback) best = { trains: n, total, payback, locoId: l.id };
      }
    }
    return best;
  }

  /** Days a passenger train of `cars` cars needs there and back on a line of `tiles` tiles with `stops` stops. */
  function roundTripDaysOf(l: LocomotiveDef, cars: number, tiles: number, stops: number): number {
    const kmh =
      l.maxSpeedKmh * Math.min(1, l.power / (LOCO_WEIGHT_UNITS + cars * CAR_WEIGHT_LOADED));
    return (
      (2 * tiles * 1.15) / ((kmh * AVERAGE_SPEED_SHARE) / KMH_PER_TILE_PER_DAY) +
      ((stops - 1) * 4 * cars * TICKS_PER_CAR_HANDLED) / 24 +
      (2 * turnaroundTicks(l)) / 24
    );
  }

  interface FreightPick {
    id: string;
    cars: number;
    payback: number;
    profit: number;
    revenue: number;
    costs: number;
  }
  function bestFreightLoco(
    cargo: CargoType,
    d: number,
    carloadsPerYear: number,
    cars?: number,
  ): FreightPick | undefined {
    let best: FreightPick | undefined;
    for (const l of freightLocos()) {
      // one train should carry about what the source puts out, no more than the engine hauls
      const want = cars ?? Math.max(3, Math.ceil(carloadsPerYear / 12 / 2));
      const n = Math.min(l.maxCars, want);
      const e = estimateFreightPayback(state, l, n, d, cargo, carloadsPerYear, readsDemand);
      if (!best || e.payback < best.payback)
        best = {
          id: l.id,
          cars: n,
          payback: e.payback,
          profit: e.profit,
          revenue: e.revenue,
          costs: e.costs,
        };
    }
    return best;
  }

  // --- track and stations ------------------------------------------------------------------------------------------

  function freeAround(at: number, toward: number, radius: number): number[] {
    const taken = new Set(state.trackGraph.allNodes());
    const [ax, ay] = xy(at);
    const out: Array<{ t: number; d: number }> = [];
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++) {
        const x = ax + dx;
        const y = ay + dy;
        if (x < 1 || y < 1 || x >= W - 1 || y >= state.map.height - 1) continue;
        const t = y * W + x;
        if (taken.has(t)) continue;
        const iid = state.map.industryId[t];
        if (iid !== -1 && iid !== undefined) continue;
        out.push({ t, d: dist(t, toward) });
      }
    return out.sort((p, q) => p.d - q.d).map((o) => o.t);
  }

  function cityTilesToward(city: City, toward: number): number[] {
    const centre = cityCentre(city);
    const taken = new Set(state.trackGraph.allNodes());
    return [...city.tiles]
      .filter((t) => !taken.has(t))
      .sort((p, q) => dist(p, centre) - dist(q, centre))
      .slice(0, 12)
      .sort((p, q) => dist(p, toward) - dist(q, toward));
  }

  interface Leg {
    ta: number;
    tb: number;
    path: number[];
    trackCost: number;
    edges: number;
  }

  /** Phase 109: ways found before, by their ends (null: no legal way); shared with the copies of the game that try things out. */
  const legCache: LegCache = memory?.legCache instanceof Map ? memory.legCache : new Map();
  const LEG_CACHE_TICKS = 24 * 30 * DAY;
  /** The first legal track between a tile of `from` and a tile of `to` (pathfinder, build rules). */
  function planLeg(from: number[], to: number[], tries = 2): Leg | null {
    const stationTiles = new Set(state.stations.map((s) => s.tile));
    const land = landPrices(state);
    for (const ta of from.slice(0, tries))
      for (const tb of to.slice(0, tries)) {
        // Phase 109: finding the way is most of a long game's time: a way found in the last two years is priced again, not looked for
        const key = `${ta}>${tb}`;
        const known = throughLines ? legCache.get(key) : undefined;
        if (known && Math.abs(state.ticks - known.tick) < LEG_CACHE_TICKS) {
          if (!known.path) continue;
          const plan = commands.computeBuildPlan(state, known.path);
          if (plan.valid)
            return {
              ta,
              tb,
              path: known.path,
              trackCost: plan.cost,
              edges: plan.toBuild.length,
            };
        }
        const path = findBuildPath(state.map, ta, tb, year(), {
          respectTurns: { graph: state.trackGraph, stationTiles },
          land,
        });
        const plan = path && path.length >= 4 ? commands.computeBuildPlan(state, path) : undefined;
        if (throughLines)
          legCache.set(key, { tick: state.ticks, path: path && plan?.valid ? path : null });
        if (path && plan?.valid)
          return { ta, tb, path, trackCost: plan.cost, edges: plan.toBuild.length };
      }
    return null;
  }

  /** The cheapest valid stretch between any of the start and end tiles (the scenario solver's `cheapest`). */
  function cheapestLeg(from: number[], to: number[]): Leg | null {
    const stationTiles = new Set(state.stations.map((x) => x.tile));
    const land = landPrices(state);
    let best: Leg | null = null;
    for (const ta of from)
      for (const tb of to) {
        const path = findBuildPath(state.map, ta, tb, year(), {
          respectTurns: { graph: state.trackGraph, stationTiles },
          land,
        });
        if (!path || path.length < 4) continue;
        const plan = commands.computeBuildPlan(state, path);
        if (!plan.valid) continue;
        if (!best || plan.cost < best.trackCost)
          best = { ta, tb, path, trackCost: plan.cost, edges: plan.toBuild.length };
      }
    return best;
  }

  function stationCost(tile: number, type: StationType): number {
    return commands.computeStationBuildPlan(state, tile, type).cost;
  }

  /** What else the build buys at a new source station: an engine shed, and pens for livestock (0 for the older players, who forget it). */
  function yardCost(cargo: CargoType): number {
    if (!readsDemand) return 0;
    const inflation = eraInflation(year());
    return (
      ENGINE_SHED_COST * inflation * DIFFICULTY[state.difficulty].buildCostMult +
      (cargo === "livestock" ? STATION_IMPROVEMENTS.livestockPens.cost * inflation : 0)
    );
  }

  const sheds = new Set<number>();
  function shed(st: Station): void {
    if (sheds.has(st.id)) return;
    // (refused while the cash is short: tried again when the line wants its train)
    if (ok(commands.buildEngineShed(state, st.id)) || st.hasEngineShed) sheds.add(st.id);
  }

  function setLineOrders(line: Line, trainId: number, index: number): void {
    const k = line.stops.length;
    const cycle = [
      ...line.stops.map((_, i) => i),
      ...Array.from({ length: Math.max(0, k - 2) }, (_, i) => k - 2 - i),
    ];
    const rot = index % 2 === 0 ? 0 : Math.floor(cycle.length / 2);
    const orders = [...cycle.slice(rot), ...cycle.slice(0, rot)].map((i) => ({
      stationId: line.stops[i]!.id,
      // freight: wait for a full load at the source of a long train; everything else loads what is there
      rule:
        line.kind === "freight" &&
        !line.noWait &&
        i === 0 &&
        (line.stops[0]!.type === "terminal" ||
          line.carloadsPerMonth >= 4 ||
          line.maxWaitDays !== undefined)
          ? ("fullLoad" as const)
          : ("auto" as const),
      ...(line.maxWaitDays !== undefined && i === 0 ? { maxWaitDays: line.maxWaitDays } : {}),
    }));
    commands.setOrders(state, trainId, orders);
  }

  function lineCarCount(line: Line): number {
    if (line.cars !== undefined) return line.cars;
    return line.kind === "pax"
      ? paxCars(line.cities)
      : Math.max(3, Math.ceil(line.carloadsPerMonth / 2));
  }

  function lineConsist(line: Line, locoId: string): CargoType[] {
    if (line.kind === "pax") return paxConsist(locoId, lineCarCount(line));
    const l = locomotiveById(locoId)!;
    return Array(Math.min(l.maxCars, lineCarCount(line))).fill(line.cargo) as CargoType[];
  }

  function lineDistance(line: Line): number {
    return dist(line.stops[0]!.tile, line.stops[line.stops.length - 1]!.tile);
  }

  function addTrain(line: Line): boolean {
    const d = lineDistance(line);
    const locoId =
      line.locoId ??
      (line.kind === "pax"
        ? bestPaxLoco(line.cities, d).id
        : (bestFreightLoco(line.cargo, d, line.carloadsPerMonth * 12, line.cars)?.id ??
          freightLocos()[0]!.id));
    const cars = lineConsist(line, locoId);
    const cost = commands.computeBuyTrainPlan(state, locoId, cars).cost;
    if (!ensureCash(cost + reserve())) return false;
    // the engine shed stands where the line began: no longer its first stop once it grew at that end (Phase 109)
    const at = line.stops.find((st) => st.hasEngineShed) ?? line.stops[0]!;
    if (!at.hasEngineShed) shed(at);
    if (!ok(commands.buyTrain(state, at.id, locoId, cars))) return false;
    const train = state.trains[state.trains.length - 1]!;
    line.trains.push(train.id);
    setLineOrders(line, train.id, line.trains.length - 1);
    return true;
  }

  // --- candidate projects ----------------------------------------------------------------------------------------

  /** What a new line costs to keep a year before any train runs: section gangs on its track, its stations' staff and
   * buildings, the head office's share and the property tax on what it cost. The bot counts it against the line's profit. */
  function lineUpkeepPerYear(newEdges: number, stations: StationType[], capital: number): number {
    const edge = { double: false } as TrackEdge;
    const running =
      12 * newEdges * trackEdgeMonthlyCost(edge, year()) +
      12 * stations.reduce((sum, t) => sum + stationMonthlyCost(t, year()).total, 0);
    return running * (1 + GENERAL_ADMIN_MARKUP) + capital * PROPERTY_TAX_RATE;
  }

  interface Project {
    label: string;
    /** Phase 77: a passenger line shares its towns with the lines already built, so each new one is worth less than the
     * estimate (which sizes every line as if alone): its rank is its payback times 1 + 0.08 per passenger line built. */
    crowds?: boolean;
    payback: number;
    total: number;
    build: () => boolean;
  }

  function paxProject(city: City, hub: City): Project | null {
    const key = `pax${city.id}-${hub.id}`;
    if (failed.has(key)) return null;
    const leg = planLeg(
      cityTilesToward(city, cityCentre(hub)),
      cityTilesToward(hub, cityCentre(city)),
    );
    if (!leg) {
      failed.add(key);
      return null;
    }
    const typeFor = (c: City): StationType =>
      year() >= 1870 && c.population >= 40_000 && state.cash > 2_500_000 ? "terminal" : "station";
    let ta = typeFor(city);
    let tb = typeFor(hub);
    const d = dist(leg.ta, leg.tb);
    const loco = bestPaxLoco([city, hub], d);
    const cars = paxConsist(loco.id, paxCars([city, hub]));
    const trainCost = commands.computeBuyTrainPlan(state, loco.id, cars).cost;
    const fixed =
      leg.trackCost + stationCost(leg.ta, ta) + stationCost(leg.tb, tb) + yardCost("passengers");
    // two trains to start; a poor start (Hard) that cannot pay for two buys one and the second when cash allows
    const nTrains =
      (lines.length === 0 && state.cash + borrowRoom() < fixed + 2 * trainCost + reserve()) ||
      (leanGoalLegs &&
        (lines.length > 0 || leanFirstLeg) &&
        isGoalMove(`pax ${city.name}-${hub.name}`))
        ? 1
        : 2;
    let trainsNow = nTrains;
    let total = fixed + nTrains * trainCost;
    const profit =
      nTrains * loco.profit -
      lineUpkeepPerYear(
        leg.edges,
        [ta, tb],
        leg.trackCost + stationCost(leg.ta, ta) + stationCost(leg.tb, tb),
      );
    let payback = profit > 0 ? total / profit : Infinity;
    if (throughLines) {
      // Phase 109: a terminal reaches more of a big town than a station: whichever pays back sooner, one or two trains (a single track holds up more)
      let best = Infinity;
      const types: StationType[] = year() >= 1870 ? ["station", "terminal"] : ["station"];
      for (const x of types)
        for (const y of types) {
          const cost =
            leg.trackCost +
            stationCost(leg.ta, x) +
            stationCost(leg.tb, y) +
            yardCost("passengers");
          const demand = legDemandPerMonth(
            [
              { city, tile: leg.ta, type: x },
              { city: hub, tile: leg.tb, type: y },
            ],
            d,
          );
          const upkeep = lineUpkeepPerYear(leg.edges, [x, y], cost);
          const plan = planThroughTrains(demand, d, paxCars([city, hub]), cost, upkeep, 2);
          if (plan.payback >= best && Number.isFinite(best)) continue;
          // a dearer line only if the company can pay for it
          if (Number.isFinite(best) && plan.total + reserve() > state.cash + borrowRoom()) continue;
          best = plan.payback;
          ta = x;
          tb = y;
          trainsNow = plan.trains;
          total = plan.total;
          payback = plan.payback;
        }
    } else if (readsDemand) {
      const demand = legDemandPerMonth(
        [
          { city, tile: leg.ta, type: ta },
          { city: hub, tile: leg.tb, type: tb },
        ],
        d,
      );
      const upkeep = lineUpkeepPerYear(leg.edges, [ta, tb], fixed);
      const plan = planPaxTrains(demand, d, paxCars([city, hub]), fixed, upkeep, nTrains);
      trainsNow = plan.trains;
      total = plan.total;
      payback = plan.payback;
    }
    return {
      label: `pax ${city.name}-${hub.name}`,
      crowds: true,
      payback,
      total,
      build: () => {
        if (!ensureCash(total + reserve())) return false;
        if (!ok(commands.buildTrack(state, leg.path))) return false;
        if (
          !ok(commands.buildStation(state, leg.ta, ta)) ||
          !ok(commands.buildStation(state, leg.tb, tb))
        )
          return false;
        const a = state.stations.find((s) => s.tile === leg.ta)!;
        const b = state.stations.find((s) => s.tile === leg.tb)!;
        shed(a);
        const line: Line = {
          kind: "pax",
          stops: [a, b],
          cities: [city, hub],
          cargo: "passengers",
          trains: [],
          path: leg.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth: 0,
        };
        lines.push(line);
        connected.add(city.id);
        connected.add(hub.id);
        for (let i = 0; i < trainsNow; i++) addTrain(line);
        return true;
      },
    };
  }

  /** A new town on the way: extend the line whose far end is nearest (the owner's multi-stop lines). */
  function extendProject(city: City): Project | null {
    const maxStops = separateLines ? 3 : 5; // Phase 96: a second line instead of one ever longer one
    let best: { line: Line; d: number; front: boolean } | undefined;
    for (const line of lines) {
      if (line.kind !== "pax" || line.feeder) continue;
      const end = line.cities[line.cities.length - 1]!;
      const d = dist(cityCentre(end), cityCentre(city));
      if (d <= extendReach && line.stops.length < maxStops && (!best || d < best.d))
        best = { line, d, front: false };
      // Phase 87 (connect goals, off by default): a line can also grow from its first stop
      if (extendFront) {
        const first = line.cities[0]!;
        const d0 = dist(cityCentre(first), cityCentre(city));
        if (d0 <= extendReach && line.stops.length < maxStops && (!best || d0 < best.d))
          best = { line, d: d0, front: true };
      }
    }
    if (!best) return null;
    const key = `ext${city.id}-${best.line.stops[0]!.id}${best.front ? "f" : ""}`;
    if (failed.has(key)) return null;
    const line = best.line;
    const front = best.front;
    const endStation = front ? line.stops[0]! : line.stops[line.stops.length - 1]!;
    const leg = planLeg([endStation.tile], cityTilesToward(city, endStation.tile));
    if (!leg) {
      failed.add(key);
      return null;
    }
    const type: StationType = "station";
    const total = leg.trackCost + stationCost(leg.tb, type);
    // the extension adds the new town's traffic to every train of the line: judge it as a line of its own length
    const loco = bestPaxLoco(
      [city, line.cities[front ? 0 : line.cities.length - 1]!],
      dist(leg.ta, leg.tb),
    );
    let profit =
      loco.profit * Math.max(1, line.trains.length) - lineUpkeepPerYear(leg.edges, [type], total);
    if (readsDemand) {
      // the people between the new town and every town of the line, as far as the line's trains have seats for them
      let people = 0;
      line.stops.forEach((st, i) => {
        const other = line.cities[i]!;
        const d = dist(st.tile, leg.tb);
        const fare = estimatePayback(state, locomotiveById(loco.id)!, 4, d).fullCarFare!;
        people +=
          CAUGHT *
          12 *
          PARTY_SIZE *
          (fare / CARGO.passengers.capacity) *
          legDemandPerMonth(
            [
              { city, tile: leg.tb, type },
              { city: other, tile: st.tile, type: st.type },
            ],
            d,
          );
      });
      const seats =
        Math.max(1, line.trains.length) *
        estimatePayback(state, locomotiveById(loco.id)!, 5, dist(leg.ta, leg.tb)).revenue;
      profit = Math.min(people, seats) - lineUpkeepPerYear(leg.edges, [type], total);
    }
    const payback = profit > 0 ? total / profit : Infinity;
    return {
      label: `extend ${city.name}`,
      crowds: true,
      payback,
      total,
      build: () => {
        if (!ensureCash(total + reserve())) return false;
        if (!ok(commands.buildTrack(state, leg.path))) return false;
        if (!ok(commands.buildStation(state, leg.tb, type))) return false;
        const st = state.stations.find((s) => s.tile === leg.tb)!;
        if (front) {
          line.stops.unshift(st);
          line.cities.unshift(city);
        } else {
          line.stops.push(st);
          line.cities.push(city);
        }
        connected.add(city.id);
        line.trains.forEach((id, i) => setLineOrders(line, id, i));
        return true;
      },
    };
  }

  /** Phase 109 (`setThroughLines`): what a passenger line through `cities` earns a year with `n` trains, before track and stations: the people of
   * every pair of its towns, as far as the trains have seats and come before the people give up (they wait `MAX_WAIT_DAYS`). */
  function lineIncome(
    ends: ReadonlyArray<{ city: City; tile: number; type: StationType }>,
    locoId: string,
    cars: number,
    n: number,
  ): number {
    const l = locomotiveById(locoId)!;
    let tiles = 0;
    let fares = 0;
    for (let i = 0; i < ends.length; i++) {
      const a = ends[i]!;
      if (i > 0) tiles += dist(ends[i - 1]!.tile, a.tile);
      for (const b of ends.slice(i + 1)) {
        const d = dist(a.tile, b.tile);
        const fare = estimatePayback(state, l, cars, d).fullCarFare!;
        fares +=
          12 * PARTY_SIZE * (fare / CARGO.passengers.capacity) * legDemandPerMonth([a, b], d);
      }
    }
    const whole = estimatePayback(state, l, cars, tiles);
    const round = roundTripDaysOf(l, cars, tiles, ends.length);
    const caught = Math.min(1, (economy.MAX_WAIT_DAYS * n) / round);
    return Math.min(n * whole.revenue, fares * caught) - n * whole.costs;
  }

  /** Phase 109: the lines grow from either end to the town that adds the most, with the trains the longer line needs. */
  function throughProjects(): Project[] {
    const out: Project[] = [];
    for (const line of lines) {
      if (line.kind !== "pax" || line.feeder || line.stops.length >= THROUGH_STOPS) continue;
      if (line.trains.length === 0) continue;
      const ends = line.stops.map((st, i) => ({
        city: line.cities[i]!,
        tile: st.tile,
        type: st.type,
      }));
      const locoId = line.locoId ?? bestPaxLoco(line.cities, lineDistance(line)).id;
      const cars = paxConsist(locoId, lineCarCount(line)).length;
      const price = commands.computeBuyTrainPlan(state, locoId, paxConsist(locoId, cars)).cost;
      const now = lineIncome(ends, locoId, cars, line.trains.length);
      const picks: Array<{ city: City; front: boolean; score: number }> = [];
      for (const front of [false, true]) {
        const end = line.cities[front ? 0 : line.cities.length - 1]!;
        const before = line.cities[front ? 1 : line.cities.length - 2]!;
        for (const c of state.cities) {
          if (c.tiles.length === 0 || c.population < 4_000 || line.cities.includes(c)) continue;
          if (joined(c, line)) continue;
          const d = dist(cityCentre(end), cityCentre(c));
          if (d < 8 || d > MAX_LINE_TILES) continue;
          // a line does not double back
          if (dist(cityCentre(before), cityCentre(c)) < dist(cityCentre(before), cityCentre(end)))
            continue;
          let worth = 0;
          for (const o of line.cities) {
            const far = dist(cityCentre(o), cityCentre(c));
            worth += far * routeDemandPerMonth(o.population, c.population, far, year());
          }
          picks.push({ city: c, front, score: worth / (d + 10) });
        }
      }
      picks.sort((p, q) => q.score - p.score);
      for (const { city, front } of picks.slice(0, 3)) {
        const key = `thr${city.id}-${line.stops[0]!.id}-${line.stops.length}${front ? "f" : ""}`;
        if (failed.has(key)) continue;
        const endStation = front ? line.stops[0]! : line.stops[line.stops.length - 1]!;
        const leg = planLeg([endStation.tile], cityTilesToward(city, endStation.tile));
        if (!leg) {
          failed.add(key);
          continue;
        }
        const type: StationType = "station";
        const stop = { city, tile: leg.tb, type };
        const next = front ? [stop, ...ends] : [...ends, stop];
        const fixed = leg.trackCost + stationCost(leg.tb, type);
        const upkeep = lineUpkeepPerYear(leg.edges, [type], fixed);
        let best = { more: 0, total: fixed, payback: Infinity };
        for (let more = 0; more <= 3; more++) {
          const gain = lineIncome(next, locoId, cars, line.trains.length + more) - now - upkeep;
          const total = fixed + more * price;
          if (gain > 0 && total / gain < best.payback)
            best = { more, total, payback: total / gain };
        }
        if (!Number.isFinite(best.payback)) continue;
        out.push({
          label: `through ${line.cities.map((c) => c.name).join("-")} ${front ? "<" : ">"} ${city.name} +${best.more}`,
          payback: best.payback,
          total: best.total,
          build: () => {
            if (!ensureCash(best.total + reserve())) return false;
            if (!ok(commands.buildTrack(state, leg.path))) return false;
            if (!ok(commands.buildStation(state, leg.tb, type))) return false;
            const st = state.stations.find((x) => x.tile === leg.tb)!;
            if (front) {
              line.stops.unshift(st);
              line.cities.unshift(city);
            } else {
              line.stops.push(st);
              line.cities.push(city);
            }
            (line.legs ??= [line.path]).push(leg.path);
            line.doubled = false;
            line.samples = 0;
            line.blocked = 0;
            connected.add(city.id);
            line.trains.forEach((id, i) => setLineOrders(line, id, i));
            for (let i = 0; i < best.more; i++) addTrain(line);
            return true;
          },
        });
      }
    }
    return out;
  }
  /** Whether a line already carries people between `city` and one of the towns of `line`. */
  const joined = (city: City, line: Line): boolean =>
    lines.some(
      (l) =>
        l !== line &&
        l.kind === "pax" &&
        l.cities.includes(city) &&
        l.cities.some((c) => line.cities.includes(c)),
    );

  function feederProject(city: City): Project | null {
    let best: { line: Line; st: Station; hubCity: City; d: number } | undefined;
    for (const line of lines) {
      if (line.kind !== "pax") continue;
      line.stops.forEach((st, i) => {
        const hubCity = line.cities[i];
        if (!hubCity || hubCity.population < 12_000) return;
        const d = dist(cityCentre(city), st.tile);
        if (d >= 6 && d <= 35 && (!best || d < best.d)) best = { line, st, hubCity, d };
      });
    }
    if (!best) return null;
    const key = `feed${city.id}-${best.st.id}`;
    if (failed.has(key)) return null;
    const { st: hubSt, hubCity } = best;
    const leg = planLeg([hubSt.tile], cityTilesToward(city, hubSt.tile));
    if (!leg) {
      failed.add(key);
      return null;
    }
    const type: StationType = "station";
    const d = dist(leg.ta, leg.tb);
    const cars = Math.min(4, paxCars([city, hubCity]));
    const loco = bestPaxLoco([city, hubCity], d, cars);
    const fixed = leg.trackCost + stationCost(leg.tb, type);
    const consist = paxConsist(loco.id, cars);
    const trainCost = commands.computeBuyTrainPlan(state, loco.id, consist).cost;
    const total = fixed + trainCost;
    const supply = Math.min(1, city.population / 8_000);
    const profit = loco.revenue * supply - loco.costs - lineUpkeepPerYear(leg.edges, [type], fixed);
    let payback = profit > 0 ? total / profit : Infinity;
    if (readsDemand) {
      const demand = legDemandPerMonth(
        [
          { city: hubCity, tile: hubSt.tile, type: hubSt.type },
          { city, tile: leg.tb, type },
        ],
        d,
      );
      const upkeep = lineUpkeepPerYear(leg.edges, [type], fixed);
      payback = planPaxTrains(demand, d, cars, fixed, upkeep, 1).payback;
    }
    return {
      label: `feeder ${city.name}-${hubCity.name}`,
      crowds: true,
      payback,
      total,
      build: () => {
        if (!ensureCash(total + reserve())) return false;
        if (!ok(commands.buildTrack(state, leg.path))) return false;
        if (!ok(commands.buildStation(state, leg.tb, type))) return false;
        const b = state.stations.find((x) => x.tile === leg.tb)!;
        const line: Line = {
          kind: "pax",
          stops: [hubSt, b],
          cities: [hubCity, city],
          cargo: "passengers",
          trains: [],
          path: leg.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth: 0,
          cars,
          feeder: true,
        };
        lines.push(line);
        connected.add(city.id);
        addTrain(line);
        return true;
      },
    };
  }

  /** Phase 77: the long-haul chain (silver ore -> smelter -> mint; uranium from 1940) as one project: two long legs, a
   * terminal at each end of each, full-load waits, and trains sized to the mine's output. The ore pays nothing itself; the
   * bars pay on arrival for the distance from the mine (cargo.ts `chainLeg`). */
  let chainBuilt = false;
  /** Phase 82: a chain that cannot be planned now (lines built since block the corridor) is retried later, not given up. */
  let chainRetryAt = 0;
  function chainProject(): Project | null {
    if (process.env["CHAINDBG"])
      console.log(
        "CHAIN call",
        year(),
        "built",
        chainBuilt,
        "failed",
        failed.has("chain"),
        "lines",
        lines.length,
      );
    if (chainBuilt || failed.has("chain") || state.ticks < chainRetryAt) return null;
    const def = longHaulChainFor(state.startYear);
    const chain = LONG_HAUL_CHAINS[def.id];
    const mine = state.industries.find((i) => i.type === chain.mine);
    const plant = state.industries.find((i) => i.type === chain.processor);
    const sink = state.industries.find((i) => i.type === chain.sink);
    if (process.env["CHAINDBG"]) console.log("CHAIN null at", 2, year());
    if (!mine || !plant || !sink) return null;
    const ore: CargoType = def.id === "silver" ? "silverOre" : "uraniumOre";
    const bars: CargoType = def.id === "silver" ? "silverBars" : "enrichedUranium";
    if (process.env["CHAINDBG"]) console.log("CHAIN null at", 3, year());
    if (CARGO[ore].era > year()) return null;
    const out = state.industryEconomy.get(mine.id)?.monthlyOutput[ore] ?? 0;
    if (process.env["CHAINDBG"]) console.log("CHAIN null at", 4, year());
    if (out <= 0) return null;
    const legA = planLeg(
      freeAround(indTile(mine), indTile(plant), 2),
      freeAround(indTile(plant), indTile(mine), 2),
    );
    if (!legA) {
      if (goalLabels.length > 0) chainRetryAt = state.ticks + 90 * DAY;
      else failed.add("chain");
      if (process.env["CHAINDBG"]) console.log("CHAIN null at", 5, year());
      return null;
    }
    const legB = planLeg(
      freeAround(indTile(plant), indTile(sink), 3).filter((t) => dist(t, legA.tb) > 1.5),
      freeAround(indTile(sink), indTile(plant), 2),
      goalLabels.length > 0 ? 8 : 2,
    );
    if (!legB) {
      if (goalLabels.length > 0) chainRetryAt = state.ticks + 90 * DAY;
      else failed.add("chain");
      if (process.env["CHAINDBG"]) console.log("CHAIN null at", 6, year());
      return null;
    }
    const dA = dist(legA.ta, legA.tb);
    const dB = dist(legB.ta, legB.tb);
    const oreLoads = out / CARGO[ore].capacity;
    const barLoads =
      (out * (INDUSTRIES[plant.type].produces[bars] ?? 0)) /
      Math.max(1, INDUSTRIES[plant.type].consumes[ore] ?? 1) /
      CARGO[bars].capacity;
    const pickA = bestFreightLoco(ore, dA, oreLoads * 12);
    const pickB = bestFreightLoco(bars, dB, barLoads * 12);
    if (process.env["CHAINDBG"]) console.log("CHAIN null at", 7, year());
    if (!pickA || !pickB) return null;
    const tpd = (loco: string): number =>
      (locomotiveById(loco)!.maxSpeedKmh * 0.8 * AVERAGE_SPEED_SHARE) / KMH_PER_TILE_PER_DAY;
    const trainsFor = (loads: number, cars: number, d: number, loco: string): number =>
      Math.max(1, Math.min(4, Math.ceil(loads / (cars * (30 / (2 * (d / tpd(loco)) + 6))))));
    const nA = trainsFor(oreLoads, pickA.cars, dA, pickA.id);
    const nB = trainsFor(barLoads, pickB.cars, dB, pickB.id);
    const big: StationType = year() >= 1870 ? "terminal" : "station";
    const costA = commands.computeBuyTrainPlan(state, pickA.id, Array(pickA.cars).fill(ore)).cost;
    const costB = commands.computeBuyTrainPlan(state, pickB.id, Array(pickB.cars).fill(bars)).cost;
    const stations =
      stationCost(legA.ta, big) +
      stationCost(legA.tb, big) +
      stationCost(legB.ta, big) +
      stationCost(legB.tb, "station");
    const track = legA.trackCost + legB.trackCost;
    const total = track + stations + nA * costA + nB * costB;
    const dTotal = dist(indTile(mine), indTile(sink));
    const kmh = Math.min(
      locomotiveById(pickB.id)!.maxSpeedKmh,
      locomotiveById(pickA.id)!.maxSpeedKmh,
    );
    const days = ((dA + dB) / tpd(pickB.id)) * 1.25 + 8;
    const fare = computeRevenue(state, bars, dTotal, days, kmh);
    const delivered = Math.min(
      barLoads * 12,
      nB * pickB.cars * 12 * (30 / (2 * (dB / tpd(pickB.id)) + 6)),
    );
    const revenue = delivered * fare;
    const profit =
      revenue -
      nA * pickA.costs -
      nB * pickB.costs -
      lineUpkeepPerYear(legA.edges + legB.edges, [big, big, big, "station"], track + stations);
    const payback = profit > 0 ? total / profit : Infinity;
    return {
      label: `chain ${def.id} (${Math.round(dA)}+${Math.round(dB)} tiles, ${nA}+${nB} trains)`,
      payback,
      total,
      build: () => {
        if (!ensureCash(total + reserve())) return false;
        if (!ok(commands.buildTrack(state, legA.path))) return false;
        if (
          !ok(commands.buildStation(state, legA.ta, big)) ||
          !ok(commands.buildStation(state, legA.tb, big))
        )
          return false;
        const a = state.stations.find((x) => x.tile === legA.ta)!;
        const b = state.stations.find((x) => x.tile === legA.tb)!;
        shed(a);
        chainBuilt = true;
        const oreLine: Line = {
          kind: "freight",
          stops: [a, b],
          cities: [],
          cargo: ore,
          trains: [],
          path: legA.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth: oreLoads,
          cars: pickA.cars,
          chain: true,
        };
        lines.push(oreLine);
        servedIndustries.add(mine.id);
        for (let i = 0; i < nA; i++) addTrain(oreLine);
        // the second leg is planned again: the first leg's track and stations are on the map now
        const again = planLeg(
          freeAround(indTile(plant), indTile(sink), 3).filter((t) => dist(t, legA.tb) > 1.5),
          freeAround(indTile(sink), indTile(plant), 2),
        );
        if (!again) return true;
        if (!ok(commands.buildTrack(state, again.path))) return true;
        if (
          !ok(commands.buildStation(state, again.ta, big)) ||
          !ok(commands.buildStation(state, again.tb, "station"))
        )
          return true;
        const c = state.stations.find((x) => x.tile === again.ta)!;
        const e = state.stations.find((x) => x.tile === again.tb)!;
        shed(c);
        const barLine: Line = {
          kind: "freight",
          stops: [c, e],
          cities: [],
          cargo: bars,
          trains: [],
          path: again.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth: barLoads,
          cars: pickB.cars,
          chain: true,
        };
        lines.push(barLine);
        for (let i = 0; i < nB; i++) addTrain(barLine);
        return true;
      },
    };
  }

  /** Phase 82b: the scenario solver's chain layout. ONE station at the smelter (two would split its output and half the bars
   * would rot): the bars line smelter -> mint is built first, the ore line joins it a few tiles from the smelter station
   * (a junction) and its trains reverse in the station. */
  function chainOneStation(): Project | null {
    if (chainBuilt || state.ticks < chainRetryAt) return null;
    const def = longHaulChainFor(state.startYear);
    const chain = LONG_HAUL_CHAINS[def.id];
    const mine = state.industries.find((i) => i.type === chain.mine);
    const plant = state.industries.find((i) => i.type === chain.processor);
    const sink = state.industries.find((i) => i.type === chain.sink);
    if (!mine || !plant || !sink) return null;
    const ore: CargoType = def.id === "silver" ? "silverOre" : "uraniumOre";
    const bars: CargoType = def.id === "silver" ? "silverBars" : "enrichedUranium";
    if (CARGO[ore].era > year()) return null;
    const out = state.industryEconomy.get(mine.id)?.monthlyOutput[ore] ?? 0;
    if (process.env["CHAINDBG"]) console.log("CHAIN1 start", year(), "out", out);
    if (out <= 0) return null;
    const legB = planLeg(
      freeAround(indTile(plant), indTile(sink), 2),
      freeAround(indTile(sink), indTile(plant), 2),
      8,
    );
    const joins = (leg: Leg): number[] =>
      [4, 6, 8, 12, 16, 24, 32].map((k) => leg.path[k]).filter((t): t is number => t !== undefined);
    // the ore line has its own track and its own station at the smelter: no shared line, no shared platform, so no deadlock
    // (a single line shared by ore and bar trains jammed for years). The smelter's bars are split between the two stations
    // that cover it, and half of them are lost; the other half is plenty (the smelter makes 40 t a month).
    const oreEnd = (): number[] =>
      freeAround(indTile(plant), indTile(mine), 2).filter((t) => dist(t, legB!.ta) > 2.5);
    // dev flag CHAIN_ONE=1: the solver's layout (one smelter station, the ore line joining the bars line at the cheapest junction)
    const one = process.env["CHAIN_ONE"] === "1";
    const sampleTiles = (tiles: number[], n: number): number[] => {
      const cap = tiles.slice(0, 24);
      const step = Math.max(1, Math.floor(cap.length / n));
      return cap.filter((_, i) => i % step === 0).slice(0, n);
    };
    const legA = !legB
      ? null
      : one
        ? cheapestLeg(sampleTiles(freeAround(indTile(mine), indTile(plant), 2), 4), joins(legB))
        : planLeg(freeAround(indTile(mine), indTile(plant), 2), oreEnd(), 8);
    if (process.env["CHAINDBG"]) console.log("CHAIN1", year(), "legB", !!legB, "legA", !!legA);
    if (!legB || !legA) {
      chainRetryAt = state.ticks + 90 * DAY;
      return null;
    }
    const dA = dist(legA.ta, legA.tb);
    const dB = dist(legB.ta, legB.tb);
    const oreLoads = out / CARGO[ore].capacity;
    const barLoads =
      (out * (INDUSTRIES[plant.type].produces[bars] ?? 0)) /
      Math.max(1, INDUSTRIES[plant.type].consumes[ore] ?? 1) /
      CARGO[bars].capacity;
    const pickA0 = bestFreightLoco(ore, dA, oreLoads * 12);
    const pickB0 = bestFreightLoco(bars, dB, barLoads * 12);
    if (!pickA0 || !pickB0) return null;
    // the solver's plan: the fastest freight engine, four cars
    // (the solver's `pickLoco`: among the engines that can pull four cars, the fastest)
    const haulers = freightLocos().filter((l) => l.maxCars >= 4);
    const fast = [...(haulers.length > 0 ? haulers : freightLocos())].sort(
      (p, q) => q.maxSpeedKmh - p.maxSpeedKmh || q.maxCars - p.maxCars,
    )[0]!;
    const fastCars = Math.min(fast.maxCars, 4);
    const pickA = { ...pickA0, id: fast.id, cars: fastCars };
    const pickB = { ...pickB0, id: fast.id, cars: fastCars };
    const tpd = (loco: string): number =>
      (locomotiveById(loco)!.maxSpeedKmh * 0.8 * AVERAGE_SPEED_SHARE) / KMH_PER_TILE_PER_DAY;
    const nA = 2; // the solver's plan starts with two ore trains and grows to four
    const nB = 1;
    // plain stations: a terminal at the shared smelter blocks the ore trains while a bar train waits there for its full load
    const big: StationType = "station";
    const carsA = pickA.cars;
    const carsB = pickB.cars;
    const costA = commands.computeBuyTrainPlan(state, pickA.id, Array(carsA).fill(ore)).cost;
    const costB = commands.computeBuyTrainPlan(state, pickB.id, Array(carsB).fill(bars)).cost;
    const stations =
      stationCost(legB.ta, big) +
      stationCost(legB.tb, "station") +
      stationCost(legA.ta, big) +
      (one ? 0 : stationCost(legA.tb, big));
    const track = legA.trackCost + legB.trackCost;
    // the ore and bar trains are bought inside the build; leave room for two more of each
    const total = track + stations + nA * costA + nB * costB;
    const dTotal = dist(indTile(mine), indTile(sink));
    const kmh = Math.min(
      locomotiveById(pickB.id)!.maxSpeedKmh,
      locomotiveById(pickA.id)!.maxSpeedKmh,
    );
    const days = ((dA + dB) / tpd(pickB.id)) * 1.25 + 8;
    const fare = computeRevenue(state, bars, dTotal, days, kmh);
    const delivered = Math.min(
      barLoads * 12,
      nB * pickB.cars * 12 * (30 / (2 * (dB / tpd(pickB.id)) + 6)),
    );
    const profit =
      delivered * fare -
      nA * pickA.costs -
      nB * pickB.costs -
      lineUpkeepPerYear(legA.edges + legB.edges, [big, big, "station"], track + stations);
    return {
      label: `chain ${def.id} one station (${Math.round(dA)}+${Math.round(dB)} tiles, ${nA}+${nB} trains)`,
      payback: profit > 0 ? total / profit : Infinity,
      total,
      build: () => {
        if (!ensureCash(total + reserve())) return false;
        if (!ok(commands.buildTrack(state, legB.path))) return false;
        if (
          !ok(commands.buildStation(state, legB.ta, big)) ||
          !ok(commands.buildStation(state, legB.tb, "station"))
        )
          return false;
        const smelter = state.stations.find((x) => x.tile === legB.ta)!;
        const mint = state.stations.find((x) => x.tile === legB.tb)!;
        shed(smelter);
        chainBuilt = true;
        const barLine: Line = {
          kind: "freight",
          stops: [smelter, mint],
          cities: [],
          cargo: bars,
          trains: [],
          path: legB.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth: barLoads,
          cars: pickB.cars,
          locoId: fast.id,
          maxWaitDays: one ? 12 : 120,
          chain: true,
        };
        lines.push(barLine);
        // the ore line is planned again now that the bars line's track is on the map
        const again = one
          ? cheapestLeg(sampleTiles(freeAround(indTile(mine), indTile(plant), 2), 4), joins(legB))
          : planLeg(freeAround(indTile(mine), indTile(plant), 2), oreEnd(), 8);
        if (!again || !ok(commands.buildTrack(state, again.path))) {
          for (let i = 0; i < Math.min(nB, 2); i++) addTrain(barLine);
          return true;
        }
        if (!ok(commands.buildStation(state, again.ta, big))) return true;
        if (!one && !ok(commands.buildStation(state, again.tb, big))) return true;
        const m = state.stations.find((x) => x.tile === again.ta)!;
        const oreAtSmelter = one ? smelter : state.stations.find((x) => x.tile === again.tb)!;
        shed(m);
        const oreLine: Line = {
          kind: "freight",
          stops: [m, oreAtSmelter],
          cities: [],
          cargo: ore,
          trains: [],
          path: again.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth: oreLoads,
          cars: pickA.cars,
          ...(one ? { maxWaitDays: 12 } : {}),
          locoId: fast.id,
          chain: true,
        };
        lines.push(oreLine);
        servedIndustries.add(mine.id);
        // ore trains first (they are the supply; bar trains with nothing to haul are idle), then a few bar trains
        for (let i = 0; i < nA; i++) addTrain(oreLine);
        for (let i = 0; i < Math.min(nB, 2); i++) addTrain(barLine);
        return true;
      },
    };
  }

  /** Sinks that take `cargo`: processors that consume it, and towns whose tiles accept it. */
  function sinksFor(
    cargo: CargoType,
    from: Industry,
  ): Array<{ tile: number; d: number; city?: City; ind?: Industry }> {
    const out: Array<{ tile: number; d: number; city?: City; ind?: Industry }> = [];
    const gd = goalDeliver;
    if (gd && cargo === gd.cargo) {
      const target = state.cities.find((c) => c.name === gd.city);
      if (target)
        return state.industries
          .filter(
            (i) =>
              i.id !== from.id &&
              // the docks: a port next to the city takes the cargo (it is exported), as do the consumers of it
              ((INDUSTRIES[i.type].consumes[cargo] ?? 0) > 0 || i.type === "port") &&
              dist(indTile(i), cityCentre(target)) <= gd.within,
          )
          .map((i) => ({ tile: indTile(i), d: dist(indTile(i), indTile(from)), ind: i }))
          .filter((x) => x.d >= 4)
          .sort((p, q) => p.d - q.d);
    }
    for (const i of state.industries) {
      // Phase 100: a port buys any freight for export (the player who reads the station's list knows)
      const exported = readsDemand && i.type === "port" && cargo !== "goods";
      if (i.id === from.id || (!exported && (INDUSTRIES[i.type].consumes[cargo] ?? 0) <= 0))
        continue;
      out.push({ tile: indTile(i), d: dist(indTile(i), indTile(from)), ind: i });
    }
    for (const c of state.cities) {
      if (c.tiles.length === 0 || c.population < 4_000) continue;
      if (cityTileAcceptance(c.tier, year())[cargo] === undefined) continue;
      out.push({ tile: cityCentre(c), d: dist(cityCentre(c), indTile(from)), city: c });
    }
    return out.filter((s) => s.d >= 12 && s.d <= MAX_LINE_TILES).sort((p, q) => p.d - q.d);
  }

  /** Phase 90: by default (FREIGHT_SINK=nearest restores the old rule) the bot weighs several buyers for a producer's cargo (spread over the distances in range)
   * and take the one with the best payback; the default is the nearest buyer, as before (a short haul pays little: the fare
   * grows with distance while the loading and the train's fixed costs do not). */
  function freightProject(prod: Industry, cargo: CargoType, output: number): Project | null {
    const bias = Number(process.env["FREIGHT_BIAS"] ?? 0.35); // Phase 90 bench: <1 ranks freight ahead, as a player who wants it would
    if (bias !== 1 && !readsDemand) {
      const p = freightProjectBest(prod, cargo, output);
      return p ? { ...p, payback: p.payback * bias } : null;
    }
    return freightProjectBest(prod, cargo, output);
  }

  function freightProjectBest(prod: Industry, cargo: CargoType, output: number): Project | null {
    if (process.env["FREIGHT_SINK"] === "nearest") return freightProjectTo(prod, cargo, output, 0);
    const n = sinksFor(cargo, prod).length;
    const picks = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1])].filter(
      (i) => i >= 0 && i < n,
    );
    let best: Project | null = null;
    for (const i of picks) {
      const p = freightProjectTo(prod, cargo, output, i);
      if (p && (!best || p.payback < best.payback)) best = p;
    }
    return best;
  }

  /** Phase 95: works that need another input which none of the lines brings: they fill up with `cargo` and then refuse it. */
  function lacksPartner(ind: Industry, cargo: CargoType): boolean {
    const def = INDUSTRIES[ind.type];
    if (def.recipeMode !== "all") return false;
    const tile = indTile(ind);
    return (Object.keys(def.consumes) as CargoType[]).some(
      (c) => c !== cargo && !lines.some((l) => l.cargo === c && dist(l.stops[1]!.tile, tile) <= 4),
    );
  }

  function freightProjectTo(
    prod: Industry,
    cargo: CargoType,
    output: number,
    sinkIndex: number,
  ): Project | null {
    const key = sinkIndex === 0 ? `fr${prod.id}-${cargo}` : `fr${prod.id}-${cargo}-${sinkIndex}`;
    if (failed.has(key)) return null;
    const sink = sinksFor(cargo, prod)[sinkIndex];
    if (!sink) return null;
    if ((separateLines || heedsNeeds) && sink.ind && lacksPartner(sink.ind, cargo)) return null;
    const carloadsPerMonth = output / CARGO[cargo].capacity;
    if (carloadsPerMonth < 1.5) return null;
    const from = freeAround(indTile(prod), sink.tile, 2);
    const to = sink.ind
      ? freeAround(sink.tile, indTile(prod), 2)
      : cityTilesToward(sink.city!, indTile(prod));
    const leg = planLeg(from, to);
    if (!leg) {
      failed.add(key);
      return null;
    }
    const d = dist(leg.ta, leg.tb);
    const big = carloadsPerMonth >= 8;
    const srcType: StationType = big && year() >= 1870 ? "terminal" : "station";
    const dstType: StationType = big && year() >= 1870 ? "terminal" : "station";
    const loco = bestFreightLoco(cargo, d, carloadsPerMonth * 12);
    if (!loco || !Number.isFinite(loco.payback)) return null;
    const consist = Array(loco.cars).fill(cargo) as CargoType[];
    const trainCost = commands.computeBuyTrainPlan(state, loco.id, consist).cost;
    const total =
      leg.trackCost +
      stationCost(leg.ta, srcType) +
      stationCost(leg.tb, dstType) +
      yardCost(cargo) +
      trainCost;
    const profit =
      loco.profit - lineUpkeepPerYear(leg.edges, [srcType, dstType], total - trainCost);
    const payback = profit > 0 ? total / profit : Infinity;
    return {
      label: `freight ${cargo} ${INDUSTRIES[prod.type].name}`,
      payback,
      total,
      build: () => {
        if (!ensureCash(total + reserve())) return false;
        if (!ok(commands.buildTrack(state, leg.path))) return false;
        if (
          !ok(commands.buildStation(state, leg.ta, srcType)) ||
          !ok(commands.buildStation(state, leg.tb, dstType))
        )
          return false;
        const a = state.stations.find((s) => s.tile === leg.ta)!;
        const b = state.stations.find((s) => s.tile === leg.tb)!;
        shed(a);
        const line: Line = {
          kind: "freight",
          stops: [a, b],
          cities: [],
          cargo,
          trains: [],
          path: leg.path,
          doubled: false,
          samples: 0,
          blocked: 0,
          carloadsPerMonth,
        };
        lines.push(line);
        servedIndustries.add(prod.id);
        // livestock only loads where there are pens; a player reads that on the station
        if (readsDemand && cargo === "livestock")
          commands.buildImprovement(state, a.id, "livestockPens");
        addTrain(line);
        return true;
      },
    };
  }

  /** Phase 95: the eight pairs of unserved towns (population 6,000+) with the most passenger-tiles, as a player reading the map sees. */
  function separateProjects(): Project[] {
    const free = state.cities.filter(
      (c) => c.tiles.length > 0 && c.population >= 6_000 && !connected.has(c.id),
    );
    return free
      .flatMap((a) => free.filter((b) => b.id > a.id).map((b) => ({ a, b })))
      .map(({ a, b }) => {
        const d = dist(cityCentre(a), cityCentre(b));
        return { a, b, d, score: (lineDemandPerMonth([a, b]) * d) / (d + 20) };
      })
      .filter((x) => x.d >= 10 && x.d <= MAX_LINE_TILES)
      .sort((p, q) => q.score - p.score)
      .slice(0, 8)
      .flatMap((x) => paxProject(x.a, x.b) ?? []);
  }

  /** The producers with the most to carry that no line serves yet. */
  function freightProjects(): Project[] {
    const producers = state.industries
      .filter((i) => !servedIndustries.has(i.id) && INDUSTRY_TYPES.includes(i.type))
      .flatMap((i) => {
        const econ = state.industryEconomy.get(i.id);
        return (Object.keys(INDUSTRIES[i.type].produces) as CargoType[]).map((c) => ({
          i,
          c,
          // works without their inputs make nothing yet: the good player reads that on the industry
          out: econ?.monthlyOutput[c] ?? (readsDemand ? 0 : (INDUSTRIES[i.type].produces[c] ?? 0)),
        }));
      })
      .filter((p) => p.c !== "goods" || p.i.type !== "port")
      .filter((p) => CARGO[p.c].era <= year() && !CARGO[p.c].chainLeg)
      .sort((p, q) => q.out / CARGO[q.c].capacity - p.out / CARGO[p.c].capacity)
      // the good player looks at three sources of every cargo somebody buys: coal and ore mines alone would fill the list
      .filter((p, k, all) =>
        readsDemand
          ? all
              .filter((q) => q.c === p.c && q.out > 0 && sinksFor(q.c, q.i).length > 0)
              .slice(0, 3)
              .includes(p)
          : k < 4,
      );
    return producers.flatMap((p) => freightProject(p.i, p.c, p.out) ?? []);
  }

  function bootstrapProjects(): Project[] {
    const cities = state.cities
      .filter((c) => c.tiles.length > 0)
      .sort((p, q) => q.population - p.population)
      .slice(0, 10);
    const out: Project[] = [];
    for (const a of cities)
      for (const b of cities) {
        const d = dist(cityCentre(a), cityCentre(b));
        if (a.id >= b.id || d > MAX_LINE_TILES || d < 8) continue;
        const p = paxProject(a, b);
        if (p) out.push(p);
      }
    return out;
  }

  let candidateCache: { tick: number; projects: Project[] } | null = null;
  function candidates(): Project[] {
    // ranked once a month: the pathfinding for a dozen candidates is the bot's main cost
    if (candidateCache && state.ticks - candidateCache.tick < 30 * DAY)
      return candidateCache.projects;
    // Phase 82: a rollout may plan only so many times (planning is the bot's main cost); after that it only operates
    if (candidateBudget <= 0) {
      candidateCache = { tick: state.ticks, projects: [] };
      return [];
    }
    candidateBudget--;
    const projects: Project[] = [];
    const hubs = state.cities.filter((c) => connected.has(c.id) && c.tiles.length > 0);
    if (hubs.length === 0) {
      projects.push(...bootstrapProjects());
      if (readsDemand) projects.push(...freightProjects());
    } else {
      const towns = state.cities
        .filter((c) => c.tiles.length > 0 && c.population >= 6_000 && !connected.has(c.id))
        .map((c) => {
          const hub = hubs.reduce((b, h) =>
            dist(cityCentre(h), cityCentre(c)) < dist(cityCentre(b), cityCentre(c)) ? h : b,
          );
          const d = dist(cityCentre(hub), cityCentre(c));
          return { c, hub, d, score: (c.population + 0.5 * hub.population) / (d + 6) };
        })
        .filter((x) => x.d <= MAX_LINE_TILES)
        .sort((p, q) => q.score - p.score)
        .slice(0, 3);
      if (throughLines) projects.push(...throughProjects(), ...doubleProjects());
      for (const t of towns) {
        const e = throughLines ? null : extendProject(t.c);
        if (e) projects.push(e);
        const p = paxProject(t.c, t.hub);
        if (p) projects.push(p);
      }
      if (separateLines) projects.push(...separateProjects());
      // Phase 77: feeders from the towns not yet on a line (small ones too) into the nearest big station
      const feederTowns = state.cities
        .filter((c) => c.tiles.length > 0 && c.population >= 1_500 && !connected.has(c.id))
        .map((c) => ({ c, near: Math.min(...hubs.map((h) => dist(cityCentre(h), cityCentre(c)))) }))
        .filter((x) => x.near <= 40)
        .sort((p, q) => q.c.population / (q.near + 8) - p.c.population / (p.near + 8))
        .slice(0, 3);
      for (const t of feederTowns) {
        const f = feederProject(t.c);
        if (f) projects.push(f);
      }
      const ch = goalLabels.includes("chain") ? chainOneStation() : chainProject();
      if (ch) projects.push(ch);
      projects.push(...freightProjects());
      // Phase 82b: the delivery goal's cargo: the nearest sources to its sink are always projects
      if (goalDeliver) {
        const g = goalDeliver;
        const target = state.cities.find((c) => c.name === g.city);
        const have = new Set(projects.map((q) => q.label));
        const sources = state.industries
          .filter(
            (i) => !servedIndustries.has(i.id) && (INDUSTRIES[i.type].produces[g.cargo] ?? 0) > 0,
          )
          .sort((p, q) =>
            target
              ? dist(indTile(p), cityCentre(target)) - dist(indTile(q), cityCentre(target))
              : 0,
          )
          .slice(0, 5);
        for (const i of sources) {
          const out =
            state.industryEconomy.get(i.id)?.monthlyOutput[g.cargo] ??
            INDUSTRIES[i.type].produces[g.cargo] ??
            0;
          const f = freightProject(i, g.cargo, out);
          if (f && !have.has(f.label)) projects.push(f);
        }
      }
    }
    // Phase 82b: a connect goal's corridor: the direct line between the two cities (however long) and every corridor town
    if (goalPair) {
      const ca = state.cities.find((c) => c.name === goalPair![0]);
      const cb = state.cities.find((c) => c.name === goalPair![1]);
      const have = new Set(projects.map((q) => q.label));
      const add = (q: Project | null): void => {
        if (q && !have.has(q.label)) {
          projects.push(q);
          have.add(q.label);
        }
      };
      if (ca && cb && !(connected.has(ca.id) && connected.has(cb.id))) add(paxProject(ca, cb));
      for (const c of corridor) {
        if (connected.has(c.id)) continue;
        const near = [...connected]
          .map((id) => state.cities.find((x) => x.id === id)!)
          .filter((x) => x && x.tiles.length > 0)
          .sort(
            (p, q) => dist(cityCentre(p), cityCentre(c)) - dist(cityCentre(q), cityCentre(c)),
          )[0];
        if (near) {
          add(extendProject(c));
          add(paxProject(c, near));
        } else {
          for (const o of corridor) if (o !== c && o.id < c.id) add(paxProject(c, o));
        }
      }
    }
    // Phase 82: with a chain as the scenario's goal, passenger lines keep clear of its corridor (mine, smelter, mint): a line
    // built through it makes the chain unplannable for good
    if (goalLabels.includes("chain")) {
      const def = longHaulChainFor(state.startYear);
      const chain = LONG_HAUL_CHAINS[def.id];
      const spots = [chain.mine, chain.processor, chain.sink]
        .map((t) => state.industries.find((i) => i.type === t))
        .filter((i): i is Industry => !!i)
        .map(indTile);
      const near = (a: number, b: number, c: number): boolean => {
        const [ax, ay] = xy(a);
        const [bx, by] = xy(b);
        const [cx, cy] = xy(c);
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / len2));
        return Math.hypot(ax + t * dx - cx, ay + t * dy - cy) < 9;
      };
      const cityByName = (n: string): City | undefined => state.cities.find((c) => c.name === n);
      for (let k = projects.length - 1; k >= 0; k--) {
        const label = projects[k]!.label;
        const m = /^(pax|feeder) (.+)-(.+)$/.exec(label);
        const ext = /^extend (.+)$/.exec(label);
        if (!m && !ext) continue;
        const ca = cityByName(m ? m[2]! : ext![1]!);
        const cb = m
          ? cityByName(m[3]!)
          : state.cities
              .filter((c) => connected.has(c.id) && c.tiles.length > 0)
              .sort(
                (p, q) =>
                  dist(cityCentre(p), cityCentre(ca!)) - dist(cityCentre(q), cityCentre(ca!)),
              )[0];
        if (ca && cb && spots.some((sp) => near(cityCentre(ca), cityCentre(cb), sp)))
          projects.splice(k, 1);
      }
    }
    const crowd = 1 + 0.08 * lines.filter((l) => l.kind === "pax").length;
    const rank = (p: Project): number => p.payback * (p.crowds ? crowd : 1);
    projects.sort((p, q) => rank(p) - rank(q));
    if (process.env["V"] === "2")
      console.log(
        year(),
        "candidates",
        projects
          .slice(0, 6)
          .map((p) => `${p.label} pb ${p.payback.toFixed(1)} total ${Math.round(p.total / 1000)}k`)
          .join(" | "),
        `cash ${Math.round(state.cash / 1000)}k room ${Math.round(borrowRoom() / 1000)}k`,
      );
    candidateCache = { tick: state.ticks, projects };
    return projects;
  }

  /** Phase 82: picks which affordable project to build (by label), or null to wait; absent = the best by payback (V2). */
  let goalLabels: string[] = [];
  /** Phase 82b: set while a goal project is being checked or built: it may borrow as a first line does. */
  let goalBuilding = false;
  /** Phase 82b: a connect goal (two city names): the towns near the straight line between them are the corridor. */
  let goalPair: [string, string] | null = null;
  let corridor: City[] = [];
  const setGoalLabels = (g: string[]): void => {
    goalLabels = g;
  };
  const setConnectGoal = (a: string, b: string): void => {
    goalPair = [a, b];
    const ca = state.cities.find((c) => c.name === a);
    const cb = state.cities.find((c) => c.name === b);
    if (!ca || !cb) return;
    const A = cityCentre(ca);
    const B = cityCentre(cb);
    corridor = state.cities.filter((c) => {
      if (c.tiles.length === 0) return false;
      if (c === ca || c === cb) return true;
      const [ax, ay] = xy(A);
      const [bx, by] = xy(B);
      const [cx, cy] = xy(cityCentre(c));
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(
        0,
        Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy || 1)),
      );
      return Math.hypot(ax + t * dx - cx, ay + t * dy - cy) <= 16 && c.population >= 3_000;
    });
  };
  /** True for a project that serves the scenario's goal (a goal prefix, or a corridor town of a connect goal). */
  const isGoalMove = (label: string): boolean => {
    if (goalLabels.some((g) => label.startsWith(g))) return true;
    if (!goalPair) return false;
    const names = new Set(corridor.map((c) => c.name));
    const m = /^(pax|feeder) (.+)-(.+)$/.exec(label);
    if (m)
      return (
        (names.has(m[2]!) && names.has(m[3]!)) ||
        goalPair.includes(m[2]!) ||
        goalPair.includes(m[3]!)
      );
    const e = /^extend (.+)$/.exec(label);
    return !!e && names.has(e[1]!);
  };
  /** 0 = the direct line between the goal's two cities, 1 = a leg between corridor towns, 2 = a line from either end city
   * (earns money next to the goal), 3 = anything else. */
  const goalRank = (label: string): number => {
    if (!goalPair) return 3;
    const m = /^(pax|feeder) (.+)-(.+)$/.exec(label);
    if (m) {
      const x = m[2]!;
      const y = m[3]!;
      if ((x === goalPair[0] && y === goalPair[1]) || (x === goalPair[1] && y === goalPair[0]))
        return 0;
      const names = new Set(corridor.map((c) => c.name));
      if (names.has(x) && names.has(y)) return 1;
      if (goalPair.includes(x) || goalPair.includes(y)) return 2;
      return 3;
    }
    const e = /^extend (.+)$/.exec(label);
    return e && corridor.some((c) => c.name === e[1]) ? 1 : 3;
  };
  /** Phase 87: a connect goal built in stages holds each line to this many trains until the goal is met (null = V2). */
  /** Phase 87 (connect goals, off by default): a leg that serves the goal starts with one train, as the solver's plans do. */
  let leanFirstLeg = false;
  const setLeanFirstLeg = (b: boolean): void => {
    if (b !== leanFirstLeg) candidateCache = null; // the projects are sized when generated
    leanFirstLeg = b;
  };
  /** Phase 87: what the direct link between a connect goal's two cities would cost, and what the company can pay now. */
  const goalDirectTotal = (): number | null =>
    candidates().find((p) => goalRank(p.label) === 0)?.total ?? null;
  const cashAndRoom = (): number => state.cash + borrowRoom(true);
  let leanGoalLegs = false;
  const setLeanGoalLegs = (b: boolean): void => {
    leanGoalLegs = b;
  };
  /** Phase 87 (connect goals): how far a line may be extended to a new town, in tiles (45 = V2). The solver's link from an
   * existing station to the far goal city is one track and one station, no new line. */
  let extendReach = 45;
  const setExtendReach = (n: number): void => {
    extendReach = n;
  };
  let extendFront = false;
  const setExtendFront = (b: boolean): void => {
    extendFront = b;
  };
  let trainCap: number | null = null;
  const setTrainCap = (n: number | null): void => {
    trainCap = n;
  };
  /** Phase 87: true for a project that has one of the connect goal's two cities as an end (a leg of the final route). */
  const touchesGoalCity = (label: string): boolean => {
    const m = /^(pax|feeder) (.+)-(.+)$/.exec(label);
    return !!goalPair && !!m && (goalPair.includes(m[2]!) || goalPair.includes(m[3]!));
  };
  /** Share of the corridor's towns the company's lines already reach. */
  const corridorProgress = (): number =>
    corridor.length === 0
      ? 0
      : corridor.filter((c) => connected.has(c.id)).length / corridor.length;
  /** Phase 82b: how many of the best projects (by payback) are offered as moves (3 = V2). */
  let wideMoves = 3;
  const setWideMoves = (n: number): void => {
    wideMoves = n;
  };
  /** Phase 82b: a delivery goal "cargo to the docks near a city": freight projects of that cargo end at a consumer near it. */
  let goalDeliver: { cargo: CargoType; city: string; within: number } | null = null;
  const setDeliverGoal = (cargo: CargoType, city: string, within: number): void => {
    goalDeliver = { cargo, city, within };
  };
  let repayKeep = 0;
  const setRepayKeep = (n: number): void => {
    repayKeep = n;
  };
  let candidateBudget = Infinity;
  const setCandidateBudget = (n: number): void => {
    candidateBudget = n;
  };
  let chooser:
    ((options: Array<{ label: string; payback: number; total: number }>) => string | null) | null =
    null;
  const setChooser = (c: typeof chooser): void => {
    chooser = c;
  };

  /** Builds the best project the company can pay for; returns true if it built one. */
  function buildBest(): boolean {
    // a project costs at least a station pair and a train: do not plan (the bot's main cost) before that is in reach
    if (state.cash + borrowRoom() < 150_000) return false;
    if (readsDemand && lines.some((l) => l.trains.length === 0)) return false;
    const list = candidates().filter((p) => p.payback <= MAX_PAYBACK_YEARS);
    // the first line: any the company can pay for (a poor start, Hard, may afford only the cheaper ones)
    // Phase 82: projects that serve a scenario's goal are always moves, whatever their payback rank
    const base = lines.length === 0 ? list : list.slice(0, wideMoves);
    const goalMoves = candidates().filter(
      (p) => (p.payback <= 40 || goalDeliver !== null) && isGoalMove(p.label) && !base.includes(p),
    );
    const affordable = (lines.length === 0 ? base : [...base, ...goalMoves]).filter(
      (p) => state.cash + borrowRoom(isGoalMove(p.label)) >= p.total + reserve(),
    );
    if (affordable.length === 0) return false;
    // Phase 82: a chooser (the Strategist's lookahead) picks among the affordable projects, or none (wait)
    let p: Project | undefined = affordable[0];
    if (chooser) {
      const label = chooser(
        affordable.map(({ label, payback, total }) => ({ label, payback, total })),
      );
      p = label === null ? undefined : (affordable.find((q) => q.label === label) ?? affordable[0]);
    }
    if (!p) return false;
    if (candidateCache) candidateCache.projects = candidateCache.projects.filter((q) => q !== p);
    if (process.env["V"])
      console.log(
        year(),
        "build",
        p.label,
        `payback ${p.payback.toFixed(1)}`,
        `total ${Math.round(p.total / 1000)}k`,
        `cash ${Math.round(state.cash / 1000)}k`,
      );
    goalBuilding = isGoalMove(p.label);
    try {
      return p.build();
    } finally {
      goalBuilding = false;
    }
  }

  // --- running lines -------------------------------------------------------------------------------------------------

  function waiting(line: Line): number {
    if (line.kind === "freight")
      return state.stationCargo.get(line.stops[0]!.id)?.[line.cargo]?.amount ?? 0;
    return line.stops.reduce(
      (s, st) => s + (state.stationCargo.get(st.id)?.passengers?.amount ?? 0),
      0,
    );
  }

  /** Phase 77: the best project the company is saving for (its payback beats a plain extra train's, and it is within reach of
   * cash, credit and half a year's profit). Small spends that pay back slower than it wait, instead of eating the cash. */
  function savingFor(): Project | null {
    if (lines.length === 0) return null;
    const list = candidates().filter((p) => p.payback <= MAX_PAYBACK_YEARS);
    const best = list[0];
    if (!best) return null;
    const last = state.finance.lastYear;
    const reach = state.cash + borrowRoom() + 2.5 * Math.max(0, ledgerOperatingProfit(last));
    return best.total + reserve() <= reach ? best : null;
  }

  /** Phase 94 (off by default, so the canary and older benches keep their player): no limit of 8 trains a line. A passenger line gets
   * another train every two months while the game's own estimate says the company gets its price back within `SMART_PAYBACK` years. */
  let smartTrains = false;
  /** Phase 95: also look at pairs of big towns away from the network (off by default: the canary's player keeps to its lines). */
  let separateLines = false;
  /** Phase 109: grows long lines through several towns, as the best way to earn on most maps (off by default: older benches). */
  let throughLines = false;
  const THROUGH_STOPS = 5; // there and back is 8 stops, all that a train's orders hold
  /** Phase 98: plans passenger lines with the people the station preview and route sheet show, one crowd per line and not per
   * train, ranks freight by its real payback and may start with it (off by default: the canary's player and older benches). */
  let readsDemand = false;
  /** Phase 100: heeds the buy window's note that a works needs another input nobody brings (off by default: older benches). */
  let heedsNeeds = false;
  const SMART_PAYBACK = 3;
  function addTrainsThatPay(): boolean {
    let did = false;
    const next = separateLines ? savingFor() : null;
    const saving = next !== null; // Phase 96: three trains a line until the next line is paid for
    for (const line of lines) {
      if (line.kind !== "pax" || line.trains.length === 0) continue;
      if (saving && !readsDemand && line.trains.length >= 3) continue;
      if (state.ticks - (line.lastAddTick ?? -1e9) < (throughLines ? 1 : 2) * MONTH) continue;
      const t = state.trains.find((x) => x.id === line.trains[0]);
      if (!t || t.orders.length < 2) continue;
      const locoId = line.locoId ?? bestPaxLoco(line.cities, lineDistance(line)).id;
      const cars = lineConsist(line, locoId);
      const gain = estimateNewTrain(state, locoId, cars, t.orders)?.gain ?? 0;
      const cost = commands.computeBuyTrainPlan(state, locoId, cars).cost;
      if (gain <= 0 || cost / gain > SMART_PAYBACK) continue;
      // Phase 98: a train waits for the next line only if that line pays back sooner
      if (readsDemand && next && cost / gain > next.payback) continue;
      if (addTrain(line)) {
        did = true;
        line.lastAddTick = state.ticks;
      }
    }
    return did;
  }

  function addTrainsWhereWaiting(): boolean {
    // Phase 98: a line without a train earns nothing: it comes before everything else
    if (readsDemand) {
      const empty = lines.filter((l) => l.trains.length === 0);
      for (const line of empty) addTrain(line);
      if (empty.some((l) => l.trains.length === 0)) return false;
    }
    let did = smartTrains && addTrainsThatPay();
    const saving = savingFor();
    for (const line of lines) {
      if (smartTrains && line.kind === "pax" && line.trains.length > 0) continue;
      const cars = lineCarCount(line);
      const load =
        line.kind === "pax" ? (40 / PARTY_SIZE) * cars : CARGO[line.cargo].capacity * cars;
      const cap0 =
        line.kind === "pax"
          ? line.feeder
            ? 3
            : 8
          : line.chain
            ? goalLabels.includes("chain")
              ? line.cargo === "silverBars" || line.cargo === "enrichedUranium"
                ? process.env["CHAIN_ONE"] === "1"
                  ? Number(process.env["BAR_CAP"] ?? 1)
                  : 6
                : process.env["CHAIN_ONE"] === "1"
                  ? Number(process.env["ORE_CAP"] ?? 4)
                  : 5
              : 8
            : 6;
      const cap = trainCap === null ? cap0 : Math.min(cap0, trainCap);
      // the goal chain grows to its cap whenever cash allows (the solver's "grow 4"): a 99-tile leg cannot pile cargo up
      const goalChain =
        (line.chain && goalLabels.includes("chain")) ||
        (goalDeliver !== null && line.kind === "freight" && line.cargo === goalDeliver.cargo);
      // a line built without a train (the cash ran out after its track) gets one as soon as it can pay for it
      const needFirst = line.trains.length === 0;
      if (line.trains.length >= cap || (!goalChain && !needFirst && waiting(line) <= load))
        continue;
      if (layUp.lineHasLaidUp(state, line.trains)) continue; // bring a laid-up train back first
      // a train is worth adding only if it pays for itself within the payback the bot accepts
      const d = lineDistance(line);
      const e =
        line.kind === "pax"
          ? bestPaxLoco(line.cities, d, cars)
          : bestFreightLoco(line.cargo, d, line.carloadsPerMonth * 12, line.cars);
      // the chain's ore pays nothing itself: its worth is the bars it feeds, so it is judged with its line's bars
      if (!needFirst && !line.chain && (!e || !(e.payback <= MAX_PAYBACK_YEARS))) continue;
      if (!needFirst && saving && !line.chain && e && e.payback > saving.payback * 1.2) continue;
      if (state.cash < reserve() * 2) continue;
      // the solver grows a leg only while there is cash to spare (more than half a million over the reserve)
      if (
        goalChain &&
        process.env["CHAIN_ONE"] === "1" &&
        line.chain &&
        !needFirst &&
        state.cash < reserve() + 500_000
      )
        continue;
      // one chain train per leg per month (the solver adds trains in its monthly loop), so a leg's trains are spread out
      if (
        goalChain &&
        process.env["CHAIN_ONE"] === "1" &&
        line.chain &&
        !needFirst &&
        state.ticks - (line.lastAddTick ?? -1e9) < 30 * 24
      )
        continue;
      if (addTrain(line)) {
        did = true;
        line.lastAddTick = state.ticks;
      }
    }
    return did;
  }

  /** Ten-day sample: which lines had a train standing for a block (the signal for double track). */
  function sampleBlocks(): void {
    for (const line of lines) {
      line.samples++;
      if (
        line.trains.some(
          (id) => state.trains.find((t) => t.id === id)?.status === "waitingForBlock",
        )
      )
        line.blocked++;
    }
  }

  /** Phase 109: a second track on every leg of a line whose trains stand for each other, as a project of its own: the trains then earn in the
   * time they stood. */
  function doubleProjects(): Project[] {
    const out: Project[] = [];
    for (const line of lines) {
      if (line.doubled || line.trains.length < 2 || line.samples < 12) continue;
      const held = line.blocked / line.samples / 2; // a sample counts when one of the trains stands, not all
      if (held < 0.1) continue;
      const legs = line.legs ?? [line.path];
      let total = 0;
      let valid = true;
      for (const path of legs) {
        const plan = commands.computeUpgradePlan(state, path);
        if (plan.valid) total += plan.cost;
        else valid = false;
      }
      if (!valid && total === 0) continue;
      let revenue = 0;
      for (const id of line.trains) {
        const b = state.trains.find((t) => t.id === id)?.profit;
        if (b) revenue += Math.max(b.lastYear.revenue, b.thisYear.revenue);
      }
      const gain = revenue * held;
      if (gain <= 0) continue;
      out.push({
        label: `double ${line.cities.map((c) => c.name).join("-")}`,
        payback: total / gain,
        total,
        build: () => {
          if (!ensureCash(total + reserve())) return false;
          for (const path of legs) commands.upgradeTrack(state, path);
          line.doubled = true;
          return true;
        },
      });
    }
    return out;
  }

  function doubleBusyTrack(): boolean {
    for (const line of lines) {
      if (throughLines && line.kind === "pax") continue; // a project (doubleProjects)
      if (line.doubled || line.trains.length < 3 || line.samples < 24) continue;
      if (line.blocked / line.samples < 0.12) continue;
      const plan = commands.computeUpgradePlan(state, line.path);
      if (!plan.valid || plan.cost > state.cash - reserve()) continue;
      if (ok(commands.upgradeTrack(state, line.path))) {
        line.doubled = true;
        return true;
      }
    }
    return false;
  }

  // --- Phase 77: right-sizing, engine replacement, losers ---------------------------------------------------------------

  const lastEdit = new Map<number, number>();
  const MONTH = 30 * DAY;

  /** Cars off trains under ~40 % full, cars on trains that run full while cargo waits. Freight runs loaded one way, so its
   * load history (averaged over all tiles run) is judged doubled. */
  function rightSize(): void {
    const saving = savingFor();
    for (const line of lines) {
      if (line.chain && goalLabels.includes("chain")) continue; // the goal chain keeps the solver's consist
      for (const id of line.trains) {
        const t = state.trains.find((x) => x.id === id);
        if (!t || t.laidUp || t.cars.length === 0) continue;
        if (state.ticks - (lastEdit.get(id) ?? t.purchaseTick) < 5 * MONTH) continue;
        const hist = t.loadHistory?.[line.cargo];
        if (!hist || hist.length < 3) continue;
        const avg = hist.slice(-3).reduce((a, b) => a + b, 0) / 3;
        const fill = line.kind === "freight" ? Math.min(1, avg * 2) : avg;
        const loco = locomotiveById(t.locoModelId)!;
        const n = t.cars.length;
        let target = n;
        if (fill < 0.4 && n > 2) target = Math.max(2, Math.ceil((n * fill) / 0.65));
        else if (
          fill > 0.88 &&
          waiting(line) >
            0.8 * (line.kind === "pax" ? (40 / PARTY_SIZE) * n : CARGO[line.cargo].capacity * n)
        )
          target = Math.min(loco.maxCars, 8, n + 2);
        if (target === n || (target > n && saving && (!smartTrains || separateLines))) continue;
        const cars =
          line.kind === "pax"
            ? paxConsist(loco.id, target)
            : (Array(target).fill(line.cargo) as CargoType[]);
        const plan = commands.computeEditConsistPlan(state, id, cars);
        if (!plan.valid || plan.netCost > state.cash - reserve()) continue;
        if (ok(commands.editConsist(state, id, cars))) {
          lastEdit.set(id, state.ticks);
          line.cars = target;
        }
      }
    }
  }

  /** A much better engine than the one a train has: replace it when the net price is back within ENGINE_PAYBACK years. */
  const ENGINE_PAYBACK = 4;
  function replaceEngines(): void {
    let done = 0;
    const saving = savingFor();
    for (const line of lines) {
      const d = lineDistance(line);
      for (const id of line.trains) {
        if (done >= 3) return;
        const t = state.trains.find((x) => x.id === id);
        if (!t || t.laidUp) continue;
        const old = locomotiveById(t.locoModelId)!;
        const n = t.cars.length;
        const profitOf = (l: typeof old): number =>
          line.kind === "pax"
            ? estimatePayback(state, l, n, d).profit
            : estimateFreightPayback(state, l, n, d, line.cargo, line.carloadsPerMonth * 12).profit;
        const pool = line.kind === "pax" ? paxLocos() : freightLocos();
        let best: { id: string; gain: number; net: number } | undefined;
        const base = profitOf(old);
        for (const l of pool) {
          if (l.id === old.id || l.maxCars < n) continue;
          const plan = commands.computeReplaceLocoPlan(state, id, l.id);
          if (!plan.valid) continue;
          const gain = profitOf(l) - base;
          if (gain > 0 && plan.netCost / gain <= ENGINE_PAYBACK && (!best || gain > best.gain))
            best = { id: l.id, gain, net: plan.netCost };
        }
        if (!best || best.net > state.cash - 2 * reserve()) continue;
        if (saving && best.net / best.gain > saving.payback) continue;
        if (ok(commands.replaceLocomotive(state, id, best.id))) done++;
      }
    }
  }

  /** January: a train that lost money all last year on a line with other trains is sold (a lay-up that never ends). */
  function sellLosers(): void {
    for (const line of lines) {
      if (line.trains.length < 2 || line.chain) continue;
      for (const id of [...line.trains]) {
        if (line.trains.length < 2) break;
        const t = state.trains.find((x) => x.id === id);
        if (!t || t.laidUp || activePanic(state)) continue;
        if (state.ticks - t.purchaseTick < 15 * MONTH) continue;
        if (booksProfit(t.profit.lastYear) >= 0) continue;
        if (ok(commands.sellTrain(state, id))) line.trains.splice(line.trains.indexOf(id), 1);
      }
    }
  }

  function improvements(): void {
    for (const line of lines)
      line.stops.forEach((st, i) => {
        const city = line.cities[i];
        if (!city || city.population < 40_000 || state.cash < 1_000_000) return;
        commands.buildImprovement(state, st.id, "postOffice");
        commands.buildImprovement(state, st.id, "hotel");
      });
  }

  function housekeeping(): void {
    commands.relayTrack(state);
    const washouts = (state as unknown as { washouts?: Array<{ id: number }> }).washouts ?? [];
    for (const w of [...washouts])
      commands.rebuildBridge(state, w.id, year() >= 1840 ? "stone" : undefined);
  }

  function spend(): void {
    for (let guard = 0; guard < 6; guard++) {
      let did = addTrainsWhereWaiting();
      if (state.cash > 2 * reserve()) did = buildBest() || did;
      if (!did && state.cash > 1_000_000 + state.finance.loans) did = doubleBusyTrack();
      if (!did) break;
    }
  }

  // --- Phase 82: fork support. The bot's memory is plain data; stations and cities are saved by id and looked up again in
  // the state the new bot plays (a fork of the game state has new objects with the same ids). ---
  interface SavedLine extends Omit<Line, "stops" | "cities"> {
    stops: number[];
    cities: number[];
  }
  /** Phase 95 (bench/phase95.ts): one line by name, whatever the bot itself would think of it. */
  type LineSpec =
    | { kind: "pair"; a: number; b: number }
    | { kind: "extend"; city: number }
    | { kind: "freight"; industry: number; cargo: CargoType; sink: number };
  function projectFor(spec: LineSpec): Project | null {
    const city = (id: number): City => state.cities.find((c) => c.id === id)!;
    if (spec.kind === "pair") return paxProject(city(spec.a), city(spec.b));
    if (spec.kind === "extend") return extendProject(city(spec.city));
    const prod = state.industries.find((i) => i.id === spec.industry)!;
    const out = state.industryEconomy.get(prod.id)?.monthlyOutput[spec.cargo] ?? 0;
    return freightProjectTo(prod, spec.cargo, out, spec.sink);
  }

  function exportMemory(): BotMemory {
    return {
      legCache,
      lines: lines.map((l): SavedLine => ({
        ...l,
        stops: l.stops.map((s) => s.id),
        cities: l.cities.map((c) => c.id),
        trains: [...l.trains],
        path: [...l.path],
        ...(l.legs ? { legs: l.legs.map((x) => [...x]) } : {}),
      })),
      connected: [...connected],
      servedIndustries: [...servedIndustries],
      failed: [...failed],
      sheds: [...sheds],
      chainBuilt,
      lastEdit: [...lastEdit],
      layUp: layUp.exportState(),
      goalLabels: [...goalLabels],
      goalPair,
      repayKeep,
      wideMoves,
    };
  }
  if (memory) {
    for (const l of memory.lines as SavedLine[])
      lines.push({
        ...l,
        stops: l.stops.map((id) => state.stations.find((s) => s.id === id)!),
        cities: l.cities.map((id) => state.cities.find((c) => c.id === id)!),
        trains: [...l.trains],
        path: [...l.path],
        ...(l.legs ? { legs: l.legs.map((x) => [...x]) } : {}),
      });
    for (const x of memory.connected) connected.add(x);
    for (const x of memory.servedIndustries) servedIndustries.add(x);
    for (const x of memory.failed) failed.add(x);
    for (const x of memory.sheds) sheds.add(x);
    chainBuilt = memory.chainBuilt;
    for (const [k, v] of memory.lastEdit) lastEdit.set(k, v);
    layUp.importState(memory.layUp);
    goalLabels = memory.goalLabels ?? [];
    repayKeep = memory.repayKeep ?? 0;
    wideMoves = memory.wideMoves ?? 3;
    if (memory.goalPair) setConnectGoal(memory.goalPair[0], memory.goalPair[1]);
  }

  /** The first part of a month: three ten-day steps (sample blocks, lay-up policy, spend). */
  function monthA(): void {
    for (let k = 0; k < 3; k++) {
      day(10);
      sampleBlocks();
      if (!goalLabels.includes("chain")) layUp.manage(state); // ore pays nothing: its lines would always be "losing"
      spend();
    }
  }
  /** The rest of a month; `m` is the month of the year, 0-11. */
  function monthB(m: number): void {
    fixWeightBridges(state);
    layUp.sample(state);
    if (m % 3 === 0) housekeeping();
    if (m % 2 === 1) rightSize();
    if (m === 2 || m === 8) replaceEngines();
    if (m === 0) sellLosers();
    if (m === 5) improvements();
    repayIfIdle();
  }

  return {
    state,
    lines,
    layUp,
    year,
    monthA,
    monthB,
    exportMemory,
    setChooser,
    hasGoalMove: (): boolean =>
      (goalLabels.length > 0 || goalPair !== null) &&
      candidates().some((p) => (p.payback <= 40 || goalDeliver !== null) && isGoalMove(p.label)),
    setGoalLabels,
    setConnectGoal,
    isGoalMove,
    candidateLabels: (): string[] =>
      candidates().map(
        (p) => `${p.label} pb ${p.payback.toFixed(1)} total ${Math.round(p.total / 1000)}k`,
      ),
    setDeliverGoal,
    goalRank,
    touchesGoalCity,
    setTrainCap,
    setLeanFirstLeg,
    goalDirectTotal,
    cashAndRoom,
    setExtendReach,
    setLeanGoalLegs,
    setExtendFront,
    corridorProgress,
    setRepayKeep,
    setWideMoves,
    setCandidateBudget,
    projectFor,
    sinkCount: (industry: number, cargo: CargoType): number =>
      sinksFor(
        cargo,
        state.industries.find((i) => i.id === industry)!,
      ).length,
    sinkAt: (industry: number, cargo: CargoType, n: number): { industry?: number } | undefined => {
      const sink = sinksFor(
        cargo,
        state.industries.find((i) => i.id === industry)!,
      )[n];
      return sink && (sink.ind ? { industry: sink.ind.id } : {});
    },
    addTrain,
    lineUpkeepPerYear,
    setBorrowScale,
    /** Phase 94: passenger trains by the estimate instead of the 8-a-line limit. */
    setSeparateLines: (on: boolean): void => {
      separateLines = on;
    },
    setThroughLines: (on: boolean): void => {
      throughLines = on;
    },
    setReadsDemand: (on: boolean): void => {
      readsDemand = on;
    },
    setHeedsNeeds: (on: boolean): void => {
      heedsNeeds = on;
    },
    setSmartTrains: (on: boolean): void => {
      smartTrains = on;
    },
    simMs: (): number => simMs,
  };
}

export type StrongBot = ReturnType<typeof createStrongBot>;
