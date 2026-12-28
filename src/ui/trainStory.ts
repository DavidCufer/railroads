/** Phase 114: the pencil on the train panel, the naming card, the Stats tab's career rows and the star of a record holder. */
import { TRAIN_NAMES } from "../data/trainNames";
import { KM_PER_TILE } from "../data/scale";
import { recordsHeld, renameTrain, TRAIN_NAME_MAX } from "../sim/records";
import type { GameState } from "../sim/state";
import { booksStartTick } from "../sim/trains/profit";
import type { Train } from "../sim/trains/types";
import { calendarFromTicks } from "../sim/time";
import { section } from "./components/section";
import { formatDate, formatMoney } from "./format";
import { h } from "./h";
import { icon } from "./icons";
import { formatDistance, formatSpeed, loadSettings } from "./settings";
import { story } from "./storyStrings";

/** Three names not yet in use, a different three for every train. */
export function nameIdeas(state: GameState, trainId: number): string[] {
  const used = new Set(state.trains.map((t) => t.name));
  const all = TRAIN_NAMES[state.regionId ?? "random"].filter((n) => !used.has(n));
  return all.length <= 3 ? all : [0, 1, 2].map((i) => all[(trainId * 7 + i * 11) % all.length]!);
}

function openNameCard(
  container: HTMLElement,
  state: GameState,
  train: Train,
  done: () => void,
): void {
  const t = story.name;
  const input = h("input", {
    className: "input",
    type: "text",
    value: train.name,
    maxlength: String(TRAIN_NAME_MAX),
    "aria-label": t.edit,
    "data-testid": "train-name-input",
  });
  const error = h("div", { className: "train-name-error" });
  const close = (): void => scrim.remove();
  const save = (name: string): void => {
    const result = renameTrain(state, train.id, name);
    if (!result.ok) {
      error.textContent = t.errors[result.reason];
      return;
    }
    close();
    done();
  };
  const scrim = h(
    "div",
    {
      className: "modal-scrim text-prompt-scrim train-name-scrim",
      onClick: (e: Event) => {
        if (e.target === scrim) close();
      },
    },
    h(
      "div",
      { className: "text-prompt train-name-card", role: "dialog", "aria-label": t.edit },
      h("div", { className: "panel-title" }, t.edit),
      h(
        "div",
        { className: "train-name-ideas", "aria-label": t.ideas },
        ...nameIdeas(state, train.id).map((name) =>
          h("button", { className: "train-name-idea", onClick: () => save(name) }, name),
        ),
      ),
      input,
      error,
      h(
        "div",
        { className: "text-prompt-actions" },
        h("button", { className: "save-slot-btn", onClick: close }, t.cancel),
        h(
          "button",
          { className: "save-slot-btn save-slot-btn-primary", onClick: () => save(input.value) },
          t.save,
        ),
      ),
    ),
  );
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save(input.value);
    else if (e.key === "Escape") close();
  });
  // Not focused: a phone's keyboard would cover the ideas before they are read.
  container.appendChild(scrim);
}

/** The train panel's title: the name and a pencil. */
export function trainTitle(
  container: HTMLElement,
  state: GameState,
  train: Train,
  done: () => void,
): HTMLElement {
  return h(
    "div",
    { className: "station-title-row" },
    h("span", { className: "station-title-text" }, train.name),
    h(
      "button",
      {
        className: "station-title-edit-btn",
        "aria-label": story.name.edit,
        "data-testid": "train-rename",
        onClick: () => openNameCard(container, state, train, done),
      },
      icon("edit", "icon-sm"),
    ),
  );
}

export function careerSection(state: GameState, train: Train): HTMLElement {
  const t = story.career;
  const units = loadSettings().units;
  const career = train.career ?? { arrivals: 0, breakdowns: 0, bestRunKmh: 0 };
  const rows: Array<[string, string]> = [
    [t.since, formatDate(calendarFromTicks(state.startYear, booksStartTick(train)))],
    [t.run, formatDistance(train.distanceTraveled * KM_PER_TILE, units)],
    [t.earned, formatMoney(train.lifetimeRevenue)],
    [t.arrivals, String(career.arrivals)],
    [t.breakdowns, String(career.breakdowns)],
    [t.bestRun, career.bestRunKmh ? formatSpeed(career.bestRunKmh, units) : "—"],
  ];
  return section(t.title, [
    h(
      "div",
      { className: "stats-grid career-grid", "data-testid": "career" },
      ...rows.map(([label, value]) =>
        h(
          "div",
          { className: "career-cell" },
          h("span", { className: "career-label" }, label),
          h("span", { className: "career-value tabular" }, value),
        ),
      ),
    ),
  ]);
}

export function recordStar(state: GameState, trainId: number): HTMLElement | null {
  return recordsHeld(state, trainId).length
    ? h("span", { className: "record-star", title: story.star, "data-testid": "record-star" }, "★")
    : null;
}
