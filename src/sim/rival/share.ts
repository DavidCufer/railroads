/** Which towns each railway serves, and how the travellers of a shared one split (Phase 113). Pure reads, but for `applyRivalShare`. */
import {
  FIRST_FAVOUR,
  SERVICE_TRAINS_MAX,
  SHARE_MAX,
  SHARE_MIN,
  STATION_WEIGHT,
} from "../../data/rival";
import { stationCoversCity } from "../contracts/places";
import type { City } from "../economy/types";
import type { GameState } from "../state";
import type { Station } from "../stations/types";
import type { Railway } from "./types";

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
  const favour = (who: Railway): number => (rival?.first[city.id] === who ? FIRST_FAVOUR : 1);
  return {
    you: Math.min(SERVICE_TRAINS_MAX, calls) * weight * favour("you"),
    rival: Math.min(SERVICE_TRAINS_MAX, theirs) * favour("rival"),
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

/** Takes the rival's travellers and mail off the stations' freshly computed supply (`refreshStationEconomy`). A journey counts by the end where
 * the player's share is smaller. */
export function applyRivalShare(state: GameState): void {
  if (!activeRival(state)?.towns.some((t) => t.playerShare !== undefined)) return;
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
