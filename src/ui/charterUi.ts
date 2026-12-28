/** Phase 114: the Charter on screen: the choice on New Game, the card on the Goals panel and the closing page. */
import { charterStanding, charterYearsLeft, type CharterClauseType } from "../sim/charter";
import type { GameState } from "../sim/state";
import { meter } from "./components/meter";
import { picture } from "./frontPage";
import { h } from "./h";
import { loadProfile } from "../save/profile";
import { clauseFigure, story } from "./storyStrings";

const stars = (n: number): string => "★".repeat(n) + "☆".repeat(3 - n);

/** The two-way choice on the New Game screen. `map` keys the best result kept in the profile. */
export function charterSwitch(
  on: boolean,
  map: string,
  onPick: (on: boolean) => void,
): HTMLElement {
  const t = story.charter;
  const best = loadProfile().charterStars?.[map];
  const button = (value: boolean, label: string): HTMLElement =>
    h(
      "button",
      {
        className: `segmented-btn${on === value ? " active" : ""}`,
        "data-testid": value ? "charter-on" : "charter-off",
        onClick: () => onPick(value),
      },
      label,
      value && best !== undefined ? h("span", { className: "charter-best" }, stars(best)) : null,
    );
  return h(
    "div",
    { className: "segmented-row charter-switch" },
    button(false, t.open),
    button(true, t.charter),
  );
}

function figure(type: CharterClauseType, value: number, target: number): string {
  const t = story.charter;
  const a = clauseFigure(type, value);
  const b = clauseFigure(type, target);
  return type === "beatRival" ? t.against(a, b) : t.of(a, b);
}

export function charterCard(state: GameState): HTMLElement | null {
  const charter = state.charter;
  if (!charter) return null;
  const t = story.charter;
  const left = charterYearsLeft(state);
  const result = charter.result;
  const rows = result
    ? charter.clauses.map((c, i) => ({
        type: c.type,
        value: result.figures[i]!,
        target: result.targets[i]!,
        met: result.met[i]!,
      }))
    : charterStanding(state);
  return h(
    "div",
    { className: "scenario-panel-card charter-card", "data-testid": "charter-card" },
    h(
      "div",
      { className: "goal-desc" },
      result ? t.cardDone(stars(result.stars)) : t.cardTitle(left ?? 0),
    ),
    ...rows.map((r) =>
      h(
        "div",
        { className: `charter-row${r.met ? " met" : ""}` },
        h("span", { className: "charter-clause" }, t.clauses[r.type]),
        h("span", { className: "charter-figure tabular" }, figure(r.type, r.value, r.target)),
        meter(
          Math.max(0, Math.min(r.value, r.target || r.value)),
          Math.max(1, r.target),
          r.met ? "go" : "brass",
        ),
      ),
    ),
  );
}

export interface CharterEndHandlers {
  onPlayOn: () => void;
  onNewGame: () => void;
}

/** The closing page: three stamps, one for each clause. */
export function openCharterEnd(
  container: HTMLElement,
  state: GameState,
  handlers: CharterEndHandlers,
): HTMLElement | null {
  const charter = state.charter;
  const result = charter?.result;
  if (!charter || !result) return null;
  const t = story.charter;
  // as much of an engraving as the screen has room for
  const artHeight = Math.min(96, window.innerHeight - 270);
  const art =
    artHeight >= 64
      ? picture(state, { headline: "", line: "" }, Math.min(528, window.innerWidth - 56), artHeight)
      : null;
  if (art) art.className = "front-art";
  const root = h(
    "div",
    { className: "game-over charter-end", "data-testid": "charter-end" },
    h(
      "div",
      { className: "front-sheet charter-sheet" },
      h(
        "div",
        { className: "front-mast" },
        h("span", { className: "front-date" }, String(result.year)),
        h("span", { className: "front-paper" }, story.front.paper),
        h("span", { className: "front-extra" }, stars(result.stars)),
      ),
      h("h2", { className: "front-head" }, t.endTitle),
      h("p", { className: "charter-verdict" }, t.verdicts[result.stars]!),
      art,
      h(
        "div",
        { className: "charter-stamps" },
        ...charter.clauses.map((c, i) => {
          const met = result.met[i]!;
          return h(
            "div",
            {
              className: `charter-stamp ${met ? "met" : "missed"}`,
              "data-testid": "charter-stamp",
            },
            h("span", { className: "charter-seal" }, met ? "★" : "✕"),
            h("span", { className: "charter-stamp-word" }, met ? t.met : t.missed),
            h("span", { className: "charter-clause" }, t.clauses[c.type]),
            h(
              "span",
              { className: "charter-figure tabular" },
              figure(c.type, result.figures[i]!, result.targets[i]!),
            ),
          );
        }),
      ),
      h(
        "div",
        { className: "charter-buttons" },
        h(
          "button",
          {
            className: "front-close",
            "data-testid": "charter-play-on",
            onClick: handlers.onPlayOn,
          },
          t.playOn,
        ),
        h(
          "button",
          {
            className: "front-close front-close-plain",
            "data-testid": "charter-new-game",
            onClick: handlers.onNewGame,
          },
          t.newGame,
        ),
      ),
    ),
  );
  container.appendChild(root);
  return root;
}
