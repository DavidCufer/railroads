/**
 * A headline about the rival (Phase 113): a small slip of newspaper over the map with the news and its president's telegram. It never stops the game
 * or takes a tap meant for the map; it goes by itself after some seconds, a tap shows the place. Several wait their turn, and none lies over an open
 * panel: it waits until the panel is shut.
 */
import type { GameState } from "../sim/state";
import { DAYS_PER_YEAR, HOURS_PER_DAY } from "../sim/time";
import { h } from "./h";
import { icon } from "./icons";
import { isPanelOpen } from "./panel";
import { rivalHeadline, rivalSub, rivalTelegram, rivalWho, type RivalNews } from "./rivalStrings";
import { isSheetOpen } from "./sheet";
import { strings } from "./strings";

const SHOW_MS = 7_000;
/** How often it looks whether a panel was opened over it, or shut. */
const LOOK_MS = 300;
/** A queue longer than this drops its oldest: old news. */
const QUEUE_MAX = 3;

let queue: Array<() => HTMLElement> = [];
let shown: { el: HTMLElement; make: () => HTMLElement } | null = null;
let timer = 0;

export function dismissHeadlines(): void {
  queue = [];
  window.clearTimeout(timer);
  shown?.el.remove();
  shown = null;
}

/** A panel, a sheet or a card has the screen. */
const busy = (container: HTMLElement): boolean =>
  isPanelOpen() || isSheetOpen() || container.querySelector(".new-engine-scrim") !== null;

function next(container: HTMLElement): void {
  window.clearTimeout(timer);
  shown?.el.remove();
  shown = null;
  if (queue.length > 0 && busy(container)) {
    timer = window.setTimeout(() => next(container), LOOK_MS);
    return;
  }
  const make = queue.shift();
  if (!make) return;
  shown = { el: make(), make };
  container.appendChild(shown.el);
  watch(container, SHOW_MS);
}

function watch(container: HTMLElement, left: number): void {
  timer = window.setTimeout(() => {
    // something opened over it: it steps back and comes again afterwards
    if (shown && busy(container)) queue.unshift(shown.make);
    else if (left > LOOK_MS) return watch(container, left - LOOK_MS);
    next(container);
  }, LOOK_MS);
}

/** Its first two years every step is a headline. After that only what the player can answer or has long worked for is; the
 * rest comes as plain news, or at 8x there would always be a slip on the map. */
export function isHeadline(state: GameState, item: RivalNews): boolean {
  if (!["youFirst", "arrived", "peace", "retreat"].includes(item.event)) return true;
  const since = state.ticks - (state.rival?.foundedTick ?? state.ticks);
  return since < 2 * HOURS_PER_DAY * DAYS_PER_YEAR;
}

export function showRivalHeadline(
  container: HTMLElement,
  state: GameState,
  item: RivalNews,
  onTap: () => void,
): void {
  // the words are of this moment, even if the slip waits
  const [title, sub, telegram] = [
    rivalHeadline(state, item),
    rivalSub(state, item),
    rivalTelegram(state, item),
  ];
  const president = rivalWho(state).president;
  const good = ["peace", "retreat", "youFirst", "bidOff", "quarter", "bought"].includes(item.event);
  queue.push(() =>
    h(
      "div",
      {
        className: `headline${good ? " headline-good" : ""}`,
        role: "status",
        "data-event": item.event,
      },
      h(
        "button",
        {
          className: "headline-main",
          onClick: () => {
            next(container);
            onTap();
          },
        },
        h("span", { className: "headline-kicker" }, strings.rival.kicker),
        h("span", { className: "headline-title" }, title),
        h("span", { className: "headline-sub" }, sub),
        h("span", { className: "headline-telegram" }, `“${telegram}” `, h("i", null, president)),
      ),
      h(
        "button",
        {
          className: "headline-close",
          "aria-label": strings.ui.close,
          onClick: () => next(container),
        },
        icon("close", "icon-sm"),
      ),
    ),
  );
  // the big ones do not wait for the small ones
  const big = item.event === "bid" || item.event === "bought";
  if (big) queue = queue.slice(-1);
  if (queue.length > QUEUE_MAX) queue.shift();
  if (big || !shown) next(container);
}
