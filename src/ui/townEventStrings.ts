/** What a town event reads like, in the news and on the Contracts panel (Phase 111). */
import { CARGO } from "../data/cargo";
import { TOWN_EVENTS } from "../data/townEvents";
import type { GameState } from "../sim/state";
import { calendarFromTicks, MONTH_NAMES } from "../sim/time";
import type { TownEvent } from "../sim/townEvents";
import { strings } from "./strings";

function monthYear(state: GameState, tick: number): string {
  const c = calendarFromTicks(state.startYear, tick);
  return `${(MONTH_NAMES[c.month - 1] ?? "").slice(0, 3)} ${c.year}`;
}

export function describeTownEvent(state: GameState, event: TownEvent, running: boolean): string {
  const s = strings.news.kinds.townEvent;
  const town = state.cities[event.cityId]?.name ?? strings.fallback.city;
  const pct = Math.round((TOWN_EVENTS[event.kind].mult - 1) * 100);
  const from = monthYear(state, event.startTick);
  const until = monthYear(state, event.endTick);
  const cargo = event.cargo ? CARGO[event.cargo].name.toLowerCase() : "";
  switch (event.kind) {
    case "fair":
      return running ? s.fairStart(town, pct, until) : s.fair(town, pct, from);
    case "boom":
      return running ? s.boomStart(town, cargo, pct, until) : s.boom(town, cargo, pct, from);
    case "harvest":
      return running ? s.harvestStart(town, pct, until) : s.harvest(town, from);
  }
}

export function townEventFocus(
  state: GameState,
  event: TownEvent,
): { x: number; y: number } | null {
  const farm = state.industries[event.industryIds?.[0] ?? -1];
  if (farm) return { x: farm.x, y: farm.y };
  const city = state.cities[event.cityId];
  return city ? { x: city.anchorX, y: city.anchorY } : null;
}

/** Where the pennant goes while an event is announced or going on: the same one that marks a scenario's towns. */
export function eventTargets(state: GameState): Array<{ x: number; y: number }> {
  const event = state.townEvents?.current;
  const at = event ? townEventFocus(state, event) : null;
  return at ? [at] : [];
}
