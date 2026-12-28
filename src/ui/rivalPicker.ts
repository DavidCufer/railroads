/** The opponent on New Game (Phase 114): none or one of three, and the last choice is kept. */
import { RIVAL_IDS, type RivalId } from "../data/rival";
import { h } from "./h";
import { RIVAL_WHO } from "./rivalText";
import { strings } from "./strings";

const KEY = "railroads.rival";

export function rememberedRival(): RivalId | null {
  try {
    const kept = window.localStorage.getItem(KEY);
    return RIVAL_IDS.find((id) => id === kept) ?? null;
  } catch {
    return null;
  }
}

export function rivalPicker(
  chosen: RivalId | null,
  onPick: (next: RivalId | null) => void,
): HTMLElement {
  const s = strings.rival;
  const option = (id: RivalId | null): HTMLElement =>
    h(
      "button",
      {
        className: `rival-pick${id === chosen ? " on" : ""}`,
        role: "radio",
        "aria-checked": String(id === chosen),
        "data-testid": `rival-${id ?? "none"}`,
        onClick: () => {
          try {
            window.localStorage.setItem(KEY, id ?? "");
          } catch {
            // not remembered, that is all
          }
          onPick(id);
        },
      },
      h("b", null, id ? RIVAL_WHO[id].president : s.none),
      id ? h("span", null, RIVAL_WHO[id].tag) : null,
    );
  return h(
    "div",
    { className: "rival-option", role: "radiogroup", "aria-label": s.option },
    h("span", { className: "rival-option-label" }, s.option),
    ...[null, ...RIVAL_IDS].map(option),
  );
}
