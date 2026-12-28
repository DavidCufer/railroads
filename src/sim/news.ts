/**
 * News system (SPEC §10.1: "News button with unread badge"; messages listed across §5.3, §7.3,
 * §7.5, §7.6, §7.7 — washouts, no-route, traffic jams, breakdowns, new technology). Sim only stores
 * structured items (kind + ids); src/ui/newsPanel.ts resolves current names from `GameState` and
 * formats the text (CLAUDE.md: user-facing strings live in ui/strings.ts, not here).
 */
import { NEWS_COLLAPSE_DAYS, NEWS_HISTORY_MAX, NEWS_JAM_MIN_DAYS } from "../data/news";
import type { CargoType } from "../data/cargo";
import type { CityTier } from "../data/cities";
import type { GoalTier } from "../data/goals";
import type { Contract } from "./contracts/types";
import type { GameState } from "./state";
import type { RivalEvent } from "./rival/types";
import type { TownEvent } from "./townEvents";
import type { RecordKind } from "./records";
import { HOURS_PER_DAY } from "./time";

/** A news item's kind-specific data — `keyof` over a union only yields the *common* keys, so this
 * (not `Omit<NewsItem, "id"|"tick">`) is what `NewsItem` is built from, to keep each kind's own
 * fields (e.g. `trainId` only on the ones about a specific train) type-safe per variant. */
export type NewsPayload =
  | { kind: "newLocomotive"; locoId: string }
  | { kind: "breakdown"; trainId: number }
  | { kind: "washout"; tile: number }
  | { kind: "slowOrders"; tile: number; edges: number }
  | { kind: "locoWornOut"; trainId: number }
  | { kind: "trafficJam"; tile: number; toStationId?: number | undefined }
  | { kind: "works"; what: "loop" | "box" | "flyover"; tile: number; cost: number }
  | { kind: "worksNeed"; need: "double" | "spot" | "cash" | "budget"; tile: number }
  | { kind: "noRoute"; trainId: number; stationId: number }
  | { kind: "undeliverable"; trainId: number; cargo: CargoType; cars: number }
  | { kind: "stationDemolished"; name: string; trains: number }
  | { kind: "fewStops"; trainId: number }
  /** Phase 47: the first line whose full trains leave `waiting` behind (a hint card). */
  | { kind: "addTrain"; trainId: number; waiting: number }
  | { kind: "forcedLoan"; amount: number }
  | { kind: "insolvent"; monthsLeft: number }
  | { kind: "loansCalled"; amount: number }
  | { kind: "startupCreditEnding"; months: number; limit: number }
  | { kind: "overLimit"; debt: number; limit: number }
  | { kind: "panic"; name: string; months: number; fuelRise?: number }
  /** Phase 66: once per panic, "lay up trains on losing lines" (`fall` is the demand fall in percent). */
  | { kind: "layUpHint"; fall: number }
  | { kind: "cityGrowth"; cityId: number; tier: CityTier }
  | { kind: "civicInvestment"; cityId: number }
  | { kind: "cityFounded"; cityId: number }
  | { kind: "discovery"; industryId: number }
  | { kind: "goalCompleted"; goalId: string; tier: GoalTier; grant?: number }
  | { kind: "competition"; mode: "road" | "truck" | "air" }
  /** Phase 111: the board has three courses on the table. */
  | { kind: "board" }
  /** Phase 114: a record of the company's book was broken. */
  | {
      kind: "record";
      record: RecordKind;
      trainId: number;
      trainName: string;
      value: number;
      place?: string;
    }
  /** Phase 111: a town event announced (`ahead`) or begun; `event` is a snapshot. */
  | { kind: "townEvent"; phase: "ahead" | "start"; event: TownEvent }
  /** Phase 113: the rival railway; `cityId` is the town it is about, `amount` what was paid. */
  | {
      kind: "rival";
      event: RivalEvent;
      cityId?: number;
      otherCityId?: number;
      amount?: number;
    }
  /** Phase 45: `contract` is a snapshot at the time; `money` is the reward offered/paid, or the penalty. */
  | {
      kind: "contract";
      event: "offered" | "completed" | "failed";
      contract: Contract;
      money: number;
    };

/** `count` is the number of occurrences folded into this item (absent = 1); `tick` is the latest one. */
export type NewsItem = NewsPayload & { id: number; tick: number; count?: number };

/** Nearest station id to `tile`, or -1 — the "place" of tile-anchored news (jams, washouts). */
function nearestStationId(state: GameState, tile: number): number {
  const width = state.map.width;
  const tx = tile % width;
  const ty = Math.floor(tile / width);
  let best = -1;
  let bestD = Infinity;
  for (const s of state.stations) {
    const d = Math.hypot((s.tile % width) - tx, Math.floor(s.tile / width) - ty);
    if (d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}

/** Identity of "the same news about the same place"; null = never collapsed. */
function newsKey(state: GameState, p: NewsPayload): string | null {
  switch (p.kind) {
    case "trafficJam":
      // One item per place (Phase 41): two trains jammed toward different stops near the same station read the same.
      return `trafficJam:${nearestStationId(state, p.tile)}`;
    case "washout":
      return `${p.kind}:${nearestStationId(state, p.tile)}`;
    case "slowOrders":
      return "slowOrders";
    case "breakdown":
      return `breakdown:${p.trainId}`;
    case "locoWornOut":
      return `locoWornOut:${p.trainId}`;
    case "noRoute":
      return `noRoute:${p.trainId}:${p.stationId}`;
    case "undeliverable":
      return `undeliverable:${p.trainId}:${p.cargo}`;
    default:
      return null;
  }
}

/** Appends a news item (capped at `NEWS_HISTORY_MAX`, oldest dropped first) and queues it for the
 * UI to show as a toast — same drain-once pattern as `GameState.pendingDeliveries`. Repeats of the
 * same kind and place within `NEWS_COLLAPSE_DAYS` fold into the earlier item (count + latest tick)
 * without a new toast; a traffic jam repeating within `NEWS_JAM_MIN_DAYS` is dropped outright. */
export function pushNews(state: GameState, payload: NewsPayload): NewsItem {
  // Phase 114: with the works department on, jams are its business; it says itself what it cannot fix.
  if (payload.kind === "trafficJam" && state.works?.auto)
    return { ...payload, id: -1, tick: state.ticks };
  const key = newsKey(state, payload);
  if (key !== null) {
    for (let i = state.news.length - 1; i >= 0; i--) {
      const prev = state.news[i] as NewsItem;
      const ageDays = (state.ticks - prev.tick) / HOURS_PER_DAY;
      if (ageDays > NEWS_COLLAPSE_DAYS) break;
      if (newsKey(state, prev) !== key) continue;
      if (payload.kind !== "trafficJam" || ageDays >= NEWS_JAM_MIN_DAYS) {
        prev.count = (prev.count ?? 1) + 1;
        prev.tick = state.ticks;
      }
      return prev;
    }
  }
  const item: NewsItem = { ...payload, id: state.nextNewsId++, tick: state.ticks };
  state.news.push(item);
  if (state.news.length > NEWS_HISTORY_MAX) state.news.shift();
  state.pendingNews.push(item);
  return item;
}

/** Empties the news history (the "Clear all" button). Ids keep counting up. */
export function clearNews(state: GameState): void {
  const last = state.news[state.news.length - 1];
  if (last) state.newsReadUpTo = last.id;
  state.news.length = 0;
}

/** Number of news items not yet seen in the News panel (SPEC §10.1's unread badge). */
export function unreadNewsCount(state: GameState): number {
  let count = 0;
  for (let i = state.news.length - 1; i >= 0; i--) {
    if ((state.news[i] as NewsItem).id <= state.newsReadUpTo) break;
    count++;
  }
  return count;
}

/** Marks every current news item as read (called when the News panel opens). */
export function markAllNewsRead(state: GameState): void {
  const last = state.news[state.news.length - 1];
  if (last) state.newsReadUpTo = last.id;
}
