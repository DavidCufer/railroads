/**
 * A headline about the rival (Phase 113): a slip of newspaper over the map with the news and its president's telegram. It never stops the game or
 * takes a tap meant for the map; it goes by itself, a tap shows the place. Several wait their turn.
 */
import type { GameState } from "../sim/state";
import { h } from "./h";
import { icon } from "./icons";
import { rivalHeadline, rivalSub, rivalTelegram, type RivalNews } from "./rivalStrings";
import { strings } from "./strings";

const SHOW_MS = 9_000;
/** A queue longer than this drops its oldest: old news. */
const QUEUE_MAX = 3;

let queue: Array<() => HTMLElement> = [];
let shown: HTMLElement | null = null;
let timer = 0;

export function dismissHeadlines(): void {
  queue = [];
  window.clearTimeout(timer);
  shown?.remove();
  shown = null;
}

function next(container: HTMLElement): void {
  window.clearTimeout(timer);
  shown?.remove();
  shown = null;
  // a new engine's card has the same place on the screen
  if (queue.length > 0 && container.querySelector(".new-engine-scrim")) {
    timer = window.setTimeout(() => next(container), 500);
    return;
  }
  const make = queue.shift();
  if (!make) return;
  shown = make();
  container.appendChild(shown);
  timer = window.setTimeout(() => next(container), SHOW_MS);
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
    rivalTelegram(item),
  ];
  const good = ["youFirst", "bidOff", "quarter", "bought"].includes(item.event);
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
        h(
          "span",
          { className: "headline-telegram" },
          `“${telegram}” `,
          h("i", null, strings.rival.president),
        ),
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
