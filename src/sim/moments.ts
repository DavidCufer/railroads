/**
 * Phase 114: the big moments that may make a front page. Detected from facts, shown by the UI (src/ui/frontPage.ts).
 * `state.moments` holds the keys already had; nothing in the economy reads any of it.
 */
import { ledgerOperatingProfit } from "../data/finance";
import { stationCoversCity } from "./contracts/places";
import type { City } from "./economy/types";
import type { GameState } from "./state";
import type { Station } from "./stations/types";
import type { Train } from "./trains/types";
import { calendarFromTicks } from "./time";

export const MILLION_PROFIT = 1_000_000;
export const ANNIVERSARIES = [25, 50] as const;
/** On a map with no city, this many new towns get a page instead. */
const TOWN_PAGES = 3;

export type MomentKind = "firstArrival" | "city" | "million" | "rivalBought" | "anniversary";

export interface Moment {
  kind: MomentKind;
  year: number;
  trainId?: number;
  cityId?: number;
  /** Profit of the year, or the years of the anniversary. */
  amount?: number;
}

const cityKey = (c: City): string => `city:${c.id}`;
const isBig = (c: City): boolean => c.tier === "city" || c.tier === "metropolis";
const townsAt = (state: GameState, station: Station): City[] =>
  state.cities
    .filter((c) => c.tiles.length > 0 && stationCoversCity(state, station, c))
    .sort((a, b) => b.population - a.population);

/** The keys already had. A save from before front pages starts with all that is true, so nothing old is announced. */
function had(state: GameState): string[] {
  if (state.moments) return state.moments;
  const keys: string[] = [];
  if (state.trains.some((t) => t.lifetimeRevenue > 0)) keys.push("first-arrival");
  const stops = new Set(state.trains.flatMap((t) => t.orders.map((o) => o.stationId)));
  for (const s of state.stations)
    if (stops.has(s.id)) for (const c of townsAt(state, s)) keys.push(cityKey(c));
  if (
    ledgerOperatingProfit(state.finance.lastYear) >= MILLION_PROFIT ||
    state.history.achievements.profit1m !== undefined
  )
    keys.push("million");
  if (state.rival?.status === "bought") keys.push("rival-bought");
  const years = calendarFromTicks(state.startYear, state.ticks).year - state.startYear;
  for (const n of ANNIVERSARIES) if (years >= n) keys.push(`year:${n}`);
  return (state.moments = [...new Set(keys)]);
}

/** Queues a page. Apart from the rival's end, one a game year: `false` when this year has had its page. */
function push(state: GameState, moment: Omit<Moment, "year">): boolean {
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (moment.kind !== "rivalBought") {
    if (state.frontPageYear === year) return false;
    state.frontPageYear = year;
  }
  (state.pendingMoments ??= []).push({ ...moment, year });
  return true;
}

/** A first town left from is not "reached" when the train comes back to it. */
export function noteDeparture(state: GameState, station: Station): void {
  const keys = had(state);
  if (keys.includes("first-arrival")) return;
  for (const c of townsAt(state, station)) if (!keys.includes(cityKey(c))) keys.push(cityKey(c));
}

export function noteArrival(state: GameState, train: Train, station: Station): void {
  const keys = had(state);
  const towns = townsAt(state, station);
  const fresh = towns.filter((c) => !keys.includes(cityKey(c)));
  for (const c of fresh) keys.push(cityKey(c));
  if (!keys.includes("first-arrival")) {
    keys.push("first-arrival");
    const town = towns[0];
    push(state, {
      kind: "firstArrival",
      trainId: train.id,
      ...(town ? { cityId: town.id } : {}),
    });
    return;
  }
  const first = fresh[0];
  if (!first) return;
  const big = fresh.find(isBig);
  if (big) {
    push(state, { kind: "city", trainId: train.id, cityId: big.id });
    return;
  }
  const anyCity = state.cities.some((c) => c.tiles.length > 0 && isBig(c));
  const pages = keys.filter((k) => k.startsWith("town-page:")).length;
  if (anyCity || pages >= TOWN_PAGES) return;
  if (push(state, { kind: "city", trainId: train.id, cityId: first.id }))
    keys.push(`town-page:${first.id}`);
}

/** Once a day: the moments that are not tied to an arrival. A year's page already taken leaves them for a later day. */
export function dailyMomentsStep(state: GameState): void {
  const keys = had(state);
  if (state.rival?.status === "bought" && !keys.includes("rival-bought")) {
    keys.push("rival-bought");
    push(state, { kind: "rivalBought" });
  }
  const years = calendarFromTicks(state.startYear, state.ticks).year - state.startYear;
  for (const n of ANNIVERSARIES)
    if (
      years === n &&
      !keys.includes(`year:${n}`) &&
      push(state, { kind: "anniversary", amount: n })
    )
      keys.push(`year:${n}`);
  if (!keys.includes("million")) {
    const profit = ledgerOperatingProfit(state.finance.lastYear);
    if (profit >= MILLION_PROFIT && push(state, { kind: "million", amount: profit }))
      keys.push("million");
  }
}
