/**
 * What the rival's network earns (Phase 114). It runs no simulated trains: its takings are a sum over the towns its lines join, by the shortest way,
 * limited by the trains on every leg, and over its freight lines. The planner asks the same sum what a line would add.
 */
import { CARGO } from "../../data/cargo";
import { eraReferenceTilesPerDay, priceIndex } from "../../data/economy";
import {
  RIVAL_COST_SHARE,
  RIVAL_MAX_TRAINS,
  RIVAL_MAX_TRAINS_DOUBLE,
  RIVAL_OTHER_INCOME,
  RIVAL_REACH_TILES,
  RIVAL_STRENGTH,
  RIVAL_TRAIN_KEEP,
  RIVAL_TRAIN_LOAD,
  RIVAL_TRIP_TILES,
  RIVAL_UPKEEP,
  WAR_FARE,
} from "../../data/rival";
import { locomotiveById, LOCOMOTIVES } from "../../data/trains";
import { computeBuyTrainPlan } from "../commands";
import { cityTile, tileDistance } from "../contracts/places";
import { fareOf } from "../economy/fare";
import { panicDemandMult } from "../finance/panics";
import type { GameState } from "../state";
import { routeDemandPerMonth } from "../stations/passengerFlows";
import { calendarFromTicks } from "../time";
import type { RivalFreight, RivalLine, RivalState } from "./types";

export const yearOf = (state: GameState): number =>
  calendarFromTicks(state.startYear, state.ticks).year;
/** Dollars of now for dollars of 1830. */
export const money = (state: GameState, amount: number): number =>
  amount * priceIndex(yearOf(state));

/** The rival's engine: the fastest of the day that is not a heavy freight one. */
export function rivalEngine(year: number) {
  const now = LOCOMOTIVES.filter(
    (l) => l.introYear <= year && l.weightClass !== "heavy" && l.type !== "electric",
  );
  return [...now].sort((a, b) => b.maxSpeedKmh - a.maxSpeedKmh || b.introYear - a.introYear)[0]!;
}
export const engineOfLine = (state: GameState, line: RivalLine) =>
  (line.engine ? locomotiveById(line.engine) : undefined) ?? rivalEngine(yearOf(state));
/** A line's speed against the best of the day. */
export const speedOfLine = (state: GameState, line: RivalLine): number =>
  engineOfLine(state, line).maxSpeedKmh / rivalEngine(yearOf(state)).maxSpeedKmh;

export const RIVAL_CARS = ["passengers", "passengers", "passengers", "mail"] as const;
export const carsOfLine = (line: RivalLine) =>
  line.freight ? Array<RivalFreight["cargo"]>(4).fill(line.freight.cargo) : [...RIVAL_CARS];
const prices = new WeakMap<GameState, { tick: number; by: Map<string, number> }>();
export function trainPrice(
  state: GameState,
  engineId = rivalEngine(yearOf(state)).id,
  freight?: RivalFreight,
): number {
  let known = prices.get(state);
  if (known?.tick !== state.ticks)
    prices.set(state, (known = { tick: state.ticks, by: new Map() }));
  const key = `${engineId}:${freight?.cargo ?? ""}`;
  let cost = known.by.get(key);
  if (cost === undefined) {
    const cars = freight ? Array<RivalFreight["cargo"]>(4).fill(freight.cargo) : RIVAL_CARS;
    known.by.set(key, (cost = computeBuyTrainPlan(state, engineId, cars).cost));
  }
  return cost;
}

export const maxTrains = (line: { double?: boolean | undefined }): number =>
  line.double ? RIVAL_MAX_TRAINS_DOUBLE : RIVAL_MAX_TRAINS;

/** A town line as the sum sees it. */
export interface Link {
  a: number;
  b: number;
  tiles: number;
  trains: number;
  speed: number;
  double?: boolean | undefined;
}
export const linkOf = (state: GameState, line: RivalLine): Link => ({
  a: line.a,
  b: line.b,
  // its way from station to station; a line that joins its own track is longer than what was built for it
  tiles: (line.route ?? line.path).length - 1,
  trains: line.trains,
  speed: speedOfLine(state, line),
  double: line.double,
});
export const townLines = (lines: readonly RivalLine[]): RivalLine[] =>
  lines.filter((l) => !l.freight);

export const straightTiles = (state: GameState, a: number, b: number): number =>
  tileDistance(
    state.map.width,
    cityTile(state, state.cities[a]!),
    cityTile(state, state.cities[b]!),
  );

const reaches = new WeakMap<GameState, number>();
/** How far it looks for its next town: farther on a big map with few towns, where the next one is far. */
export function reachOf(state: GameState): number {
  let reach = reaches.get(state);
  if (reach === undefined) {
    const ids = state.cities.filter((c) => c.tiles.length > 0).map((c) => c.id);
    const second = ids
      .map(
        (a) =>
          ids
            .filter((b) => b !== a)
            .map((b) => straightTiles(state, a, b))
            .sort((x, y) => x - y)[1] ?? 0,
      )
      .sort((x, y) => x - y);
    reach = Math.max(RIVAL_REACH_TILES, 1.3 * (second[second.length >> 1] ?? 0));
    reaches.set(state, reach);
  }
  return reach;
}

/** A train's passengers a month over a leg of `tiles`. */
const trainLoad = (tiles: number, speed: number): number =>
  (RIVAL_TRAIN_LOAD * speed * RIVAL_TRIP_TILES) / Math.max(RIVAL_TRIP_TILES / 2, tiles);

export interface Traffic {
  /** Takings less running costs of a month (upkeep, trains' keep and interest apart). */
  takings: number;
  /** Passengers a month over each link, and what each link's trains can take. */
  load: number[];
  room: number[];
  /** Takings by town, for what a town is worth to it. */
  byTown: Map<number, number>;
}

/** What `links` take in a month, `part` of a town's travellers being the rival's. With `fill` every link gets the trains its load asks for first. */
export function traffic(
  state: GameState,
  links: Link[],
  part: (city: number) => number,
  fill = false,
): Traffic {
  const year = yearOf(state);
  const ids = [...new Set(links.flatMap((l) => [l.a, l.b]))].sort((x, y) => x - y);
  const at = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const dist = Array.from({ length: n * n }, () => Infinity);
  /** The first link on the shortest way, and the town it leads to. */
  const via = Array.from({ length: n * n }, () => -1);
  const next = Array.from({ length: n * n }, () => -1);
  links.forEach((l, k) => {
    for (const [i, j] of [
      [at.get(l.a)!, at.get(l.b)!],
      [at.get(l.b)!, at.get(l.a)!],
    ] as const)
      if (l.tiles < dist[i * n + j]!) {
        dist[i * n + j] = l.tiles;
        via[i * n + j] = k;
        next[i * n + j] = j;
      }
  });
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++) {
      const ik = dist[i * n + k]!;
      if (ik === Infinity) continue;
      for (let j = 0; j < n; j++)
        if (i !== j && ik + dist[k * n + j]! < dist[i * n + j]!) {
          dist[i * n + j] = ik + dist[k * n + j]!;
          via[i * n + j] = via[i * n + k]!;
          next[i * n + j] = next[i * n + k]!;
        }
    }

  const war = state.rival?.war;
  const parts = ids.map(part);
  const panic = panicDemandMult(state);
  const rate = (state.rateLevel ?? 1) * RIVAL_STRENGTH[state.difficulty].takings;
  const load = links.map(() => 0);
  const pairs: Array<{ i: number; j: number; way: number[]; fares: number }> = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const run = dist[i * n + j]!;
      if (run === Infinity) continue;
      const [a, b] = [state.cities[ids[i]!]!, state.cities[ids[j]!]!];
      const straight = Math.max(1, straightTiles(state, a.id, b.id));
      // few travel by a long way round
      const direct = Math.min(1, ((1.4 * straight) / run) ** 1.5);
      const people =
        2 *
        routeDemandPerMonth(a.population, b.population, straight, year) *
        direct *
        panic *
        Math.min(parts[i]!, parts[j]!);
      const way: number[] = [];
      let speed = 1;
      for (let x = i; x !== j; x = next[x * n + j]!) {
        const k = via[x * n + j]!;
        way.push(k);
        load[k]! += people;
        speed = Math.min(speed, links[k]!.speed);
      }
      const days = run / (eraReferenceTilesPerDay(year) * speed);
      const cheap = war && (war.cityId === a.id || war.cityId === b.id) ? WAR_FARE : 1;
      const fare =
        (fareOf(year, "passengers", straight, days) * rate * cheap) / CARGO.passengers.capacity;
      pairs.push({ i, j, way, fares: people * fare });
    }

  if (fill)
    links.forEach((l, k) => {
      const want = Math.round(load[k]! / trainLoad(l.tiles, l.speed) + 0.3);
      l.trains = Math.max(l.trains, Math.min(maxTrains(l), Math.max(1, want)));
    });
  const room = links.map((l) => l.trains * trainLoad(l.tiles, l.speed));
  const byTown = new Map<number, number>();
  let takings = 0;
  for (const p of pairs) {
    // a crowded leg leaves its part of the journey's travellers behind
    let seats = 0;
    let run = 0;
    for (const k of p.way) {
      seats += links[k]!.tiles * Math.min(1, room[k]! / Math.max(1e-9, load[k]!));
      run += links[k]!.tiles;
    }
    const served = seats / Math.max(1, run);
    const got = p.fares * served * RIVAL_OTHER_INCOME * (1 - RIVAL_COST_SHARE);
    takings += got;
    for (const id of [ids[p.i]!, ids[p.j]!]) byTown.set(id, (byTown.get(id) ?? 0) + got);
  }
  return { takings, load, room, byTown };
}

/** Units of `cargo` a month that the source of a freight line turns out. */
export const outputOf = (state: GameState, industry: number, cargo: RivalFreight["cargo"]) =>
  state.industryEconomy.get(industry)?.monthlyOutput[cargo] ?? 0;

/** What a freight line takes in a month with `trains`, less running costs, and the units it has room for. */
export function freightTraffic(
  state: GameState,
  freight: RivalFreight,
  tiles: number,
  trains: number,
  speed = 1,
): { takings: number; load: number; room: number } {
  const year = yearOf(state);
  const def = CARGO[freight.cargo];
  const perDay = eraReferenceTilesPerDay(year) * speed;
  const trips = DAYS_A_MONTH / ((2 * tiles) / perDay + 3);
  const room = trains * 4 * def.capacity * trips;
  const load =
    outputOf(state, freight.from, freight.cargo) *
    (freight.playerShare === undefined ? 1 : 1 - freight.playerShare) *
    panicDemandMult(state);
  const straight = tileDistance(state.map.width, freight.fromTile, freight.toTile);
  const fare =
    fareOf(year, freight.cargo, straight, tiles / perDay) *
    (state.rateLevel ?? 1) *
    RIVAL_STRENGTH[state.difficulty].takings;
  return {
    takings: (Math.min(load, room) / def.capacity) * fare * (1 - RIVAL_COST_SHARE),
    load,
    room,
  };
}
const DAYS_A_MONTH = 30;

/** A month's keep of one train. */
export const trainKeep = (state: GameState, line?: RivalLine): number =>
  (RIVAL_TRAIN_KEEP * trainPrice(state, undefined, line?.freight)) / 12;
export const invested = (rival: RivalState): number => rival.lines.reduce((n, l) => n + l.spent, 0);
export const upkeepOf = (spent: number): number => (spent * RIVAL_UPKEEP) / 12;

/** The rival's part of a town's travellers: all of them where it is alone. */
export const rivalPart = (state: GameState, city: number): number =>
  1 - (state.rival?.towns.find((t) => t.cityId === city)?.playerShare ?? 0);

/** A month of its open lines: takings less running, keep of trains and upkeep (interest apart). */
export function monthlyTraffic(
  state: GameState,
  rival: RivalState,
): { profit: number; lines: Map<RivalLine, { load: number; room: number }> } {
  const open = rival.lines.filter((l) => l.openedTick !== undefined);
  const town = townLines(open);
  const t = traffic(
    state,
    town.map((l) => linkOf(state, l)),
    (id) => rivalPart(state, id),
  );
  const lines = new Map<RivalLine, { load: number; room: number }>();
  town.forEach((l, i) => lines.set(l, { load: t.load[i]!, room: t.room[i]! }));
  let profit = t.takings;
  for (const l of open) {
    if (l.freight) {
      const f = freightTraffic(
        state,
        l.freight,
        linkOf(state, l).tiles,
        l.trains,
        speedOfLine(state, l),
      );
      profit += f.takings;
      lines.set(l, f);
    }
    profit -= l.trains * trainKeep(state, l);
  }
  profit -= upkeepOf(invested(rival));
  return { profit, lines };
}
