/**
 * Phase 114: the front page. A big moment stops the clock and a newspaper slides over the map, with one button. It waits while
 * the player is busy (a drag, a panel, a card), and a tap outside the sheet closes it too.
 */
import type { CargoType } from "../data/cargo";
import { stationCoversCity } from "../sim/contracts/places";
import { locomotiveById } from "../data/trains";
import type { Moment } from "../sim/moments";
import type { Goal } from "../sim/goals/types";
import type { GameState } from "../sim/state";
import { goalLandGrant } from "../data/economy";
import { calendarFromTicks } from "../sim/time";
import { play } from "../audio/engine";
import { pushBackHandler } from "./backButton";
import { drawEngraving } from "./engraving";
import { formatDate, formatMoney } from "./format";
import { describeGoal } from "./goalStrings";
import { h } from "./h";
import { story } from "./storyStrings";
import { rivalName } from "./rivalStrings";
import { strings } from "./strings";

/** A tap in the first moments is a tap that was meant for the map. */
const ARM_MS = 450;

export interface Page {
  headline: string;
  line: string;
  cityId?: number;
  trainId?: number;
}

export interface FrontPageHooks {
  state: () => GameState;
  /** True while something else has the screen or the finger. */
  busy: () => boolean;
  enabled: () => boolean;
  getSpeed: () => number;
  setSpeed: (speed: number) => void;
}

function cityName(state: GameState, id: number | undefined): string | undefined {
  return id === undefined ? undefined : state.cities[id]?.name;
}

function momentPage(state: GameState, moment: Moment): Page {
  const t = story.front;
  const town = cityName(state, moment.cityId);
  const train = state.trains.find((x) => x.id === moment.trainId);
  const engine = train ? locomotiveById(train.locoModelId)?.name : undefined;
  const where = {
    ...(moment.cityId !== undefined ? { cityId: moment.cityId } : {}),
    ...(moment.trainId !== undefined ? { trainId: moment.trainId } : {}),
  };
  switch (moment.kind) {
    case "firstArrival":
      return {
        headline: t.firstArrival(town),
        line: train && engine ? t.firstLine(train.name, engine) : "",
        ...where,
      };
    case "city": {
      const people = state.cities[moment.cityId!]?.population ?? 0;
      return {
        headline: t.city(town ?? ""),
        line: t.cityLine(town ?? "", Math.round(people).toLocaleString("en-US")),
        ...where,
      };
    }
    case "million":
      return { headline: t.million, line: t.millionLine(formatMoney(moment.amount ?? 0)) };
    case "rivalBought":
      return { headline: t.rival(rivalName(state)), line: t.rivalLine };
    case "anniversary":
      return {
        headline: t.anniversary(moment.amount ?? 25),
        line: t.anniversaryLine(
          state.trains.length,
          state.stations.filter((s) => !s.passingLoop).length,
        ),
      };
  }
}

function goalPage(state: GameState, goal: Goal): Page {
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  return {
    headline: story.front.goal(strings.goals.tierNames[goal.tier]),
    line: `${describeGoal(state, goal)} · +${formatMoney(goalLandGrant(goal.tier, year))} land`,
  };
}

/** The picture: the train of the moment (else the best one), before the town of the moment (else the biggest served). */
export function picture(
  state: GameState,
  page: Page,
  width: number,
  height: number,
): HTMLCanvasElement {
  const train =
    state.trains.find((t) => t.id === page.trainId) ??
    [...state.trains].sort((a, b) => b.lifetimeRevenue - a.lifetimeRevenue)[0];
  const stops = new Set(train?.orders.map((o) => o.stationId) ?? []);
  const served = state.cities
    .filter((c) =>
      state.stations.some(
        (st) => stops.has(st.id) && c.tiles.length > 0 && stationCoversCity(state, st, c),
      ),
    )
    .sort((x, y) => y.population - x.population)[0];
  const city = page.cityId !== undefined ? state.cities[page.cityId] : served;
  const size = { village: 1, town: 2, city: 3, metropolis: 3 } as const;
  const cars: CargoType[] = train ? train.cars.map((c) => c.cargoType) : [];
  return drawEngraving({
    width,
    height,
    year: calendarFromTicks(state.startYear, state.ticks).year,
    seed: (city?.id ?? page.trainId ?? 7) + 1,
    ...(train ? { locoId: train.locoModelId, cars } : {}),
    town: city ? size[city.tier] : 0,
    ...(city ? { townName: city.name } : {}),
  });
}

export function createFrontPages(container: HTMLElement, hooks: FrontPageHooks) {
  let shown: HTMLElement | null = null;
  let resumeSpeed = 0;
  let popBack = (): void => {};

  function close(resume = true): void {
    if (!shown) return;
    shown.remove();
    shown = null;
    popBack();
    // the speed it had, unless the player has set one since
    if (resume && hooks.getSpeed() === 0) hooks.setSpeed(resumeSpeed);
  }

  function show(state: GameState, page: Page): void {
    resumeSpeed = hooks.getSpeed();
    hooks.setSpeed(0);
    const opened = performance.now();
    const calendar = calendarFromTicks(state.startYear, state.ticks);
    const width = Math.min(528, window.innerWidth - 56);
    const height = Math.max(100, Math.min(176, window.innerHeight - 184));
    const button = h(
      "button",
      { className: "front-close", "data-testid": "front-close", onClick: () => close() },
      story.front.close,
    );
    const art = picture(state, page, width, height);
    art.className = "front-art";
    const scrim = h(
      "div",
      {
        className: "front-scrim",
        "data-testid": "front-page",
        onClick: (e: Event) => {
          if (e.target === scrim && performance.now() - opened > ARM_MS) close();
        },
      },
      h(
        "div",
        { className: "front-sheet", role: "dialog", "aria-label": page.headline },
        h(
          "div",
          { className: "front-mast" },
          h("span", { className: "front-date" }, formatDate(calendar)),
          h("span", { className: "front-paper" }, story.front.paper),
          h("span", { className: "front-extra" }, story.front.extra),
        ),
        h("h2", { className: "front-head" }, page.headline),
        art,
        h(
          "div",
          { className: "front-foot" },
          h("p", { className: "front-line" }, page.line),
          button,
        ),
      ),
    );
    shown = scrim;
    container.appendChild(scrim);
    // Android's back button closes it, as a tap outside does
    popBack = pushBackHandler(() => close());
    play("fanfare");
  }

  return {
    isOpen: (): boolean => shown !== null,
    /** A new game or a loaded save. */
    reset: (): void => close(false),
    /** Once a frame: shows the next page when the screen is free. Goals come first. */
    frame: (): void => {
      if (shown) return;
      const state = hooks.state();
      if (state.pendingGoalCelebrations.length === 0 && !state.pendingMoments?.length) return;
      if (!hooks.enabled()) {
        if (state.pendingMoments) state.pendingMoments.length = 0;
        return;
      }
      if (hooks.busy()) return;
      const goal = state.pendingGoalCelebrations.shift();
      const moment = goal ? undefined : state.pendingMoments?.shift();
      if (goal) show(state, goalPage(state, goal));
      else if (moment) show(state, momentPage(state, moment));
    },
  };
}
