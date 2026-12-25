/** Town events (Phase 111): one at a time, announced ahead, near the player's network. Numbers: src/data/townEvents.ts. */
import { CARGO, type CargoType } from "../data/cargo";
import {
  EVENT_GAP_MONTHS,
  EVENT_MIN_STATIONS,
  FAIR_TIERS,
  FIRST_EVENT_MONTHS,
  HARVEST_MONTH,
  HARVEST_RADIUS_TILES,
  TOWN_EVENTS,
  type TownEventKind,
} from "../data/townEvents";
import {
  cityTile,
  industryTile,
  nearestStation,
  networkStations,
  reachTiles,
  stationCoversCity,
  stationCoversIndustry,
  tileDistance,
} from "./contracts/places";
import { cityAcceptance } from "./economy/cityStats";
import type { Industry } from "./economy/types";
import { pushNews } from "./news";
import { createRng, nextFloat, nextInt, pick, type RngState } from "./rng";
import type { GameState } from "./state";
import type { Station } from "./stations/types";
import { calendarFromTicks, DAYS_PER_MONTH, HOURS_PER_DAY, MONTHS_PER_YEAR } from "./time";

const MONTH_TICKS = DAYS_PER_MONTH * HOURS_PER_DAY;

export interface TownEvent {
  kind: TownEventKind;
  /** The town of a fair or a boom; the town nearest to a harvest. */
  cityId: number;
  /** What a boom pays more for. */
  cargo?: CargoType;
  /** A harvest's farms. */
  industryIds?: number[];
  startTick: number;
  endTick: number;
}

export interface TownEventsState {
  /** Own seeded stream: events never draw from the main one. */
  rng: RngState;
  /** Month (since the start of the game) the next one may be announced in. */
  nextMonth: number;
  current?: TownEvent;
}

export function createTownEvents(seed: number): TownEventsState {
  return { rng: createRng((seed ^ 0x45564e54) >>> 0), nextMonth: FIRST_EVENT_MONTHS };
}

/** The event going on now (announced ones do not count yet). */
export function runningEvent(state: GameState): TownEvent | undefined {
  const e = state.townEvents?.current;
  return e && state.ticks >= e.startTick && state.ticks < e.endTick ? e : undefined;
}

function candidates(state: GameState, rng: RngState): Partial<Record<TownEventKind, TownEvent>> {
  const reach = reachTiles(state);
  const near = (tile: number): boolean =>
    (nearestStation(state, tile)?.distance ?? Infinity) <= reach;
  const span = (kind: TownEventKind, notice = TOWN_EVENTS[kind].notice) => ({
    startTick: state.ticks + notice * MONTH_TICKS,
    endTick: state.ticks + (notice + TOWN_EVENTS[kind].months) * MONTH_TICKS,
  });
  const out: Partial<Record<TownEventKind, TownEvent>> = {};
  const towns = state.cities.filter((c) => c.tiles.length > 0 && near(cityTile(state, c)));

  const hosts = towns.filter((c) => FAIR_TIERS.includes(c.tier));
  if (hosts.length > 0) out.fair = { kind: "fair", cityId: pick(rng, hosts).id, ...span("fair") };

  // A town asks only for what the player's stations can send, so the offer can always be taken up.
  const { year, month } = calendarFromTicks(state.startYear, state.ticks);
  const made = new Set<CargoType>();
  for (const eco of state.stationEconomy.values())
    for (const [cargo, v] of Object.entries(eco.supply) as Array<[CargoType, number]>)
      if (v > 0) made.add(cargo);
  const booms: Array<{ cityId: number; cargo: CargoType }> = [];
  for (const c of towns)
    for (const cargo of Object.keys(cityAcceptance(c, year)) as CargoType[])
      if (cargo !== "passengers" && cargo !== "mail" && CARGO[cargo].era <= year && made.has(cargo))
        booms.push({ cityId: c.id, cargo });
  if (booms.length > 0) out.boom = { kind: "boom", ...pick(rng, booms), ...span("boom") };

  // The harvest is always in late summer, so its notice is whatever is left until then (but never too short).
  const toHarvest = (HARVEST_MONTH - month + MONTHS_PER_YEAR) % MONTHS_PER_YEAR;
  const farms = state.industries.filter((i) => i.type === "farm" && near(industryTile(state, i)));
  if (farms.length > 0 && toHarvest >= TOWN_EVENTS.harvest.notice && toHarvest <= 6) {
    const middle = industryTile(state, pick(rng, farms));
    const far = (tile: number): number => tileDistance(state.map.width, middle, tile);
    const town = [...state.cities]
      .filter((c) => c.tiles.length > 0)
      .sort((a, b) => far(cityTile(state, a)) - far(cityTile(state, b)) || a.id - b.id)[0];
    if (town)
      out.harvest = {
        kind: "harvest",
        cityId: town.id,
        industryIds: state.industries
          .filter((i) => i.type === "farm" && far(industryTile(state, i)) <= HARVEST_RADIUS_TILES)
          .map((i) => i.id),
        ...span("harvest", toHarvest),
      };
  }
  return out;
}

/** Month boundary: ends, starts and announces. Runs before the stations' supply is worked out for the month. */
export function monthlyTownEventStep(state: GameState): void {
  const events = (state.townEvents ??= createTownEvents(state.seed));
  const month = Math.round(state.ticks / MONTH_TICKS);
  const now = events.current;
  if (now) {
    if (state.ticks >= now.endTick) {
      delete events.current;
      events.nextMonth = month + nextInt(events.rng, ...EVENT_GAP_MONTHS);
    } else if (state.ticks === now.startTick) {
      pushNews(state, { kind: "townEvent", phase: "start", event: { ...now } });
    }
    return;
  }
  if (state.scenario?.status === "active") return; // a scenario is a set task: nothing comes in from outside
  if (month < events.nextMonth || networkStations(state).length < EVENT_MIN_STATIONS) return;
  const found = Object.values(candidates(state, events.rng));
  const total = found.reduce((n, e) => n + TOWN_EVENTS[e.kind].weight, 0);
  if (total === 0) return; // nothing suitable near: try again next month
  let at = nextFloat(events.rng) * total;
  const chosen = found.find((e) => (at -= TOWN_EVENTS[e.kind].weight) < 0) ?? found[0]!;
  events.current = chosen;
  pushNews(state, { kind: "townEvent", phase: "ahead", event: { ...chosen } });
}

/** Lays the running event over the stations' freshly computed supply (`refreshStationEconomy`). */
export function applyTownEvent(state: GameState): void {
  const event = runningEvent(state);
  if (!event) return;
  const mult = TOWN_EVENTS[event.kind].mult;
  if (event.kind === "fair") {
    const city = state.cities[event.cityId];
    if (!city) return;
    const at = new Set(
      networkStations(state)
        .filter((s) => stationCoversCity(state, s, city))
        .map((s) => s.id),
    );
    for (const [id, eco] of state.stationEconomy) {
      if (!eco.passengerRoutes) continue;
      let more = 0;
      eco.passengerRoutes = eco.passengerRoutes.map((r) => {
        if (!at.has(id) && !at.has(r.destination)) return r;
        more += r.perMonth * (mult - 1);
        return { ...r, perMonth: r.perMonth * mult };
      });
      if (more > 0) eco.supply.passengers = (eco.supply.passengers ?? 0) + more;
    }
  } else if (event.kind === "harvest") {
    for (const id of event.industryIds ?? []) harvest(state, state.industries[id], mult);
  }
}

function harvest(state: GameState, farm: Industry | undefined, mult: number): void {
  if (!farm) return;
  const cargos = Object.keys(state.industryEconomy.get(farm.id)?.monthlyOutput ?? {});
  const covering = networkStations(state).filter((s) => stationCoversIndustry(state, s, farm));
  for (const s of covering) {
    const supply = state.stationEconomy.get(s.id)?.supply;
    for (const cargo of cargos as CargoType[]) {
      const out = state.industryEconomy.get(farm.id)?.monthlyOutput[cargo] ?? 0;
      if (supply && out > 0)
        supply[cargo] = (supply[cargo] ?? 0) + (out * (mult - 1)) / covering.length;
    }
  }
}

/** What a delivery of `cargo` at `station` earns more (a boom town's price). */
export function boomMult(state: GameState, station: Station, cargo: CargoType): number {
  const event = runningEvent(state);
  if (event?.kind !== "boom" || event.cargo !== cargo) return 1;
  const city = state.cities[event.cityId];
  return city && stationCoversCity(state, station, city) ? TOWN_EVENTS.boom.mult : 1;
}
