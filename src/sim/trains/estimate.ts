/**
 * What a train would earn in a year, before it is bought (Phase 93). Pure: it puts the train on a copy of the network, takes
 * the supply every stop would then have (the same `computeStationEconomies` the game runs), fills the cars stop by stop, and
 * prices the trips and the running costs with the formulas of the real books (`computeRevenue`, `costs.ts`). Left out,
 * because it can't be known ahead: breakdowns, waiting behind other trains, and the growth of towns and mines.
 */
import { courseMult } from "../board";
import type { CargoType } from "../../data/cargo";
import { CARGO, MIN_REVENUE_DISTANCE_TILES } from "../../data/cargo";
import {
  GENERAL_ADMIN_MARKUP,
  MAX_WAIT_DAYS,
  PARTY_SIZE,
  WEAR_ROUTINE_SHARE,
  priceIndex,
} from "../../data/economy";
import { DEFAULT_FULL_LOAD_MAX_WAIT_DAYS, locomotiveById } from "../../data/trains";
import {
  carsUpkeepPerYear,
  fuelUnitsPerTile,
  handlingCost,
  locoRunningCostPerYear,
  repairCostPerUnit,
  repairUnitsPerTile,
  trainWagesPerYear,
  wearCostPerUnit,
  wearUnitsPerTile,
} from "../finance/costs";
import { fuelPriceMult, panicDemandMult } from "../finance/panics";
import type { GameState } from "../state";
import { destinationSets, passengerNetwork } from "../stations/destinations";
import { computeStationEconomies } from "../stations/economy";
import { PICKUP_WINDOW_MONTHS } from "../stations/flow";
import { hasImprovement, stationStorageCap } from "../stations/improvements";
import { collectPickups } from "../stations/pickups";
import { carriedLastMonth } from "../stations/routeCarried";
import { DAYS_PER_MONTH, DAYS_PER_YEAR, MONTHS_PER_YEAR, calendarFromTicks } from "../time";
import { carCapacity, newCar } from "./capacity";
import { AVERAGE_SPEED_SHARE, estimateRoundTripDays } from "./headway";
import { computeRevenue, missingPartner } from "./loading";
import type { Train, TrainOrder } from "./types";

export interface TrainEstimate {
  /** Dollars a year. `profit` is what the train's own books would show: track and stations are shared, not in it. */
  revenue: number;
  costs: number;
  profit: number;
  /** What the company's yearly profit would change by: people and goods this train would only take from trains already running
   * there don't count (Phase 94). The same as `profit` on a new line, below zero on a full one. */
  gain: number;
  /** A works on the route that takes this train's cargo only until its store is full, for want of `cargo` (Phase 95): what
   * is brought there earns nothing in the long run, and isn't counted. */
  needs?: { industryId: number; cargo: CargoType };
}

/** A load on board while the estimate walks the stops: units picked up at one stop for another (people name their stop). */
interface Lot {
  from: number;
  to: number | undefined;
  units: number;
  boardedDay: number;
  /** Part of the units nobody carries today (the rest is taken from the company's other trains). */
  fresh: number;
}

/** How a stop is served: this train's share of the seats offered there, and how full the other trains run (1 with none). */
interface Service {
  share: number;
  full: number;
}

const calls = (o: TrainOrder): boolean => o.rule !== "passThrough";

/** The yearly result of a new train with these cars and stops, or undefined while it has no route or no cars. */
export function estimateNewTrain(
  state: GameState,
  locoModelId: string,
  cars: readonly CargoType[],
  orders: readonly TrainOrder[],
): TrainEstimate | undefined {
  const loco = locomotiveById(locoModelId);
  const stops = orders.filter(calls);
  if (!loco || cars.length === 0 || new Set(stops.map((o) => o.stationId)).size < 2)
    return undefined;
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  // Only the fields the estimates below read; the train never enters the game.
  const probe = {
    id: -1,
    locoModelId,
    cars: cars.map((c) => newCar(c, year)),
    orders: orders.map((o) => ({ ...o })),
  } as unknown as Train;
  const trains = [...state.trains, probe];
  const view: GameState = { ...state, trains };
  view.stationEconomy = computeStationEconomies(
    state.map,
    state.cities,
    state.industries,
    state.stations,
    year,
    state.industryEconomy,
    destinationSets(trains),
    passengerNetwork(view),
    collectPickups(view),
  );

  const stationOf = (id: number): GameState["stations"][number] | undefined =>
    state.stations.find((s) => s.id === id);
  const w = state.map.width;
  const distance = (a: number, b: number): number => {
    const ta = stationOf(a)?.tile ?? 0;
    const tb = stationOf(b)?.tile ?? 0;
    return Math.hypot((ta % w) - (tb % w), Math.floor(ta / w) - Math.floor(tb / w));
  };
  let needs: TrainEstimate["needs"];
  /** Whether a stop takes `cargo` year after year. */
  const takesAt = new Map<string, boolean>();
  const takes = (id: number, cargo: CargoType): boolean => {
    const key = `${id}-${cargo}`;
    let ok = takesAt.get(key);
    if (ok === undefined) {
      ok = view.stationEconomy.get(id)?.accepts.includes(cargo) ?? false;
      const partner = ok ? missingPartner(view, id, cargo) : undefined;
      if (partner) {
        ok = false;
        needs ??= partner;
      }
      takesAt.set(key, ok);
    }
    return ok;
  };
  const seats = (t: Train, cargo: CargoType): number =>
    t.cars.reduce((n, c) => n + (c.cargoType === cargo ? carCapacity(c) : 0), 0);

  const moveDays = estimateRoundTripDays(view, probe);
  const cargos = [...new Set(cars)];
  const demandMult = panicDemandMult(state);

  /** This train's part of a stop's cargo and how full the others run: by the space each train offers there a day. */
  const roundTrips = new Map<Train, number>([[probe, moveDays]]);
  /** Of `units` this train would take per visit, the part the company gains. What today's trains leave behind (`supply - taken`)
   * they leave for one of two reasons: they are full, and then a new train takes those people up to its own seats; or they run
   * part-empty and people give up waiting, and then one more train shortens the wait only by its share of the service. */
  const freshPart = (
    units: number,
    interval: number,
    supply: number,
    taken: number,
    service: Service,
  ): number => {
    const mine = (units / interval) * DAYS_PER_MONTH;
    if (mine <= 0) return 0;
    const reached = service.full + (1 - service.full) * service.share;
    return Math.min(1, (Math.max(0, supply - taken) * reached) / mine);
  };
  const pickups = collectPickups(state).history;
  /** People a month who gave up waiting at a station: the last year's average, or last month if that is more (a young line). */
  const lostPerMonth = (id: number): number => {
    const flow = state.stationFlow.get(id);
    const year = (flow?.lastYear.passengers?.lostUnits ?? 0) / MONTHS_PER_YEAR;
    return Math.max(year, flow?.lastMonth.passengers?.lostUnits ?? 0);
  };
  const serviceOf = (cargo: CargoType, from: number, to: number | undefined): Service => {
    let all = 0;
    let filled = 0;
    let mine = 0;
    for (const t of trains) {
      if (t.laidUp || seats(t, cargo) <= 0) continue;
      const visits = t.orders.filter((o) => calls(o) && o.stationId === from).length;
      if (visits === 0) continue;
      if (to !== undefined && !t.orders.some((o) => calls(o) && o.stationId === to)) continue;
      let rt = roundTrips.get(t);
      if (rt === undefined) roundTrips.set(t, (rt = estimateRoundTripDays(view, t)));
      const space = (seats(t, cargo) * visits) / Math.max(1, rt);
      all += space;
      if (t === probe) mine = space;
      else filled += space * (t.loadShare ?? 1);
    }
    return { share: all > 0 ? mine / all : 0, full: all > mine ? filled / (all - mine) : 1 };
  };

  /** Walks the orders until the loads repeat; returns one round's revenue, handled fares and average load. */
  const walk = (
    roundDays: number,
  ): {
    revenue: number;
    fares: number;
    freshRevenue: number;
    freshFares: number;
    load: number;
    wait: number;
  } => {
    let revenue = 0;
    let fares = 0;
    let freshRevenue = 0;
    let freshFares = 0;
    let loadTiles = 0;
    let tiles = 0;
    let wait = 0;
    const aboard = new Map<CargoType, Lot[]>(cargos.map((c) => [c, []]));
    const legDays = roundDays / stops.length;
    for (let i = 0; i < stops.length * 2; i++) {
      const counted = i >= stops.length; // the first round only fills the train
      const order = stops[i % stops.length] as TrainOrder;
      const here = order.stationId;
      const next = (stops[(i + 1) % stops.length] as TrainOrder).stationId;
      const station = stationOf(here);
      const eco = view.stationEconomy.get(here);
      const visits = stops.filter((o) => o.stationId === here).length;
      const interval = roundDays / visits;
      for (const cargo of cargos) {
        let lots = aboard.get(cargo) as Lot[];
        const accepted = takes(here, cargo);
        const people = cargo === "passengers";
        const keep: Lot[] = [];
        for (const lot of lots) {
          const off = accepted && lot.from !== here && (!people || lot.to === here);
          if (!off) {
            keep.push(lot);
            continue;
          }
          const d = distance(lot.from, here);
          if (!counted || d < MIN_REVENUE_DISTANCE_TILES) continue;
          if (CARGO[cargo].chainLeg === "intermediate") continue;
          const days = Math.max(1, (i - lot.boardedDay) * legDays);
          const paid =
            (computeRevenue(state, cargo, d, days, loco.maxSpeedKmh) *
              lot.units *
              (people ? PARTY_SIZE : 1)) /
            CARGO[cargo].capacity;
          revenue += paid;
          freshRevenue += paid * lot.fresh;
          if (people || cargo === "mail") {
            fares += paid;
            freshFares += paid * lot.fresh;
          }
        }
        lots = keep;
        aboard.set(cargo, lots);
        if (!station || order.rule === "unloadOnly") continue;
        if (cargo === "livestock" && !hasImprovement(station, "livestockPens")) continue;
        let room = seats(probe, cargo) - lots.reduce((n, l) => n + l.units, 0);
        if (room <= 0) continue;
        if (people) {
          const routes = (eco?.passengerRoutes ?? []).filter((r) =>
            stops.some((o) => o.stationId === r.destination),
          );
          const routesTotal = (eco?.passengerRoutes ?? []).reduce((n, x) => n + x.perMonth, 0);
          const services = routes.map((r) => serviceOf(cargo, here, r.destination));
          const want = routes.map(
            (r, k) =>
              (r.perMonth / DAYS_PER_MONTH) *
              demandMult *
              Math.min(interval, MAX_WAIT_DAYS) *
              (services[k] as Service).share,
          );
          const total = want.reduce((a, b) => a + b, 0);
          const fit = total > 0 ? Math.min(1, room / total) : 0;
          routes.forEach((r, k) => {
            const units = (want[k] as number) * fit;
            // What the route's trains leave behind, but no more than the people who really gave up here (its part of them).
            const carried = carriedLastMonth(state, here, r.destination);
            const demand = r.perMonth * demandMult;
            const gaveUp = lostPerMonth(here) * (r.perMonth / Math.max(1e-9, routesTotal));
            const taken = carried > 0 ? Math.max(carried, demand - gaveUp) : 0;
            const fresh = freshPart(units, interval, demand, taken, services[k] as Service);
            lots.push({ from: here, to: r.destination, units, boardedDay: i, fresh });
          });
        } else {
          const sold = stops.some((o) => o.stationId !== here && takes(o.stationId, cargo));
          if (!sold || (accepted && cargo !== "mail")) continue;
          const service = serviceOf(cargo, here, undefined);
          const perDay =
            (((eco?.supply[cargo] ?? 0) * demandMult) / DAYS_PER_MONTH) * service.share;
          const cap =
            cargo === "mail" ? perDay * DAYS_PER_MONTH : stationStorageCap(station, cargo);
          let units = Math.min(room, cap, perDay * interval);
          if (order.rule === "fullLoad" && units < room && perDay > 0) {
            const days = Math.min(
              order.maxWaitDays ?? DEFAULT_FULL_LOAD_MAX_WAIT_DAYS,
              (room - units) / perDay,
            );
            units = Math.min(room, units + days * perDay);
            if (counted) wait = Math.max(wait, days);
          }
          room -= units;
          if (units > 0) {
            const supply = (eco?.supply[cargo] ?? 0) * demandMult;
            const taken = (pickups.get(here)?.[cargo] ?? 0) / PICKUP_WINDOW_MONTHS;
            const fresh = freshPart(units, interval, supply, taken, service);
            lots.push({ from: here, to: undefined, units, boardedDay: i, fresh });
          }
        }
      }
      if (counted) {
        const d = distance(here, next);
        let filled = 0;
        for (const c of cargos)
          filled += (aboard.get(c) as Lot[]).reduce((n, l) => n + l.units, 0) / seatsPerCar(c);
        tiles += d;
        loadTiles += d * Math.min(1, filled / cars.length);
      }
    }
    const load = tiles > 0 ? loadTiles / tiles : 0;
    return { revenue, fares, freshRevenue, freshFares, load, wait };
  };
  const seatsPerCar = (cargo: CargoType): number => carCapacity(newCar(cargo, year));

  let round = walk(moveDays);
  let roundDays = moveDays;
  if (round.wait > 0) {
    roundDays = moveDays + round.wait;
    round = walk(roundDays);
  }
  const rounds = DAYS_PER_YEAR / roundDays;

  let tilesPerRound = 0;
  for (let i = 0; i < orders.length; i++)
    tilesPerRound += distance(
      (orders[i] as TrainOrder).stationId,
      (orders[(i + 1) % orders.length] as TrainOrder).stationId,
    );
  const tilesPerYear = tilesPerRound * rounds;
  const loaded = probe.cars.map((c) => ({ ...c, loadedUnits: carCapacity(c) * round.load }));
  const course = courseMult(state, "running");
  const costs =
    (locoRunningCostPerYear(loco, 0, year) + carsUpkeepPerYear(probe.cars, year)) * course +
    trainWagesPerYear(loco, probe.cars, year) +
    handlingCost(round.fares * rounds, year) +
    tilesPerYear *
      ((fuelUnitsPerTile(loco, loaded) * priceIndex(year) * fuelPriceMult(state, loco.type) +
        repairUnitsPerTile(loco) * repairCostPerUnit(loco, 0, year)) *
        course +
        wearUnitsPerTile(loco, loaded, loco.maxSpeedKmh * AVERAGE_SPEED_SHARE) *
          wearCostPerUnit(year) *
          WEAR_ROUTINE_SHARE);
  const revenue = round.revenue * rounds;
  // The handling of people the other trains carry today is paid already.
  // The head office grows with the running costs; a train's own books leave it out.
  const freshCosts =
    (costs - handlingCost((round.fares - round.freshFares) * rounds, year)) *
    (1 + GENERAL_ADMIN_MARKUP);
  return {
    revenue,
    costs,
    profit: revenue - costs,
    gain: round.freshRevenue * rounds - freshCosts,
    ...(needs ? { needs } : {}),
  };
}
