/** Which towns each railway serves, and how the travellers of a shared one split (Phase 113). Pure reads, but for `applyRivalShare`. */
import {
  FIRST_FAVOUR,
  SERVICE_TRAINS_MAX,
  SHARE_MAX,
  SHARE_MIN,
  STATION_WEIGHT,
  WAR_PULL,
} from "../../data/rival";
import { STATION_TYPE_DEFS } from "../../data/stations";
import { stationCoversCity } from "../contracts/places";
import { stationCatchmentTiles } from "../stations/placement";
import type { City } from "../economy/types";
import type { GameState } from "../state";
import type { Station } from "../stations/types";
import type { Railway, RivalFreight, RivalLine } from "./types";

/** The rival while it is in business. */
export const activeRival = (state: GameState) =>
  state.rival?.status === "running" ? state.rival : undefined;

/** The player's stations where a train has taken something on board or brought something. */
function busyStations(state: GameState): Station[] {
  return state.stations.filter((s) => {
    const flow = state.stationFlow.get(s.id);
    if (s.passingLoop || !flow) return false;
    return [flow.month, flow.lastMonth, flow.year, flow.lastYear].some((p) =>
      Object.values(p).some((f) => (f.sent ?? 0) + (f.delivered ?? 0) > 0),
    );
  });
}

export function playerServes(state: GameState, city: City): boolean {
  return busyStations(state).some((s) => stationCoversCity(state, s, city));
}
/** Towns the player's trains serve. */
export function playerTowns(state: GameState): Set<number> {
  const busy = busyStations(state);
  return new Set(
    state.cities
      .filter((c) => c.tiles.length > 0 && busy.some((s) => stationCoversCity(state, s, c)))
      .map((c) => c.id),
  );
}

/** What the service of each railway in a town counts for: trains that call, the station, and who was first. */
export function serviceOf(state: GameState, city: City): Record<Railway, number> {
  const rival = state.rival;
  const stations = state.stations.filter(
    (s) => !s.passingLoop && stationCoversCity(state, s, city),
  );
  const ids = new Set(stations.map((s) => s.id));
  const calls = state.trains.filter(
    (t) => !t.laidUp && t.orders.some((o) => ids.has(o.stationId)),
  ).length;
  const weight = Math.max(0, ...stations.map((s) => STATION_WEIGHT[s.type]));
  const theirs = (rival?.lines ?? [])
    .filter((l) => l.openedTick !== undefined && (l.a === city.id || l.b === city.id))
    .reduce((n, l) => n + l.trains, 0);
  const big = rival?.towns.find((t) => t.cityId === city.id)?.big;
  const pull =
    (big ? STATION_WEIGHT.terminal : 1) * (rival?.war?.cityId === city.id ? WAR_PULL : 1);
  const favour = (who: Railway): number => (rival?.first[city.id] === who ? FIRST_FAVOUR : 1);
  return {
    you: Math.min(SERVICE_TRAINS_MAX, calls) * weight * favour("you"),
    rival: Math.min(SERVICE_TRAINS_MAX, theirs) * pull * favour("rival"),
  };
}

/** The share of a shared town's travellers the player's service deserves; the real one moves towards it. */
export function deservedShare(state: GameState, city: City): number {
  const { you, rival } = serviceOf(state, city);
  if (you + rival <= 0) return SHARE_MIN;
  return Math.min(SHARE_MAX, Math.max(SHARE_MIN, you / (you + rival)));
}

/** The player's share of a town's travellers: 1 without a rival there. */
export function playerShareAt(state: GameState, cityId: number): number {
  return activeRival(state)?.towns.find((t) => t.cityId === cityId)?.playerShare ?? 1;
}

/** The player's stations that draw on the industry. */
function stationsAtIndustry(state: GameState, industry: number): Station[] {
  const at = state.industries[industry];
  if (!at) return [];
  const tile = at.y * state.map.width + at.x;
  return state.stations.filter(
    (s) =>
      !s.passingLoop &&
      stationCatchmentTiles(state.map, s.tile, STATION_TYPE_DEFS[s.type].catchmentRadius).includes(
        tile,
      ),
  );
}

/** The share of a freight source's output the player's service deserves; undefined while the player loads none of it. */
export function deservedFreightShare(
  state: GameState,
  line: RivalLine,
  freight: RivalFreight,
): number | undefined {
  const stations = stationsAtIndustry(state, freight.from);
  const loading = stations.filter((s) => {
    const flow = state.stationFlow.get(s.id);
    return [flow?.month, flow?.lastMonth, flow?.year].some(
      (p) => (p?.[freight.cargo]?.sent ?? 0) > 0,
    );
  });
  if (loading.length === 0) return undefined;
  const ids = new Set(loading.map((s) => s.id));
  const calls = state.trains.filter(
    (t) => !t.laidUp && t.orders.some((o) => ids.has(o.stationId)),
  ).length;
  const you =
    Math.min(SERVICE_TRAINS_MAX, calls) * Math.max(...loading.map((s) => STATION_WEIGHT[s.type]));
  const share = you / Math.max(1e-9, you + Math.min(SERVICE_TRAINS_MAX, line.trains));
  return Math.min(SHARE_MAX, Math.max(SHARE_MIN, share));
}

/** What the rival loads at a source is not there for the player's stations. */
function applyFreightShare(state: GameState): void {
  for (const line of state.rival!.lines) {
    const f = line.freight;
    if (!f || f.playerShare === undefined || line.openedTick === undefined) continue;
    const output = state.industryEconomy.get(f.from)?.monthlyOutput[f.cargo] ?? 0;
    const stations = stationsAtIndustry(state, f.from);
    const lost = (output * (1 - f.playerShare)) / Math.max(1, stations.length);
    for (const s of stations) {
      const supply = state.stationEconomy.get(s.id)?.supply;
      if (supply?.[f.cargo]) supply[f.cargo] = Math.max(0, supply[f.cargo]! - lost);
    }
  }
}

/** Takes the rival's travellers and mail off the stations' freshly computed supply (`refreshStationEconomy`). A journey counts by the end where
 * the player's share is smaller. */
export function applyRivalShare(state: GameState): void {
  if (!activeRival(state)) return;
  applyFreightShare(state);
  if (!state.rival!.towns.some((t) => t.playerShare !== undefined)) return;
  for (const eco of state.stationEconomy.values()) {
    if (eco.passengerTownId === undefined) continue;
    const home = playerShareAt(state, eco.passengerTownId);
    if (eco.supply.mail) eco.supply.mail *= home;
    if (!eco.passengerRoutes) {
      if (eco.supply.passengers) eco.supply.passengers *= home;
      continue;
    }
    const before = eco.passengerRoutes.reduce((n, r) => n + r.perMonth, 0);
    eco.passengerRoutes = eco.passengerRoutes.map((r) => ({
      ...r,
      perMonth: r.perMonth * Math.min(home, playerShareAt(state, r.cityId)),
    }));
    if (before <= 0) continue;
    const left = eco.passengerRoutes.reduce((n, r) => n + r.perMonth, 0) / before;
    if (eco.supply.passengers) eco.supply.passengers *= left;
    if (eco.passengerPool) eco.passengerPool *= left;
  }
}
