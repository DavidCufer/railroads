/** The words for the rival railway as this game has them (Phase 113/114): who it is, its news and what it is after. */
import { CARGO } from "../data/cargo";
import type { NewsItem } from "../sim/news";
import type { GameState } from "../sim/state";
import { calendarFromTicks } from "../sim/time";
import { formatDate, formatMoney } from "./format";
import { RIVAL_TELEGRAMS, RIVAL_WHO, type RivalWho } from "./rivalText";
import { strings } from "./strings";

export type RivalNews = Extract<NewsItem, { kind: "rival" }>;

export const rivalWho = (state: GameState): RivalWho => RIVAL_WHO[state.rival?.who ?? "crane"];
export const rivalName = (state: GameState): string =>
  rivalWho(state)[state.regionId === "us-west" ? "west" : "company"];

const town = (state: GameState, id: number | undefined): string =>
  (id === undefined ? undefined : state.cities[id]?.name) ?? strings.fallback.place;

export function rivalHeadline(state: GameState, item: RivalNews): string {
  const t = strings.rival.headlines;
  const at = town(state, item.cityId);
  switch (item.event) {
    case "founded":
      return t.founded(rivalName(state), at);
    case "quarter":
      return t.quarter(state.rival?.quarters ?? 1);
    case "bid":
    case "bidOff":
    case "bought":
    case "tookOver":
      return t[item.event];
    case "retreat":
      return item.cityId === undefined ? t.retreatLine : t.retreat(at);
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
export function rivalTelegram(state: GameState, item: RivalNews): string {
  const lines = RIVAL_TELEGRAMS[state.rival?.who ?? "crane"][item.event]!;
  return lines[item.id % lines.length]!;
}

export interface RivalIntentText {
  title: string;
  /** What the player can do about it. */
  counter: string;
  cityId?: number;
}

/** How long a defence or a modernisation stays the news of what it does, in ticks (half a year). */
const PLAN_SHOWN_TICKS = 6 * 720;

/** What it is after just now, in a few words. */
export function rivalIntent(state: GameState): RivalIntentText {
  const s = strings.rival;
  const rival = state.rival!;
  const war = rival.war;
  if (war) {
    const until = calendarFromTicks(state.startYear, war.untilTick);
    return {
      title: s.plan.war(town(state, war.cityId), formatDate(until).replace(/ \d+,/, "")),
      counter: s.counter.war,
      cityId: war.cityId,
    };
  }
  const project = rival.lines.find((l) => l.openedTick === undefined);
  const plan = rival.plan;
  const at = (id: number | undefined) => (id === undefined ? {} : { cityId: id });
  if (project) {
    if (project.freight) {
      const cityId = plan?.kind === "freight" ? plan.cityId : undefined;
      return {
        title: s.plan.freight(CARGO[project.freight.cargo].name.toLowerCase(), town(state, cityId)),
        counter: s.counter.freight,
        ...at(cityId),
      };
    }
    const kind = plan?.kind === "race" || plan?.kind === "attack" ? plan.kind : "expand";
    const shared = rival.first[project.b] === "you";
    return {
      title: s.plan[kind](town(state, project.b)),
      counter: kind === "attack" ? s.counter.attack : shared ? s.counter.late : s.counter.race,
      cityId: project.b,
    };
  }
  if (plan && state.ticks - plan.since < PLAN_SHOWN_TICKS) {
    if (plan.kind === "defend")
      return {
        title: s.plan.defend(town(state, plan.cityId)),
        counter: s.counter.defend,
        ...at(plan.cityId),
      };
    if (plan.kind === "modernise")
      return { title: s.plan.modernise, counter: s.counter.modernise, ...at(plan.cityId) };
  }
  if (plan?.kind === "consolidate")
    return { title: s.plan.consolidate, counter: s.counter.consolidate };
  return { title: s.plan.looking, counter: "" };
}
