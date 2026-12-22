/** The card a scenario opens with (Phase 93): its name, the goal and what earns more stars, over the paused map. */
import { scenarioDefOf } from "../sim/scenario";
import type { GameState } from "../sim/state";
import { pushBackHandler } from "./backButton";
import { h } from "./h";
import { scenarioGoalLine, scenarioName, scenarioStarsLine } from "./scenarioStrings";
import { strings } from "./strings";

export function openScenarioStart(
  container: HTMLElement,
  state: GameState,
  onBegin: () => void,
): void {
  const def = scenarioDefOf(state);
  if (!def) return;
  const begin = (): void => {
    popBack();
    root.remove();
    onBegin();
  };
  const root = h(
    "div",
    { className: "game-over", "data-testid": "scenario-start" },
    h(
      "div",
      { className: "game-over-card scenario-won" },
      h("h2", null, scenarioName(def.id)),
      h("p", { className: "scenario-start-goal" }, scenarioGoalLine(def)),
      h("p", null, scenarioStarsLine(def)),
      h(
        "div",
        { className: "game-over-buttons" },
        h(
          "button",
          { className: "title-btn title-btn-primary", onClick: begin },
          strings.scenarios.begin,
        ),
      ),
    ),
  );
  const popBack = pushBackHandler(begin, () => root.isConnected);
  container.appendChild(root);
}
