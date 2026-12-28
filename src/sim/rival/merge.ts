/** Buying the rival (Phase 113): its lines, stations and trains become the player's, as real track and trains. */
import type { CommandResult } from "../commands";
import {
  buildStation,
  buildTrack,
  buyTrain,
  refreshStationEconomy,
  setOrders,
  upgradeTrack,
} from "../commands";
import { addExpense } from "../finance/ledger";
import { note } from "../finance/books";
import { pushNews } from "../news";
import type { GameState } from "../state";
import type { RivalLine, RivalState } from "./types";
import type { Station } from "../stations/types";
import { calendarFromTicks } from "../time";
import { findTrainRoute } from "../trains/route";
import { suggestLegalConnection } from "../trackSuggest";
import { stationCoversCity } from "../contracts/places";
import { QUARTERS } from "../../data/rival";
import { SELL_REFUND_FRACTION } from "../../data/trains";
import { forSale, openLines, quarterPrice, rivalEngine } from "./company";
import { carsOfLine } from "./economy";
import { STATION_TYPE_DEFS } from "../../data/stations";
import { stationCatchmentTiles } from "../stations/placement";

export interface Merger {
  lines: number;
  trains: number;
}

/** The player's own station in a town. */
const ownStation = (state: GameState, cityId: number): Station | undefined =>
  state.stations.find((s) => !s.passingLoop && stationCoversCity(state, s, state.cities[cityId]!));

/** An end of a line: its tile, and the player's own station that would serve the same. */
interface End {
  tile: number;
  own: () => Station | undefined;
}
function endsOf(state: GameState, rival: RivalState, line: RivalLine): [End, End] {
  const f = line.freight;
  if (!f) {
    const town = (id: number): End => ({
      tile: rival.towns.find((t) => t.cityId === id)!.tile,
      own: () => ownStation(state, id),
    });
    return [town(line.a), town(line.b)];
  }
  const works = (tile: number, industry: number): End => ({
    tile,
    own: () => {
      const at = state.industries[industry]!;
      const home = at.y * state.map.width + at.x;
      return state.stations.find(
        (s) =>
          !s.passingLoop &&
          stationCatchmentTiles(
            state.map,
            s.tile,
            STATION_TYPE_DEFS[s.type].catchmentRadius,
          ).includes(home),
      );
    },
  });
  return [works(f.fromTile, f.from), works(f.toTile, f.to)];
}

/** Lays the rival's line; where the rules refuse it beside the player's track, a way round, unless the player's own track links its ends. */
function lay(state: GameState, line: RivalLine, ends: [End, End], year: number): number[] {
  if (buildTrack(state, line.path).ok) return line.path;
  const [a, b] = [ends[0].own(), ends[1].own()];
  if (a && b && linked(state, a, b, year)) return [];
  const onTrack = (tile: number): boolean => state.trackGraph.neighborsOf(tile).length > 0;
  const start = onTrack(line.path[0]!) || !a ? line.path[0]! : a.tile;
  for (const to of b ? [line.path.at(-1)!, b.tile] : [line.path.at(-1)!]) {
    const other = suggestLegalConnection(state, start, to, year);
    if (other?.path.at(-1) === to && buildTrack(state, other.path).ok) return other.path;
  }
  return [];
}

/** The station of the rival at the end, or the player's own in the same place when the rails do not take one there. */
function stationFor(state: GameState, end: End): Station | undefined {
  buildStation(state, end.tile, "station");
  const station = state.stations.find((s) => s.tile === end.tile) ?? end.own();
  if (!station) return undefined;
  station.hasEngineShed = true;
  station.hasWaterTower = true;
  return station;
}

/** Whether the rival's engine finds a way between two stations. */
function linked(state: GameState, a: Station, b: Station, year: number): boolean {
  const route = findTrainRoute(state.map.width, state.trackGraph, a.tile, b.tile, {
    weightClass: rivalEngine(year).weightClass,
    electric: false,
    incomingDirection: -1,
    stationTiles: new Set(state.stations.map((s) => s.tile)),
  });
  return route !== null;
}

/** Buys a quarter of the rival; with the last one the company. */
export function buyRivalImpl(state: GameState): CommandResult & { merger?: Merger } {
  const rival = state.rival;
  if (!rival || !forSale(state)) return { ok: false, reason: "rival-not-for-sale" };
  const price = quarterPrice(state);
  if (state.cash < price) return { ok: false, reason: "cant-afford" };
  if (rival.quarters + 1 < QUARTERS) {
    rival.quarters++;
    state.cash -= price;
    state.finance.capitalInvested += price;
    addExpense(state, "construction", price, "b:shares");
    pushNews(state, { kind: "rival", event: "quarter", amount: price });
    return { ok: true, cost: price };
  }
  const { year } = calendarFromTicks(state.startYear, state.ticks);
  rival.quarters = QUARTERS;
  rival.status = "bought";
  delete rival.bid;

  // The works are paid with the price: laid with money that is put back afterwards, and no contract pays for them.
  const books = structuredClone(state.finance);
  const cash = state.cash;
  const contracts = state.contracts.active;
  state.contracts.active = [];
  state.cash = 1e12;
  const merger: Merger = { lines: 0, trains: 0 };
  let sold = 0;
  for (const line of openLines(rival)) {
    const ends = endsOf(state, rival, line);
    const path = lay(state, line, ends, year);
    // several trains on a long single line would wait for each other: the rival's have two tracks
    if ((line.trains > 1 || line.double) && path.length > 0) upgradeTrack(state, path);
    const [a, b] = ends.map((end) => stationFor(state, end));
    if (!a || !b || a === b || !linked(state, a, b, year)) {
      // no way in beside the player's own track: its rails and trains are sold
      sold += SELL_REFUND_FRACTION * line.spent;
      continue;
    }
    merger.lines++;
    for (let i = 0; i < line.trains; i++) {
      const at = i % 2 ? b : a;
      if (!buyTrain(state, at.id, rivalEngine(year).id, carsOfLine(line)).ok) continue;
      const train = state.trains.at(-1)!;
      setOrders(
        state,
        train.id,
        (i % 2 ? [b, a] : [a, b]).map((s) => ({ stationId: s.id, rule: "auto" as const })),
      );
      merger.trains++;
    }
  }
  state.finance = books;
  state.contracts.active = contracts;
  state.cash = cash - price + sold;
  state.finance.capitalInvested += price;
  addExpense(state, "construction", price, "b:shares");
  note(state, "sold", sold);
  refreshStationEconomy(state);
  pushNews(state, { kind: "rival", event: "bought", amount: price });
  return { ok: true, cost: price, merger };
}
