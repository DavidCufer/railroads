/** Game-over screen (Phase 39): shown when the company goes bankrupt. A short summary, then load or start over. */
import { netWorth } from "../sim/finance/ledger";
import { DAYS_PER_MONTH, HOURS_PER_DAY } from "../sim/time";
import type { GameState } from "../sim/state";
import { formatMoney } from "./format";
import { h } from "./h";
import { rivalName } from "./rivalStrings";
import { strings } from "./strings";

export interface GameOverHandlers {
  onLoadLast: () => void;
  onNewGame: () => void;
  onHistory?: () => void;
}

export function openGameOver(
  container: HTMLElement,
  state: GameState,
  handlers: GameOverHandlers,
): HTMLElement {
  const t = strings.gameOver;
  const taken = state.rival?.status === "tookOver";
  const best = Math.max(netWorth(state), ...state.finance.netWorthHistory.map((s) => s.netWorth));
  const months = Math.floor(state.ticks / (HOURS_PER_DAY * DAYS_PER_MONTH));
  const root = h(
    "div",
    { className: "game-over" },
    h(
      "div",
      { className: "game-over-card" },
      h("h2", null, taken ? strings.rival.gameOver : t.title),
      taken ? h("p", null, strings.rival.gameOverNote(rivalName(state))) : null,
      h(
        "ul",
        null,
        h("li", null, t.duration(months)),
        h("li", null, t.bestWorth(formatMoney(best))),
        h("li", null, t.owed(formatMoney(state.finance.loans))),
        h("li", null, t.network(state.trains.length, state.stations.length)),
      ),
      h(
        "div",
        { className: "game-over-buttons" },
        h(
          "button",
          { className: "title-btn title-btn-primary", onClick: handlers.onLoadLast },
          t.loadLast,
        ),
        handlers.onHistory
          ? h(
              "button",
              { className: "title-btn", onClick: handlers.onHistory },
              strings.history.button,
            )
          : null,
        h("button", { className: "title-btn", onClick: handlers.onNewGame }, t.newGame),
      ),
    ),
  );
  container.appendChild(root);
  return root;
}
