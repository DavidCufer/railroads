/**
 * What a train would earn in a year, before it is bought (Phase 93). Pure: it puts the train on a copy of the network, takes
 * the supply every stop would then have (the same `computeStationEconomies` the game runs), fills the cars stop by stop, and
 * prices the trips and the running costs with the formulas of the real books (`computeRevenue`, `costs.ts`). Left out,
 * because it can't be known ahead: breakdowns, waiting behind other trains, and the growth of towns and mines.
 */
import type { CargoType } from "../../data/cargo";
import { CARGO, MIN_REVENUE_DISTANCE_TILES } from "../../data/cargo";
import { MAX_WAIT_DAYS, PARTY_SIZE, WEAR_ROUTINE_SHARE, priceIndex } from "../../data/economy";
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
import { hasImprovement, stationStorageCap } from "../stations/improvements";
import { collectPickups } from "../stations/pickups";
import { DAYS_PER_MONTH, DAYS_PER_YEAR, calendarFromTicks } from "../time";
import { carCapacity, newCar } from "./capacity";
import { AVERAGE_SPEED_SHARE, estimateRoundTripDays } from "./headway";
import { computeRevenue } from "./loading";
import type { Train, TrainOrder } from "./types";

export interface TrainEstimate {
  /** Dollars a year. `profit` is what the train's own books would show: track and stations are shared, not in it. */
  revenue: number;
  costs: number;
  profit: number;
}

/** A load on board while the estimate walks the stops: units picked up at one stop for another (people name their stop). */
interface Lot {
  from: number;
  to: number | undefined;
  units: number;
  boardedDay: number;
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
  const seats = (t: Train, cargo: CargoType): number =>
    t.cars.reduce((n, c) => n + (c.cargoType === cargo ? carCapacity(c) : 0), 0);

  const moveDays = estimateRoundTripDays(view, probe);
  const cargos = [...new Set(cars)];
  const demandMult = panicDemandMult(state);

  /** This train's part of a stop's cargo: by the space each train offers there a day. */
  const roundTrips = new Map<Train, number>([[probe, moveDays]]);
  const share = (cargo: CargoType, from: number, to: number | undefined): number => {
    let all = 0;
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
    }
    return all > 0 ? mine / all : 0;
  };

  /** Walks the orders until the loads repeat; returns one round's revenue, handled fares and average load. */
  const walk = (
    roundDays: number,
  ): { revenue: number; fares: number; load: number; wait: number } => {
    let revenue = 0;
    let fares = 0;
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
        const accepted = eco?.accepts.includes(cargo) ?? false;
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
          if (people || cargo === "mail") fares += paid;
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
          const want = routes.map(
            (r) =>
              (r.perMonth / DAYS_PER_MONTH) *
              demandMult *
              Math.min(interval, MAX_WAIT_DAYS) *
              share(cargo, here, r.destination),
          );
          const total = want.reduce((a, b) => a + b, 0);
          const fit = total > 0 ? Math.min(1, room / total) : 0;
          routes.forEach((r, k) =>
            lots.push({
              from: here,
              to: r.destination,
              units: (want[k] as number) * fit,
              boardedDay: i,
            }),
          );
        } else {
          const sold = stops.some(
            (o) =>
              o.stationId !== here && view.stationEconomy.get(o.stationId)?.accepts.includes(cargo),
          );
          if (!sold || (accepted && cargo !== "mail")) continue;
          const perDay =
            (((eco?.supply[cargo] ?? 0) * demandMult) / DAYS_PER_MONTH) *
            share(cargo, here, undefined);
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
          if (units > 0) lots.push({ from: here, to: undefined, units, boardedDay: i });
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
    return { revenue, fares, load: tiles > 0 ? loadTiles / tiles : 0, wait };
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
  const costs =
    locoRunningCostPerYear(loco, 0, year) +
    carsUpkeepPerYear(probe.cars, year) +
    trainWagesPerYear(loco, probe.cars, year) +
    handlingCost(round.fares * rounds, year) +
    tilesPerYear *
      (fuelUnitsPerTile(loco, loaded) * priceIndex(year) * fuelPriceMult(state, loco.type) +
        repairUnitsPerTile(loco) * repairCostPerUnit(loco, 0, year) +
        wearUnitsPerTile(loco, loaded, loco.maxSpeedKmh * AVERAGE_SPEED_SHARE) *
          wearCostPerUnit(year) *
          WEAR_ROUTINE_SHARE);
  const revenue = round.revenue * rounds;
  return { revenue, costs, profit: revenue - costs };
}
