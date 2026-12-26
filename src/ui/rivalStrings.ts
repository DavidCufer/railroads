/** The words for the rival railway's news (Phase 113); the texts are in strings.ts. */
import type { NewsItem } from "../sim/news";
import type { GameState } from "../sim/state";
import { calendarFromTicks } from "../sim/time";
import { formatMoney } from "./format";
import { strings } from "./strings";

export type RivalNews = Extract<NewsItem, { kind: "rival" }>;

const town = (state: GameState, id: number | undefined): string =>
  (id === undefined ? undefined : state.cities[id]?.name) ?? strings.fallback.place;

export function rivalHeadline(state: GameState, item: RivalNews): string {
  const t = strings.rival.headlines;
  const at = town(state, item.cityId);
  switch (item.event) {
    case "founded":
      return t.founded(strings.rival.name, at);
    case "quarter":
      return t.quarter(state.rival?.quarters ?? 1);
    case "bid":
    case "bidOff":
    case "bought":
    case "tookOver":
      return t[item.event];
    default:
      return t[item.event](at);
  }
}

export function rivalSub(state: GameState, item: RivalNews): string {
  const t = strings.rival.subs;
  switch (item.event) {
    case "founded":
      return t.founded(town(state, item.otherCityId));
    case "youFirst":
      return t.youFirst(formatMoney(item.amount ?? 0));
    case "bid":
      return t.bid(
        calendarFromTicks(state.startYear, state.rival?.bid?.dueTick ?? state.ticks).year,
      );
    default:
      return t[item.event];
  }
}

/** The president's comment: always the same one for the same news item. */
export function rivalTelegram(item: RivalNews): string {
  const lines = strings.rival.telegrams[item.event];
  return lines[item.id % lines.length]!;
}
