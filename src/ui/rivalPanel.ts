/** The rival railway (Phase 113): its floating button and its panel – both companies side by side, what it is doing, the towns both serve, and its shares. */
import { QUARTERS, BUYOUT_FROM_YEARS, BID_OFF_RATIO, SURVEY_MONTHS } from "../data/rival";
import { buyRivalQuarter } from "../sim/commands";
import {
  forSale,
  MONTH_TICKS,
  openLines,
  playerValue,
  playerYearProfit,
  projectOf,
  quarterPrice,
  rivalValue,
  yearProfit,
} from "../sim/rival/company";
import { deservedShare, playerTowns } from "../sim/rival/share";
import type { RivalState } from "../sim/rival/types";
import type { GameState } from "../sim/state";
import { calendarFromTicks, MONTHS_PER_YEAR } from "../sim/time";
import { cardList, cardRow } from "./components/cardRow";
import { emptyState } from "./components/emptyState";
import { footerButton } from "./components/footer";
import { meter, pips } from "./components/meter";
import { section } from "./components/section";
import { formatMoney } from "./format";
import { h } from "./h";
import { icon } from "./icons";
import { closePanel, openPanel } from "./panel";
import { strings } from "./strings";
import { showToast } from "./toast";

type Focus = (at: { x: number; y: number }) => void;

export interface RivalButton {
  root: HTMLElement;
  refresh(state: GameState): void;
}
export function createRivalButton(container: HTMLElement, onClick: () => void): RivalButton {
  const badge = h("span", { className: "contracts-badge" }, "!");
  const root = h(
    "button",
    { className: "rival-button", "aria-label": strings.rival.title, onClick },
    icon("trains"),
    h("span", null, strings.rival.button),
    badge,
  );
  container.appendChild(root);
  return {
    root,
    refresh: (state) => {
      root.classList.toggle("floating-hidden", state.rival?.status !== "running");
      badge.classList.toggle("visible", state.rival?.bid !== undefined);
    },
  };
}

function compare(label: string, you: number, them: number, text: (n: number) => string): Node {
  const max = Math.max(you, them, 1);
  const bar = (n: number, who: string): Node =>
    h(
      "div",
      { className: `rival-bar ${who}` },
      h("i", { style: { width: `${Math.round((Math.max(0, n) / max) * 100)}%` } }),
      h("b", null, text(n)),
    );
  return h(
    "div",
    { className: "rival-compare" },
    h("span", { className: "rival-compare-label" }, label),
    bar(you, "you"),
    bar(them, "them"),
  );
}

function project(state: GameState, rival: RivalState, focus: Focus): Node {
  const s = strings.rival;
  const line = projectOf(rival);
  if (!line) return cardList(cardRow({ thumb: icon("map"), title: s.planning }));
  const city = state.cities[line.b]!;
  const start = line.surveyTick + SURVEY_MONTHS * MONTH_TICKS;
  const surveying = line.built === 0 && state.ticks < start;
  const months = Math.max(1, Math.ceil((start - state.ticks) / MONTH_TICKS));
  const title = surveying ? s.surveying(city.name, months) : s.building(city.name);
  return cardList(
    cardRow({
      testId: "rival-project",
      thumb: icon("goals"),
      title,
      meta: h(
        "div",
        null,
        meter(line.built, line.path.length - 1, "steel"),
        playerTowns(state).has(line.b) ? s.lateHint : s.raceHint,
      ),
      chevron: true,
      onClick: () => focus({ x: city.anchorX, y: city.anchorY }),
    }),
  );
}

function sharedTowns(state: GameState, rival: RivalState): Node[] {
  const s = strings.rival;
  return rival.towns
    .filter((t) => t.playerShare !== undefined)
    .map((t) => {
      const city = state.cities[t.cityId]!;
      const pct = Math.round(t.playerShare! * 100);
      const goal = deservedShare(state, city);
      const trend =
        goal > t.playerShare! + 0.005 ? s.gaining : goal < t.playerShare! - 0.005 ? s.losing : "";
      return h(
        "div",
        { className: "rival-town" },
        h(
          "div",
          { className: "rival-town-head" },
          h("b", null, city.name),
          h(
            "span",
            { className: trend === s.gaining ? "tone-go" : trend ? "tone-signal" : "" },
            `${s.yourShare(pct)}${trend ? `, ${trend}` : ""}`,
          ),
        ),
        h("div", { className: "rival-split" }, h("i", { style: { width: `${pct}%` } })),
      );
    });
}

export function openRivalPanel(container: HTMLElement, state: GameState, focus: Focus): void {
  const s = strings.rival;
  const rival = state.rival;
  if (!rival) return;
  let asked = false;
  const render = (): void => {
    const price = quarterPrice(state);
    const year = (tick: number): number => calendarFromTicks(state.startYear, tick).year;
    const sells = forSale(state);
    const shared = sharedTowns(state, rival);
    const last = rival.quarters + 1 >= QUARTERS;
    const buy = footerButton({
      kind: "primary",
      icon: "coin",
      label: asked
        ? s.buyConfirm(formatMoney(price))
        : (last ? s.buyLast : s.buy)(formatMoney(price)),
      className: "rival-buy",
      disabled: state.cash < price,
      onClick: () => {
        if (!asked) {
          asked = true;
          render();
          return;
        }
        asked = false;
        const result = buyRivalQuarter(state);
        if (!result.ok) showToast(container, strings.build.reasons[result.reason], "warn");
        if (rival.status === "running") render();
        else closePanel(); // it is the player's now
      },
    });
    openPanel(container, {
      title: s.name,
      thumb: icon("trains"),
      className: "rival-panel",
      key: "rival",
      live: render,
      body: [
        rival.bid
          ? h(
              "div",
              { className: "rival-bid", "data-testid": "rival-bid" },
              s.bidNote(
                String(year(rival.bid.dueTick)),
                formatMoney(rivalValue(state) / BID_OFF_RATIO),
              ),
            )
          : null,
        h(
          "div",
          { className: "rival-legend" },
          h("span", { className: "you" }, s.you),
          h("span", { className: "them" }, s.short),
        ),
        compare(s.worth, playerValue(state), rivalValue(state), formatMoney),
        compare(s.profit, playerYearProfit(state), yearProfit(rival), formatMoney),
        compare(
          s.towns,
          playerTowns(state).size,
          new Set(openLines(rival).flatMap((l) => [l.a, l.b])).size,
          String,
        ),
        section(s.now, [project(state, rival, focus)]),
        section(
          s.shared,
          shared.length > 0 ? shared : [emptyState(s.sharedNone, "city")],
          shared.length > 0 ? s.sharedNote : undefined,
        ),
        section(s.shares, [
          h(
            "div",
            { className: "rival-owned" },
            pips(rival.quarters, QUARTERS),
            h("span", null, s.owned(rival.quarters)),
          ),
          h(
            "div",
            { className: "rival-note" },
            sells
              ? s.buyNote
              : s.buyLater(
                  year(rival.foundedTick! + BUYOUT_FROM_YEARS * MONTHS_PER_YEAR * MONTH_TICKS),
                ),
          ),
        ]),
      ].filter((n): n is HTMLElement => n !== null),
      footer: sells ? [buy] : undefined,
    });
  };
  render();
}
