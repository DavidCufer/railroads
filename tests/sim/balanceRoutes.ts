/** Hand-built single routes for the balance report (docs/BALANCE.md) — one straight line on a
 * synthetic plain map, a cargo, a loco, a distance in km. Used by tests/sim/balanceReport.test.ts. */
import { createTownEvents } from "../../src/sim/townEvents";
import {
  buildStation,
  buildImprovement,
  buildTrack,
  buyTrain,
  electrifyTrack,
  setOrders,
} from "../../src/sim/commands";
import { KM_PER_TILE } from "../../src/data/scale";
import { CARGO, type CargoType } from "../../src/data/cargo";
import { INDUSTRIES, type IndustryType } from "../../src/data/industries";
import { locomotiveById } from "../../src/data/trains";
import {
  emptyLedgerPeriod,
  ledgerNetProfit,
  ledgerRevenue,
  type LedgerPeriod,
} from "../../src/data/finance";
import { createRng } from "../../src/sim/rng";
import { WEAR_ROUTINE_SHARE } from "../../src/data/economy";
import { wearCostPerUnit } from "../../src/sim/finance/costs";
import { calendarFromTicks } from "../../src/sim/time";
import { advanceOneHour } from "../../src/sim/tick";
import { makeTestMap, makeTestState, tileAt } from "./track/helpers";
import type { City, Industry } from "../../src/sim/economy/types";
import type { CityTier } from "../../src/data/cities";
import type { GameState } from "../../src/sim/state";

export interface RouteSpec {
  cargo: CargoType;
  km: number;
  loco: string;
  year: number;
  /** Freight: producer/acceptor industries. */
  producer?: IndustryType;
  acceptor?: IndustryType;
  /** Passengers/mail: population of both end cities. */
  population?: number;
  tier?: CityTier;
  cars?: number;
  /** RNG seed (breakdowns); the balance tests average a few. */
  seed?: number;
  difficulty?: GameState["difficulty"];
  /** Station type at both ends (default: a Station for cities, a Depot for freight). */
  stationType?: "depot" | "station" | "terminal";
  /** Build a second Engine Shed at the far station (repair crews start from the nearest shed). */
  shedAtBothEnds?: boolean;
  /** Electrify the line (catenary upkeep is part of the ledger; the electrification itself is capital). */
  electrified?: boolean;
  /** Phase 57: elevation (0-9) by column along the line, the same on every row; absent: flat. */
  elevationByX?: (x: number, width: number) => number;
  /** Phase 57 freight: the first producer's monthly output as a multiple of the base (service growth, SPEC §8). */
  outputMult?: number;
  /** Phase 57 freight: further producers of the same type beside the first, each at `outputMult`. */
  extraProducers?: number;
  /** Phase 57: loading rule at the first station (default auto) and a Warehouse there (doubles its freight pile). */
  loadRule?: "auto" | "fullLoad";
  warehouse?: boolean;
}

export interface RouteResult {
  revenue: number;
  profit: number;
  cars: number;
  /** Full-consist revenue of one one-way trip at time factor 1 (ideal, no era/difficulty). */
  fullTripRevenue: number;
  /** What the train cost (locomotive + cars). */
  price: number;
  /** The last completed year's ledger. */
  ledger: LedgerPeriod;
}

export function totalEdgeWear(state: GameState): number {
  let total = 0;
  for (const edge of state.trackGraph.allEdges()) total += edge.wear ?? 0;
  return total;
}

/** Coal-only fixtures haul to a Steel Mill that never gets its ore. Since Phase 38 a processor's stockpile is capped and
 * a full one refuses deliveries, so these fixtures stand in for the processor's own use of what arrives: a marked state
 * has every processor's input stock emptied each hour (full chains are not marked). */
const SINKS = new WeakSet<GameState>();
export function markProcessorSink(state: GameState): void {
  SINKS.add(state);
}

export function advanceHour(state: GameState): void {
  advanceOneHour(state);
  if (!SINKS.has(state)) return;
  for (const econ of state.industryEconomy.values()) econ.inputStock = {};
}

export function tickDays(state: GameState, days: number): void {
  for (let i = 0; i < days * 24; i++) advanceHour(state);
}

/** The archetype consist of the four early engines as before Phase 48 raised their `maxCars` (3/4/5/6 to 4/6/8/10):
 * the balance tables measure the same train, so they stay comparable across phases. A route that wants longer trains
 * passes `cars` (tools/bench/owner.ts, through.ts). */
const ARCHETYPE_CARS: Record<string, number> = {
  "grasshopper-0-4-0": 3,
  "planet-2-2-0": 4,
  "norris-4-2-0": 5,
  "american-4-4-0": 6,
};

export function buildRoute(spec: RouteSpec): { state: GameState; cars: number } {
  const tiles = Math.round(spec.km / KM_PER_TILE);
  const loco = locomotiveById(spec.loco);
  if (!loco) throw new Error(`no loco ${spec.loco}`);
  const cars = spec.cars ?? ARCHETYPE_CARS[loco.id] ?? Math.min(loco.maxCars, 8);
  const isCity = spec.cargo === "passengers" || spec.cargo === "mail";
  const width = tiles + 3;
  const rows = Array.from({ length: 4 }, () => Array.from({ length: width }, () => "p").join(""));
  const elevation = spec.elevationByX
    ? rows.map(() => Array.from({ length: width }, (_, x) => spec.elevationByX!(x, width)))
    : undefined;
  const map = makeTestMap(rows, elevation);
  const state = makeTestState(map, {
    startYear: spec.year,
    seed: spec.seed ?? 1,
    rng: createRng(spec.seed ?? 1),
    ...(spec.difficulty ? { difficulty: spec.difficulty } : {}),
  });
  // Phase 111: no town events. With one line between two towns every fair would be on the line that is measured; what they are worth to a whole
  // railway is measured with whole games (docs/explore/board-111.md).
  state.townEvents = { ...createTownEvents(1), nextMonth: Number.MAX_SAFE_INTEGER };
  state.cash = 1e12; // land near a big city is dear (Phase 30A); the balance routes are about operation, not capital
  const trackY = 2;
  const ax = 1;
  const bx = width - 2;
  if (isCity) {
    const mk = (id: number, ox: number): City => {
      const ts = [
        tileAt(map, ox, 0),
        tileAt(map, ox + 1, 0),
        tileAt(map, ox, 1),
        tileAt(map, ox + 1, 1),
      ];
      for (const t of ts) map.cityId[t] = id;
      return {
        id,
        name: `C${id}`,
        tier: spec.tier ?? "town",
        population: spec.population ?? 12_000,
        anchorX: ox,
        anchorY: 0,
        tiles: ts,
        coastal: false,
      };
    };
    state.cities.push(mk(0, 0), mk(1, width - 2));
    // Phase 51: a town has more than one place to go (no destination takes more than `PAIR_DEMAND.maxShare`, and a lone
    // partner used to be the whole of a town's travel). One more town of the same size, in range and not connected,
    // leaves the pair its half: with `TRIPS_PER_HEAD_ANCHORS` doubled the same line earns what it did before.
    const mid = Math.floor(width / 2);
    const tile = tileAt(map, mid, 3);
    map.cityId[tile] = 2;
    state.cities.push({
      id: 2,
      name: "C2",
      tier: spec.tier ?? "town",
      population: spec.population ?? 12_000,
      anchorX: mid,
      anchorY: 3,
      tiles: [tile],
      coastal: false,
    });
  } else {
    const add = (id: number, type: IndustryType, x: number): void => {
      map.industryId[tileAt(map, x, 1)] = id;
      const ind: Industry = { id, type, x, y: 1 };
      state.industries.push(ind);
      state.industryEconomy.set(id, {
        inputStock: {},
        monthlyOutput: id === 0 ? { ...INDUSTRIES[type].produces } : {},
      });
    };
    add(0, spec.producer as IndustryType, ax);
    add(1, spec.acceptor as IndustryType, bx);
    // further producers beside the first, all within a depot's one-tile catchment of the loading station
    const extraSites: Array<[number, number]> = [
      [ax + 1, 1],
      [ax, 3],
      [ax + 1, 3],
    ];
    for (let i = 0; i < (spec.extraProducers ?? 0); i++) {
      const [x, y] = extraSites[i] as [number, number];
      map.industryId[tileAt(map, x, y)] = 2 + i;
      state.industries.push({ id: 2 + i, type: spec.producer as IndustryType, x, y });
      state.industryEconomy.set(2 + i, {
        inputStock: {},
        monthlyOutput: { ...INDUSTRIES[spec.producer as IndustryType].produces },
      });
    }
    for (const econ of [0, ...Array.from({ length: spec.extraProducers ?? 0 }, (_, i) => 2 + i)]) {
      const e = state.industryEconomy.get(econ)!;
      for (const c of Object.keys(e.monthlyOutput) as CargoType[])
        e.monthlyOutput[c] = (e.monthlyOutput[c] ?? 0) * (spec.outputMult ?? 1);
      e.growthMult = spec.outputMult ?? 1;
    }
    markProcessorSink(state);
  }
  const path = Array.from({ length: bx - ax + 1 }, (_, i) => tileAt(map, ax + i, trackY));
  if (!buildTrack(state, path).ok) throw new Error("track");
  if (spec.electrified) {
    state.cash = 1e12;
    if (!electrifyTrack(state, path).ok) throw new Error("electrify");
  }
  const st = spec.stationType ?? (isCity ? "station" : "depot");
  if (!buildStation(state, tileAt(map, ax, trackY), st).ok) throw new Error("station a");
  if (!buildStation(state, tileAt(map, bx, trackY), st).ok) throw new Error("station b");
  if (spec.warehouse && !buildImprovement(state, 0, "warehouse").ok) throw new Error("warehouse");
  const sa = state.stations[0] as { id: number };
  const sb = state.stations[1] as { id: number; hasEngineShed: boolean };
  if (spec.shedAtBothEnds) sb.hasEngineShed = true;
  state.cash = 1e12;
  const bought = buyTrain(
    state,
    sa.id,
    spec.loco,
    Array.from({ length: cars }, () => spec.cargo),
  );
  if (!bought.ok) throw new Error(`buyTrain ${JSON.stringify(bought)}`);
  const r = setOrders(state, state.trains[0]!.id, [
    { stationId: sa.id, rule: spec.loadRule ?? "auto" },
    { stationId: sb.id, rule: "auto" },
  ]);
  if (!r.ok) throw new Error("orders");
  return { state, cars };
}

/** Runs `years` full years and returns the last completed year's ledger figures. */
export function measureRoute(spec: RouteSpec, years = 3): RouteResult {
  const { state, cars } = buildRoute(spec);
  let wearBefore = 0;
  for (let y = 0; y < years; y++) {
    if (y === years - 1) wearBefore = totalEdgeWear(state);
    tickDays(state, 360);
  }
  const last = state.finance.lastYear;
  // Phase 30A: the renewal share of track wear is paid when the track is relaid, not monthly. The measure charges the
  // year's renewal liability (wear accrued × its price) so that profit is comparable over a rail's whole life.
  const renewalAccrued =
    (totalEdgeWear(state) - wearBefore) *
    (1 - WEAR_ROUTINE_SHARE) *
    wearCostPerUnit(calendarFromTicks(state.startYear, state.ticks - 1).year);
  const km = spec.km;
  const def = CARGO[spec.cargo];
  return {
    revenue: ledgerRevenue(last),
    profit: ledgerNetProfit(last) - renewalAccrued,
    cars,
    fullTripRevenue: cars * def.baseRate * (km / 100),
    price: state.trains[0]!.purchasePrice,
    ledger: { ...last, trackWear: last.trackWear + renewalAccrued },
  };
}

/** Mean of `measureRoute` over a few seeds: the breakdown dice make a single run noisy by ±15%. */
export function measureMean(spec: RouteSpec, seeds: readonly number[] = [1, 2, 3]): RouteResult {
  const runs = seeds.map((seed) => measureRoute({ ...spec, seed }));
  const mean = (f: (r: RouteResult) => number): number =>
    runs.reduce((a, r) => a + f(r), 0) / runs.length;
  const ledger = emptyLedgerPeriod();
  for (const key of Object.keys(ledger) as Array<keyof LedgerPeriod>)
    ledger[key] = mean((r) => r.ledger[key] ?? 0);
  return {
    revenue: mean((r) => r.revenue),
    profit: mean((r) => r.profit),
    cars: runs[0]!.cars,
    fullTripRevenue: runs[0]!.fullTripRevenue,
    price: mean((r) => r.price),
    ledger,
  };
}
