/** Phase 114: the record book on the company history screen: four plaques; a train still running opens on a tap. */
import type { RecordKind } from "../sim/records";
import type { GameState } from "../sim/state";
import { h } from "./h";
import { loadSettings } from "./settings";
import { recordValue, story } from "./storyStrings";

export function recordPlaques(state: GameState, onTrain?: (trainId: number) => void): HTMLElement {
  const t = story.records;
  const units = loadSettings().units;
  const plaques = (["bestEarner", "fastestRun", "biggestLoad", "longest"] as RecordKind[]).map(
    (kind) => {
      const entry = state.records?.[kind];
      const running = !!entry && state.trains.some((x) => x.id === entry.trainId);
      return h(
        "button",
        {
          className: "record-plaque",
          "data-testid": `record-${kind}`,
          disabled: !running || !onTrain,
          onClick: () => onTrain?.(entry!.trainId),
        },
        h("span", { className: "record-kind" }, t.kinds[kind]),
        h(
          "span",
          { className: "record-figure tabular" },
          entry ? recordValue(kind, entry.value, units) : t.none,
        ),
        h(
          "span",
          { className: "record-holder" },
          entry
            ? `${entry.trainName}${entry.place ? ` · ${entry.place}` : ""} · ${entry.year}`
            : "",
        ),
      );
    },
  );
  return h("div", { className: "record-grid", "data-testid": "records" }, ...plaques);
}
