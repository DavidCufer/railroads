/**
 * The Line tool (Phase 114): from two places, plan the whole line (station sites, the cheapest legal track, a first train) and
 * build it in one go. Pure. Planning builds the line with the ordinary commands on a throw-away copy of the game, so the price,
 * the station names and the train's chances are exactly what `buildLine` will give.
 */
import { CARGO_TYPES, type CargoType } from "../data/cargo";
import { DIFFICULTY, eraInflation } from "../data/finance";
import { GENERAL_ADMIN_MARKUP, PARTY_SIZE, PROPERTY_TAX_RATE, priceIndex } from "../data/economy";
import { INDUSTRIES } from "../data/industries";
import {
  LINE_EARLY_MAX_CARS,
  LINE_ENGINE_PRICE_WEIGHT,
  LINE_MAX_PARTNER_TILES,
  LINE_REPAIR_MAX_TILES,
  LINE_SEARCH_WEIGHT,
  LINE_REUSE_STEP_COST,
  linePromiseShare,
} from "../data/linePlan";
import { KM_PER_TILE } from "../data/scale";
import type { BridgeType } from "../data/track";
import { STATION_TYPE_DEFS, type StationType } from "../data/stations";
import { buyableLocomotivesIn, WATER_TOWER_RANGE_TILES, type LocomotiveDef } from "../data/trains";
import {
  buildEngineShed,
  buildImprovement,
  buildStation,
  buildTrack,
  buildWaterTower,
  buyTrain,
  computeBuildPlan,
  computeBuyTrainPlan,
  computeEngineShedPlan,
  computeStationBuildPlan,
  setOrders,
  type CommandReasonCode,
  type CommandResult,
} from "./commands";
import { cityTravelDemand } from "./economy/cityStats";
import { landPrices } from "./economy/land";
import type { City, Industry } from "./economy/types";
import { stationMonthlyCost, trackEdgeMonthlyCost } from "./finance/costs";
import { inBounds, tileIndex } from "./map/grid";
import type { GameState } from "./state";
import { placesAccepting } from "./stations/acceptors";
import { canPlaceStationAt, stationCatchmentTiles } from "./stations/placement";
import type { Station } from "./stations/types";
import { calendarFromTicks } from "./time";
import { isLand } from "./track/cost";
import { TrackGraph } from "./track/graph";
import { findBuildPath } from "./track/pathfind";
import { suggestLegalConnection } from "./trackSuggest";
import { carCapacity, newCar } from "./trains/capacity";
import { estimateNewTrain, type TrainEstimate } from "./trains/estimate";
import { computeRevenue, missingInputs } from "./trains/loading";
import { findTrainRoute } from "./trains/route";
import type { TrainOrder } from "./trains/types";

export type Place =
  { kind: "city"; id: number } | { kind: "industry"; id: number } | { kind: "station"; id: number };

export interface LineOptions {
  /** Default true. */
  train?: boolean;
  /** Cars of the first train; unset: what the two places fill. */
  cars?: number;
  /** Type of the new stations; unset: by the place and the purse. */
  size?: StationType;
  /** The smallest thing that works: depots, the cheapest engine, two cars. */
  cheap?: boolean;
}

export interface LineEnd {
  place: Place;
  tile: number;
  type: StationType;
  /** Set when the line starts at a station the player already has. */
  stationId?: number;
  name: string;
  /** Price of the new station, 0 for one the player has. */
  cost: number;
}

export interface LineTrain {
  locoModelId: string;
  cars: CargoType[];
  orders: Array<{ end: 0 | 1; rule: TrainOrder["rule"]; maxWaitDays?: number }>;
  cost: number;
}

export interface LinePlan {
  ok: true;
  options: LineOptions;
  ends: [LineEnd, LineEnd];
  /** Station to station, new and existing track. */
  path: number[];
  /** Tiles of new track only, for the ghost. */
  newEdges: Array<[number, number]>;
  bridgeType?: "stone" | "steel";
  km: number;
  /** End where an engine shed / water tower / livestock pens are added. */
  shedAt?: 0 | 1;
  waterAt?: 0 | 1;
  pensAt: Array<0 | 1>;
  train?: LineTrain;
  costs: { track: number; land: number; stations: number; train: number; total: number };
  /** What the line adds to the company's operating profit in a year (rough); 0 without a train. */
  yearly: { profit: number; revenue: number; costs: number };
  /** Cargo the train carries, most first. */
  carries: CargoType[];
  /** A works at the other end that also needs `cargo` brought before it keeps buying (Phase 101). */
  needs?: { industryId: number; cargo: CargoType };
  /** Dollars missing, 0 when it can be paid. */
  short: number;
}

export type LineFailReason = "same-place" | "no-route" | "no-site" | "nothing-to-carry" | "too-far";

export interface LineFail {
  ok: false;
  reason: LineFailReason;
  /** For "nothing-to-carry": what the first place makes and where it could go. */
  wanted?: { cargo: CargoType; industryId?: number; stationId?: number };
}

export type LineResult = LinePlan | LineFail;

const year = (s: GameState): number => calendarFromTicks(s.startYear, s.ticks).year;

export function placeTiles(state: GameState, place: Place): number[] {
  const w = state.map.width;
  if (place.kind === "city") return state.cities[place.id]?.tiles ?? [];
  if (place.kind === "industry") {
    const i = state.industries[place.id];
    return i ? [i.y * w + i.x] : [];
  }
  const s = state.stations.find((x) => x.id === place.id);
  return s ? [s.tile] : [];
}

export function placeCentre(state: GameState, place: Place): number {
  const tiles = placeTiles(state, place);
  if (place.kind !== "city") return tiles[0] ?? 0;
  const city = state.cities[place.id] as City;
  return city.anchorY * state.map.width + city.anchorX;
}

export function placeName(state: GameState, place: Place): string {
  if (place.kind === "city") return state.cities[place.id]?.name ?? "";
  if (place.kind === "industry") {
    const i = state.industries[place.id];
    return i ? INDUSTRIES[i.type].name : "";
  }
  return state.stations.find((s) => s.id === place.id)?.name ?? "";
}

/** A town that exists by now. */
export function founded(state: GameState, city: City): boolean {
  return (
    city.tiles.length > 0 && (city.foundingYear === undefined || city.foundingYear <= year(state))
  );
}

/** The place on `tile`: a station, else an industry, else a town. */
export function placeAt(state: GameState, tile: number): Place | null {
  const station = state.stations.find((s) => s.tile === tile && !s.passingLoop);
  if (station) return { kind: "station", id: station.id };
  const industry = state.map.industryId[tile] ?? -1;
  if (industry >= 0 && state.industries[industry]) return { kind: "industry", id: industry };
  const city = state.map.cityId[tile] ?? -1;
  if (city >= 0 && state.cities[city] && founded(state, state.cities[city]))
    return { kind: "city", id: city };
  return null;
}

const distance = (w: number, a: number, b: number): number =>
  Math.hypot((a % w) - (b % w), Math.floor(a / w) - Math.floor(b / w));

/** The player's station that already serves the place: the one with the most of it in its catchment. */
export function servingStation(state: GameState, place: Place): Station | undefined {
  if (place.kind === "station") return state.stations.find((s) => s.id === place.id);
  const want = new Set(placeTiles(state, place));
  const need = place.kind === "city" ? Math.min(3, Math.ceil(want.size / 3)) : 1;
  let best: { s: Station; n: number } | undefined;
  for (const s of state.stations) {
    if (s.passingLoop) continue;
    const radius = STATION_TYPE_DEFS[s.type].catchmentRadius;
    const n = stationCatchmentTiles(state.map, s.tile, radius).filter((t) => want.has(t)).length;
    if (n >= need && (!best || n > best.n)) best = { s, n };
  }
  return best?.s;
}

/** Tiles where a new station of `type` would serve the place, best first. */
export function stationSites(
  state: GameState,
  place: Place,
  toward: number,
  type: StationType,
  limit = 4,
): number[] {
  const { map } = state;
  const w = map.width;
  const radius = STATION_TYPE_DEFS[type].catchmentRadius;
  const want = new Set(placeTiles(state, place));
  const taken = new Set(state.stations.map((s) => s.tile));
  const seen = new Set<number>();
  const found: Array<{ t: number; cover: number; land: number; d: number }> = [];
  for (const own of want) {
    for (const t of stationCatchmentTiles(map, own, radius)) {
      if (seen.has(t)) continue;
      seen.add(t);
      if (!isLand(map, t) || (map.industryId[t] ?? -1) >= 0 || taken.has(t)) continue;
      // on track that is there, only where a station fits
      if (state.trackGraph.hasTrack(t) && !canPlaceStationAt(map, state.trackGraph, t)) continue;
      if (state.foreignTrack?.has(t)) continue;
      const cover = stationCatchmentTiles(map, t, radius).filter((x) => want.has(x)).length;
      const land = computeStationBuildPlan(state, t, type).cost;
      found.push({ t, cover, land, d: distance(w, t, toward) });
    }
  }
  if (found.length === 0) return [];
  const most = Math.max(...found.map((f) => f.cover));
  const cheapest = Math.min(...found.map((f) => f.land));
  // coverage first; then the price of the land, then a short way to the other end
  const score = (f: (typeof found)[number]): number =>
    f.cover / most - 0.12 * (f.land / cheapest - 1) - 0.004 * f.d;
  found.sort((a, b) => score(b) - score(a) || a.t - b.t);
  const out: number[] = [];
  for (const f of found) {
    if (out.every((o) => distance(w, o, f.t) >= 1.5)) out.push(f.t);
    if (out.length >= limit) break;
  }
  return out;
}

/** A copy that the commands may change freely. */
function trialWorld(state: GameState): GameState {
  const graph = new TrackGraph();
  for (const e of state.trackGraph.allEdges()) graph.addEdge({ ...e });
  for (const [node, routes] of state.trackGraph.allExplicitRoutes())
    graph.setExplicitRoutes(node, new Set(routes));
  return {
    ...state,
    cash: 1e12,
    trackGraph: graph,
    stations: state.stations.map((s) => ({ ...s, improvements: [...s.improvements] })),
    trains: [...state.trains],
    finance: structuredClone(state.finance),
    contracts: structuredClone(state.contracts),
    washouts: [...state.washouts],
    news: [...state.news],
    pendingNews: [],
    stationEconomy: new Map(state.stationEconomy),
    stationCargo: new Map(state.stationCargo),
    stationTransfer: new Map(state.stationTransfer),
  };
}

function sizeFor(state: GameState, place: Place, options: LineOptions): StationType {
  if (options.size) return options.size;
  if (options.cheap) return "depot";
  if (place.kind === "industry") return "depot";
  const city = place.kind === "city" ? state.cities[place.id] : undefined;
  if (city && city.population >= 40_000 && year(state) >= 1870) {
    const price = computeStationBuildPlan(state, placeCentre(state, place), "terminal").cost;
    if (state.cash > 12 * price) return "terminal";
  }
  return "station";
}

/** The legal way from `a` to `b`, reusing what is there. */
function pathBetween(state: GameState, a: number, b: number): number[] | null {
  const stationTiles = new Set(state.stations.map((s) => s.tile));
  const path = findBuildPath(state.map, a, b, year(state), {
    respectTurns: { graph: state.trackGraph, stationTiles },
    land: landPrices(state),
    builtCost: LINE_REUSE_STEP_COST * eraInflation(year(state)),
    // the guess of what is left, at the year's prices: long lines are found at once instead of not at all
    heuristicWeight: Math.max(1, LINE_SEARCH_WEIGHT * eraInflation(year(state))),
  });
  if (path && path.length >= 2) {
    const plan = computeBuildPlan(state, path);
    if (plan.valid) return path;
  }
  return null;
}

interface Laid {
  world: GameState;
  ends: [LineEnd, LineEnd];
  path: number[];
  newEdges: Array<[number, number]>;
  bridgeType?: "stone" | "steel";
  trackCost: number;
  land: number;
  stationCost: number;
}

/** Track and stations on a fresh trial world, or null where that pair of sites can't be joined. */
function lay(
  state: GameState,
  places: [Place, Place],
  sites: [Site, Site],
  path: number[],
  bridgeType?: "stone" | "steel",
): Laid | null {
  const world = trialWorld(state);
  const plan = computeBuildPlan(world, path, bridgeType);
  if (!plan.valid) return null;
  if (plan.toBuild.length > 0 && !buildTrack(world, path, bridgeType).ok) return null;
  let stationCost = 0;
  let land = plan.land;
  const ends = sites.map((site, i): LineEnd | null => {
    let station = world.stations.find((s) => s.tile === site.tile);
    let cost = 0;
    if (!station) {
      land += computeStationBuildPlan(world, site.tile, site.type).land;
      const built = buildStation(world, site.tile, site.type);
      if (!built.ok) return null;
      cost = built.cost;
      stationCost += cost;
      station = world.stations[world.stations.length - 1] as Station;
    }
    return {
      place: places[i] as Place,
      tile: site.tile,
      type: station.type,
      name: station.name,
      cost,
      ...(site.stationId !== undefined ? { stationId: site.stationId } : {}),
    };
  });
  if (!ends[0] || !ends[1]) return null;
  return {
    world,
    ends: ends as [LineEnd, LineEnd],
    path,
    newEdges: plan.toBuild.map((s) => [s.a, s.b]),
    ...(bridgeType ? { bridgeType } : {}),
    trackCost: plan.cost,
    land,
    stationCost,
  };
}

interface Site {
  tile: number;
  type: StationType;
  stationId?: number;
}

function sitesFor(state: GameState, place: Place, other: Place, options: LineOptions): Site[] {
  const have = servingStation(state, place);
  if (have) return [{ tile: have.tile, type: have.type, stationId: have.id }];
  const type = sizeFor(state, place, options);
  return stationSites(state, place, placeCentre(state, other), type).map((tile) => ({
    tile,
    type,
  }));
}

/** Tries the best pairs of sites until one can be joined. */
function findWay(state: GameState, places: [Place, Place], options: LineOptions): Laid | LineFail {
  const a = sitesFor(state, places[0], places[1], options);
  const b = sitesFor(state, places[1], places[0], options);
  if (a.length === 0 || b.length === 0) return { ok: false, reason: "no-site" };
  const pairs: Array<[Site, Site, number]> = [];
  a.forEach((x, i) => b.forEach((y, j) => pairs.push([x, y, i + j])));
  pairs.sort((p, q) => p[2] - q[2]);
  let tries = 0;
  for (const [x, y] of pairs) {
    if (x.tile === y.tile) continue;
    if (tries++ >= 4) break;
    const path = pathBetween(state, x.tile, y.tile);
    const laid = path && lay(state, places, [x, y], path);
    if (laid) return laid;
  }
  // the turns can't be made as asked: the smallest legal way near the two places (short hops only: it tries many)
  const [x, y] = pairs[0] as [Site, Site, number];
  if (distance(state.map.width, x.tile, y.tile) > LINE_REPAIR_MAX_TILES)
    return { ok: false, reason: "no-route" };
  const fix = suggestLegalConnection(state, x.tile, y.tile, year(state));
  if (fix && fix.path[0] === x.tile && fix.path.at(-1) === y.tile) {
    const laid = lay(state, places, [x, y], fix.path);
    if (laid) return laid;
  }
  return { ok: false, reason: "no-route" };
}

/** Units a month each way, by cargo, between two built stations. */
function flows(world: GameState, a: number, b: number): Map<CargoType, [number, number]> {
  const out = new Map<CargoType, [number, number]>();
  const ea = world.stationEconomy.get(a);
  const eb = world.stationEconomy.get(b);
  if (!ea || !eb) return out;
  const sameTown = ea.passengerTownId !== undefined && ea.passengerTownId === eb.passengerTownId;
  for (const c of CARGO_TYPES) {
    const people = c === "passengers" || c === "mail";
    if (people && sameTown) continue;
    const there = eb.accepts.includes(c) ? (ea.supply[c] ?? 0) : 0;
    const back = ea.accepts.includes(c) ? (eb.supply[c] ?? 0) : 0;
    if (there > 0 || back > 0) out.set(c, [there, back]);
  }
  return out;
}

/** `n` cars split by how much room each cargo wants; mail takes at most one in four. */
function consist(
  flow: Map<CargoType, [number, number]>,
  n: number,
  loco: LocomotiveDef,
  buildYear: number,
): CargoType[] {
  const weights = [...flow]
    .filter(([c]) => !loco.passengerMailOnly || c === "passengers" || c === "mail")
    .map(([c, [there, back]]) => {
      // a freight car goes back empty, so only the fuller direction counts
      const units = Math.max(there, back);
      return { c, w: units / carCapacity(newCar(c, buildYear)), n: 0 };
    })
    .filter((x) => x.w > 0.01)
    .sort((x, y) => y.w - x.w);
  if (weights.length === 0) return [];
  const mailMax = weights.length > 1 ? Math.floor(n / 4) : n;
  const cars: CargoType[] = [];
  for (let i = 0; i < n; i++) {
    const open = weights.filter((x) => x.c !== "mail" || x.n < mailMax);
    const pick = open.reduce((best, x) => (x.w / (x.n + 1) > best.w / (best.n + 1) ? x : best));
    pick.n++;
    cars.push(pick.c);
  }
  return cars.sort((x, y) => CARGO_TYPES.indexOf(x) - CARGO_TYPES.indexOf(y));
}

function ordersFor(flow: Map<CargoType, [number, number]>, wait: boolean): LineTrain["orders"] {
  // the end that loads the most freight
  let there = 0;
  let back = 0;
  for (const [c, [x, y]] of flow)
    if (c !== "passengers" && c !== "mail") {
      there += x;
      back += y;
    }
  const source = there >= back ? 0 : 1;
  return ([0, 1] as const).map((end) => ({
    end,
    rule: wait && end === source && there + back > 0 ? ("fullLoad" as const) : ("auto" as const),
  }));
}

interface Choice {
  loco: LocomotiveDef;
  cars: CargoType[];
  orders: LineTrain["orders"];
  price: number;
  est: TrainEstimate;
}

const score = (c: Choice): number => c.est.gain - LINE_ENGINE_PRICE_WEIGHT * c.price;

/** The first train: the engine and length that pay best for their price, among those the purse covers (`budget`) if any. */
function chooseTrain(laid: Laid, options: LineOptions, budget: number): Choice | undefined {
  const { world, ends } = laid;
  const ids = ends.map((e) => (world.stations.find((s) => s.tile === e.tile) as Station).id);
  const flow = flows(world, ids[0] as number, ids[1] as number);
  if (flow.size === 0) return undefined;
  const buildYear = year(world);
  const platform = Math.max(
    2,
    Math.min(
      buildYear < LINE_EARLY_MAX_CARS.before ? LINE_EARLY_MAX_CARS.cars : Infinity,
      ...ends.map((e) => STATION_TYPE_DEFS[e.type].maxTrainLength),
    ),
  );
  const engines = buyableLocomotivesIn(buildYear).filter(
    (l) => l.type !== "electric" && computeBuyTrainPlan(world, l.id, []).valid && l.maxCars > 0,
  );
  const tryOne = (loco: LocomotiveDef, n: number, wait = false): Choice | undefined => {
    const cars = consist(flow, Math.min(n, loco.maxCars), loco, buildYear);
    if (cars.length === 0) return undefined;
    const orders = ordersFor(flow, wait);
    const est = estimateNewTrain(
      world,
      loco.id,
      cars,
      orders.map((o) => ({ stationId: ids[o.end] as number, rule: o.rule })),
    );
    // a works that waits for another input takes this only for a while: still a line to build, with a warning
    if (!est || (est.revenue <= 0 && !est.needs)) return undefined;
    return { loco, cars, orders, price: computeBuyTrainPlan(world, loco.id, cars).cost, est };
  };
  let best: Choice | undefined;
  const affords = (c: Choice): boolean => c.price <= budget;
  const take = (c: Choice | undefined): void => {
    if (!c) return;
    if (
      !best ||
      (affords(c) && !affords(best)) ||
      (affords(c) === affords(best) && score(c) > score(best))
    )
      best = c;
  };
  if (options.cheap) {
    for (const l of [...engines].sort((p, q) => p.cost - q.cost)) {
      take(tryOne(l, options.cars ?? 2));
      if (best && best.est.profit > 0) break;
    }
    return best;
  }
  // the engines worth a look: the newest few and the cheapest
  const short = new Set([
    ...[...engines].sort((p, q) => q.introYear - p.introYear || q.cost - p.cost).slice(0, 5),
    ...[...engines].sort((p, q) => p.cost - q.cost).slice(0, 2),
  ]);
  const start = options.cars ?? Math.min(5, platform);
  for (const l of short) take(tryOne(l, start));
  if (!best) return undefined;
  const loco = best.loco;
  if (options.cars === undefined) {
    for (const n of [2, 3, 4, 7]) if (n !== start && n <= platform) take(tryOne(loco, n));
  }
  if ([...flow.keys()].some((c) => c !== "passengers" && c !== "mail"))
    take(tryOne(loco, best.cars.length, true));
  return best;
}

/** What the new track and stations cost a year to keep. */
function fixedPerYear(state: GameState, laid: Laid): number {
  const y = year(state);
  let month = 0;
  for (const [a, b] of laid.newEdges) {
    const edge = laid.world.trackGraph.getEdge(a, b);
    if (edge) month += trackEdgeMonthlyCost(edge, y);
  }
  for (const e of laid.ends)
    if (e.stationId === undefined) month += stationMonthlyCost(e.type, y).total;
  return month * 12 * (1 + GENERAL_ADMIN_MARKUP);
}

/** What a works or town takes what the first place makes, for the reason "nothing to carry". */
function wantedFrom(state: GameState, from: Place): LineFail["wanted"] {
  if (from.kind !== "industry") return undefined;
  const industry = state.industries[from.id] as Industry;
  const cargo = (Object.keys(INDUSTRIES[industry.type].produces) as CargoType[])[0];
  if (!cargo) return undefined;
  const at = placesAccepting(state, cargo, placeCentre(state, from), 1)[0];
  if (!at) return { cargo };
  return at.kind === "station"
    ? { cargo, stationId: at.stationId }
    : { cargo, industryId: at.industryId };
}

export function planLine(
  state: GameState,
  from: Place,
  to: Place,
  options: LineOptions = {},
): LineResult {
  if (from.kind === to.kind && from.id === to.id) return { ok: false, reason: "same-place" };
  const fromStation = servingStation(state, from);
  if (fromStation && fromStation.id === servingStation(state, to)?.id)
    return { ok: false, reason: "same-place" };
  let laid = findWay(state, [from, to], options);
  if (!("world" in laid)) return laid;

  const withTrain = options.train !== false;
  // livestock is only loaded where there are pens, so they are put up before the trains are compared
  const pens = buildPens(laid);
  let choice: Choice | undefined;
  if (withTrain) {
    const world = laid.world;
    const shed = laid.ends.some((e) => world.stations.find((s) => s.tile === e.tile)?.hasEngineShed)
      ? 0
      : computeEngineShedPlan(laid.world, stationIds(laid)[0]).cost;
    const spent = laid.trackCost + laid.stationCost + pens.cost + shed;
    choice = chooseTrain(laid, options, state.cash - spent);
    if (!choice) {
      // towns beyond the distance people travel
      if (from.kind !== "industry" && to.kind !== "industry")
        return { ok: false, reason: "too-far" };
      return nothingToCarry(state, from, to);
    }
  } else if (flows(laid.world, ...stationIds(laid)).size === 0) {
    return nothingToCarry(state, from, to);
  }

  // a wooden bridge may be too weak for the engine: build it in stone
  if (choice && !runs(laid, choice.loco)) {
    const stone = lay(
      state,
      [from, to],
      laid.ends.map((e) => ({
        tile: e.tile,
        type: e.type,
        ...(e.stationId !== undefined ? { stationId: e.stationId } : {}),
      })) as [Site, Site],
      laid.path,
      "stone",
    );
    if (stone && runs(stone, choice.loco)) laid = stone;
    else return { ok: false, reason: "no-route" };
  }

  const { world } = laid;
  const ids = stationIds(laid);
  const stationAt = (i: 0 | 1): Station => world.stations.find((s) => s.id === ids[i]) as Station;
  let extras = 0;
  let shedAt: 0 | 1 | undefined;
  let waterAt: 0 | 1 | undefined;
  let pensAt: Array<0 | 1> = [];
  let train: LineTrain | undefined;
  if (choice) {
    if (!stationAt(0).hasEngineShed && !stationAt(1).hasEngineShed) {
      const r = buildEngineShed(world, ids[0]);
      if (r.ok) {
        shedAt = 0;
        extras += r.cost;
      }
    }
    const tiles = pathTiles(state, laid.path);
    if (
      choice.loco.type === "steam" &&
      tiles > WATER_TOWER_RANGE_TILES * 0.9 &&
      !stationAt(0).hasWaterTower &&
      !stationAt(1).hasWaterTower
    ) {
      const r = buildWaterTower(world, ids[1]);
      if (r.ok) {
        waterAt = 1;
        extras += r.cost;
      }
    }
    if (choice.cars.includes("livestock")) {
      pensAt = pens.at;
      extras += pens.cost;
    }
    train = {
      locoModelId: choice.loco.id,
      cars: choice.cars,
      orders: choice.orders,
      cost: choice.price,
    };
  }

  const costs = {
    track: laid.trackCost - (laid.land - landOfStations(state, laid)),
    land: laid.land,
    stations: laid.stationCost + extras,
    train: train?.cost ?? 0,
    total: laid.trackCost + laid.stationCost + extras + (train?.cost ?? 0),
  };
  costs.stations -= landOfStations(state, laid);

  let yearly = { profit: 0, revenue: 0, costs: 0 };
  if (choice) {
    const capital = costs.total - costs.train;
    const fixed =
      fixedPerYear(state, laid) +
      capital * PROPERTY_TAX_RATE * DIFFICULTY[state.difficulty].taxMult;
    const share = linePromiseShare(
      choice.cars.includes("passengers"),
      year(state),
      choice.cars.length,
    );
    const revenue = choice.est.revenue * share;
    const running = choice.est.revenue - choice.est.gain;
    yearly = { revenue, costs: running + fixed, profit: revenue - running - fixed };
  }
  const carries = [...new Set(train?.cars ?? [...flows(world, ids[0], ids[1]).keys()])];
  const needs = choice?.est.needs ?? needsAt(state, to, carries) ?? needsAt(state, from, carries);
  return {
    ok: true,
    options,
    ends: laid.ends,
    path: laid.path,
    newEdges: laid.newEdges,
    ...(laid.bridgeType ? { bridgeType: laid.bridgeType } : {}),
    km: pathTiles(state, laid.path) * KM_PER_TILE,
    ...(shedAt !== undefined ? { shedAt } : {}),
    ...(waterAt !== undefined ? { waterAt } : {}),
    pensAt,
    ...(train ? { train } : {}),
    costs,
    yearly,
    carries,
    ...(needs ? { needs } : {}),
    short: Math.max(0, Math.ceil(costs.total - state.cash)),
  };
}

function landOfStations(state: GameState, laid: Laid): number {
  let land = 0;
  for (const e of laid.ends)
    if (e.stationId === undefined) land += computeStationBuildPlan(state, e.tile, e.type).land;
  return land;
}

function nothingToCarry(state: GameState, from: Place, to: Place): LineFail {
  const wanted = wantedFrom(state, from) ?? wantedFrom(state, to);
  return { ok: false, reason: "nothing-to-carry", ...(wanted ? { wanted } : {}) };
}

function stationIds(laid: Laid): [number, number] {
  return laid.ends.map(
    (e) => (laid.world.stations.find((s) => s.tile === e.tile) as Station).id,
  ) as [number, number];
}

/** Livestock pens on the trial world wherever this line would load animals. */
function buildPens(laid: Laid): { at: Array<0 | 1>; cost: number } {
  const { world } = laid;
  const ids = stationIds(laid);
  const out = { at: [] as Array<0 | 1>, cost: 0 };
  const sold = flows(world, ...ids).get("livestock");
  if (!sold) return out;
  for (const i of [0, 1] as const) {
    if (sold[i] <= 0) continue;
    if (world.stations.find((s) => s.id === ids[i])?.improvements.includes("livestockPens"))
      continue;
    const built = buildImprovement(world, ids[i], "livestockPens");
    if (!built.ok) continue;
    out.at.push(i);
    out.cost += built.cost;
  }
  return out;
}

/** Whether the engine can get there and back (bridge weight limits). */
function runs(laid: Laid, loco: LocomotiveDef): boolean {
  const { world } = laid;
  const stationTiles = new Set(world.stations.map((s) => s.tile));
  const [a, b] = [laid.ends[0].tile, laid.ends[1].tile];
  const options = {
    weightClass: loco.weightClass,
    electric: false,
    incomingDirection: -1,
    stationTiles,
  };
  return (
    findTrainRoute(world.map.width, world.trackGraph, a, b, options) !== null &&
    findTrainRoute(world.map.width, world.trackGraph, b, a, options) !== null
  );
}

function pathTiles(state: GameState, path: readonly number[]): number {
  let n = 0;
  for (let i = 0; i + 1 < path.length; i++)
    n += distance(state.map.width, path[i] as number, path[i + 1] as number);
  return n;
}

/** A works at `place` that takes what is carried only until another input is brought too. */
function needsAt(state: GameState, place: Place, carries: readonly CargoType[]): LinePlan["needs"] {
  if (place.kind !== "industry") return undefined;
  const missing = missingInputs(state, place.id).filter((c) => !carries.includes(c));
  return missing[0] ? { industryId: place.id, cargo: missing[0] } : undefined;
}

/**
 * Builds a planned line. All or nothing: the same steps are first run on a copy, and if the money or anything else has changed
 * since planning, nothing is built.
 */
export function buildLine(state: GameState, plan: LinePlan): CommandResult {
  if (plan.costs.total > state.cash) return { ok: false, reason: "cant-afford" };
  const rehearsal = run(trialWorld(state), plan);
  if (!rehearsal.ok) return rehearsal;
  if (rehearsal.cost > state.cash) return { ok: false, reason: "cant-afford" };
  return run(state, plan);
}

function run(state: GameState, plan: LinePlan): CommandResult {
  const before = state.cash;
  const fail = (reason: CommandReasonCode): CommandResult => ({ ok: false, reason });
  if (plan.newEdges.length > 0) {
    const r = buildTrack(state, plan.path, plan.bridgeType);
    if (!r.ok) return r;
  }
  const ids: number[] = [];
  for (const end of plan.ends) {
    let station = state.stations.find((s) => s.tile === end.tile);
    if (!station) {
      if (end.stationId !== undefined) return fail("station-no-track");
      const r = buildStation(state, end.tile, end.type);
      if (!r.ok) return r;
      station = state.stations[state.stations.length - 1] as Station;
    }
    ids.push(station.id);
  }
  if (plan.shedAt !== undefined) {
    const r = buildEngineShed(state, ids[plan.shedAt] as number);
    if (!r.ok) return r;
  }
  if (plan.waterAt !== undefined) {
    const r = buildWaterTower(state, ids[plan.waterAt] as number);
    if (!r.ok) return r;
  }
  for (const i of plan.pensAt) {
    const r = buildImprovement(state, ids[i] as number, "livestockPens");
    if (!r.ok) return r;
  }
  if (plan.train) {
    const shed = ids.find((id) => state.stations.find((s) => s.id === id)?.hasEngineShed);
    if (shed === undefined) return fail("no-engine-shed");
    const bought = buyTrain(state, shed, plan.train.locoModelId, plan.train.cars);
    if (!bought.ok) return bought;
    const train = state.trains[state.trains.length - 1]!;
    // the train starts at the shed, so that is its first stop
    const orders = plan.train.orders.map((o) => ({
      stationId: ids[o.end] as number,
      rule: o.rule,
    }));
    if (orders[0]?.stationId !== shed) orders.reverse();
    const set = setOrders(state, train.id, orders);
    if (!set.ok) return set;
  }
  return { ok: true, cost: before - state.cash };
}

export interface Partner {
  place: Place;
  /** Rough rank, higher is better; only for choosing which to plan in full. */
  score: number;
  cargo: CargoType;
}

/** Places that could trade with `from`, best guess first. Cheap: nothing is planned. */
export function linePartners(state: GameState, from: Place): Partner[] {
  const w = state.map.width;
  const centre = placeCentre(state, from);
  const buildYear = year(state);
  const own = servingStation(state, from);
  const demand = (c: City): number => cityTravelDemand(c, buildYear) / PARTY_SIZE;
  // what the first place offers and takes
  const fromCity =
    from.kind === "city"
      ? state.cities[from.id]
      : from.kind === "station"
        ? state.cities[state.stationEconomy.get(from.id)?.passengerTownId ?? -1]
        : undefined;
  const makes = new Map<CargoType, number>();
  const takes = new Set<CargoType>();
  if (from.kind === "industry") {
    const def = INDUSTRIES[(state.industries[from.id] as Industry).type];
    for (const [c, v] of Object.entries(def.produces)) makes.set(c as CargoType, v);
    for (const c of Object.keys(def.acceptancePoints)) takes.add(c as CargoType);
  } else if (from.kind === "station") {
    const eco = state.stationEconomy.get(from.id);
    for (const [c, v] of Object.entries(eco?.supply ?? {}))
      if (c !== "passengers" && c !== "mail") makes.set(c as CargoType, v);
    for (const c of eco?.accepts ?? []) takes.add(c);
  }
  const worth = (cargo: CargoType, units: number, d: number): number =>
    (units * 12 * computeRevenue(state, cargo, d, Math.max(2, d / 3), 60)) /
      carCapacity(newCar(cargo, buildYear)) -
    d * priceIndex(buildYear) * 400;

  const out: Partner[] = [];
  const add = (place: Place, cargo: CargoType, units: number, tile: number): void => {
    const d = distance(w, centre, tile);
    if (d < 6 || d > LINE_MAX_PARTNER_TILES) return;
    out.push({ place, cargo, score: worth(cargo, units, d) });
  };
  for (const city of state.cities) {
    if (!founded(state, city) || city.id === fromCity?.id) continue;
    const tile = city.anchorY * w + city.anchorX;
    if (own && distance(w, own.tile, tile) < 6) continue;
    const place: Place = { kind: "city", id: city.id };
    if (fromCity) {
      // two trains' worth of travellers is all one new line can carry
      const units = Math.min(demand(fromCity), demand(city), 1500) * PARTY_SIZE;
      add(place, "passengers", units / 2, tile);
    } else {
      const good = [...makes].find(([c]) => c === "goods" || c === "food");
      if (good && city.population >= 5_000) add(place, good[0], good[1], tile);
    }
  }
  for (const i of state.industries) {
    if (from.kind === "industry" && i.id === from.id) continue;
    const def = INDUSTRIES[i.type];
    const tile = i.y * w + i.x;
    const place: Place = { kind: "industry", id: i.id };
    const sold = [...makes].find(([c]) => (def.acceptancePoints[c] ?? 0) >= 8);
    if (sold) add(place, sold[0], sold[1], tile);
    const bought = (Object.entries(def.produces) as Array<[CargoType, number]>).find(([c]) =>
      takes.has(c),
    );
    if (bought && !sold) add(place, bought[0], bought[1], tile);
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Whether an in-bounds tile next to `x`,`y` holds a place (for taps that land just off a small one). */
export function placeNear(state: GameState, x: number, y: number, reach: number): Place | null {
  let best: { place: Place; d: number } | undefined;
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      if (!inBounds(state.map, x + dx, y + dy)) continue;
      const d = Math.hypot(dx, dy);
      if (best && d >= best.d) continue;
      const place = placeAt(state, tileIndex(state.map, x + dx, y + dy));
      if (place) best = { place, d };
    }
  return best?.place ?? null;
}

export interface HandStations {
  /** Ends of the drawn line that get a station, with what they serve. */
  sites: Array<{ tile: number; type: StationType; name: string }>;
  /** Price of the track and the stations together. */
  total: number;
}

/**
 * Phase 114: a line drawn by hand that ends in or beside a town or industry without a station of the player: the stations to go
 * with it, so one tap builds the lot. Null where there is nothing to add.
 */
export function stationsForTrack(
  state: GameState,
  path: readonly number[],
  bridge?: BridgeType,
  tunnel?: boolean,
): HandStations | null {
  if (path.length < 2) return null;
  const world = trialWorld(state);
  const track = buildTrack(world, path, bridge, tunnel);
  if (!track.ok) return null;
  const { map } = state;
  const sites: HandStations["sites"] = [];
  const served = new Set<string>();
  let total = track.cost;
  const reach = STATION_TYPE_DEFS.station.catchmentRadius;
  for (const tile of [path[0] as number, path.at(-1) as number]) {
    if (world.stations.some((s) => s.tile === tile)) continue;
    const near = placeNear(state, tile % map.width, Math.floor(tile / map.width), reach);
    if (!near || near.kind === "station" || servingStation(world, near)) continue;
    const key = `${near.kind}:${near.id}`;
    if (served.has(key)) continue;
    const type: StationType = near.kind === "industry" ? "depot" : "station";
    const radius = STATION_TYPE_DEFS[type].catchmentRadius;
    const want = new Set(placeTiles(state, near));
    if (!stationCatchmentTiles(map, tile, radius).some((t) => want.has(t))) continue;
    const built = buildStation(world, tile, type);
    if (!built.ok) continue;
    served.add(key);
    total += built.cost;
    sites.push({ tile, type, name: placeName(state, near) });
  }
  return sites.length > 0 ? { sites, total } : null;
}

/** Builds a hand-drawn line and its stations, all or nothing. */
export function buildTrackWithStations(
  state: GameState,
  path: readonly number[],
  stations: HandStations,
  bridge?: BridgeType,
  tunnel?: boolean,
): CommandResult {
  if (stations.total > state.cash) return { ok: false, reason: "cant-afford" };
  const run = (s: GameState): CommandResult => {
    const track = buildTrack(s, path, bridge, tunnel);
    if (!track.ok) return track;
    let cost = track.cost;
    for (const site of stations.sites) {
      const r = buildStation(s, site.tile, site.type);
      if (!r.ok) return r;
      cost += r.cost;
    }
    return { ok: true, cost };
  };
  const rehearsal = run(trialWorld(state));
  return rehearsal.ok ? run(state) : rehearsal;
}
