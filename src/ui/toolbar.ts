/**
 * Left build toolbar (SPEC §10.1): Line, Track, Station, Improve (Double, Electrify), Bulldoze, Info. All live —
 * Electrify's 1905 era gate (SPEC §5.3) is enforced by the command/plan it drives (main.ts), same
 * as Track mode's own era-gated bridge types, rather than by disabling the button itself.
 */
import { h } from "./h";
import { icon, type IconName } from "./icons";
import { lineStrings } from "./lineStrings";
import { strings } from "./strings";
import { worksStrings } from "./worksStrings";

export type ToolId =
  "line" | "track" | "double" | "electrify" | "signals" | "station" | "bulldoze" | "info";

interface Tool {
  id: ToolId;
  label: string;
  icon: IconName;
  enabled: boolean;
}

/** Phase 114: what improves track that is there, behind one button. A new one is one line here. */
const IMPROVE: Tool[] = [
  { id: "double", label: strings.toolbar.double, icon: "doubleTrack", enabled: true },
  { id: "electrify", label: strings.toolbar.electrify, icon: "electrify", enabled: true },
  { id: "signals", label: worksStrings.tool, icon: "signals", enabled: true },
];

const TOOLS: Array<Tool | "improve"> = [
  { id: "line", label: lineStrings.tool, icon: "line", enabled: true },
  { id: "track", label: strings.toolbar.track, icon: "track", enabled: true },
  { id: "station", label: strings.toolbar.station, icon: "station", enabled: true },
  "improve",
  { id: "bulldoze", label: strings.toolbar.bulldoze, icon: "bulldoze", enabled: true },
  { id: "info", label: strings.toolbar.info, icon: "info", enabled: true },
];

/** The vertical pill holding Goals / News / Trains (STYLE §8.3); each button keeps its own class. */
export function createFloatingPill(container: HTMLElement): HTMLElement {
  const pill = h("div", { className: "float-pill" });
  container.appendChild(pill);
  return pill;
}

export interface ToolbarController {
  root: HTMLElement;
  setActive: (tool: ToolId) => void;
}

export function createToolbar(
  container: HTMLElement,
  onSelect: (tool: ToolId) => void,
): ToolbarController {
  const buttonById = new Map<ToolId, HTMLButtonElement>();
  const flyout = h("div", { className: "toolbar-flyout", hidden: true });
  const improve = h("button", {
    "aria-label": lineStrings.improve,
    "aria-expanded": "false",
    onClick: () => openFlyout(flyout.hidden),
  });

  function openFlyout(open: boolean): void {
    flyout.hidden = !open;
    improve.setAttribute("aria-expanded", String(open));
    if (open) flyout.style.top = `${improve.getBoundingClientRect().top}px`;
  }

  function button(tool: Tool): HTMLButtonElement {
    const btn = h(
      "button",
      {
        "aria-label": tool.label,
        disabled: !tool.enabled,
        className: tool.id === "info" ? "active" : "",
        onClick: () => {
          if (!tool.enabled) return;
          setActive(tool.id);
          onSelect(tool.id);
        },
      },
      icon(tool.icon),
      h("span", null, tool.label),
    );
    buttonById.set(tool.id, btn);
    return btn;
  }

  /** The Improve button shows the tool of its group that is in use. */
  function face(tool: ToolId): void {
    const chosen = IMPROVE.find((t) => t.id === tool);
    improve.replaceChildren(
      icon(chosen?.icon ?? "wrench"),
      h("span", null, chosen?.label ?? lineStrings.improve),
    );
    improve.classList.toggle("active", chosen !== undefined);
  }

  const buttons: HTMLElement[] = [];
  for (const tool of TOOLS) {
    if (tool === "improve") {
      buttons.push(improve);
      continue;
    }
    if (tool.id === "info") buttons.push(h("div", { className: "toolbar-gap" }));
    buttons.push(button(tool));
  }
  flyout.append(...IMPROVE.map(button));

  function setActive(tool: ToolId): void {
    for (const [id, btn] of buttonById) btn.classList.toggle("active", id === tool);
    face(tool);
    openFlyout(false);
  }
  face("info");

  const root = h("div", { className: "toolbar" }, ...buttons);
  container.append(root, flyout);
  window.addEventListener("pointerdown", (e) => {
    const on = e.target as Node;
    if (!flyout.hidden && !flyout.contains(on) && !improve.contains(on)) openFlyout(false);
  });

  return { root, setActive };
}

/**
 * Quick build toggle (SPEC §5.2: "releasing builds immediately"; §13: setting lives in
 * localStorage). Kept out of the vertical build toolbar — on a short landscape phone viewport
 * that toolbar is already tall enough to nearly fill the screen height (SPEC §10.1 calls it
 * "collapsible"; full collapse behavior is Phase 11's Settings screen) — and placed bottom-right,
 * a corner this phase doesn't otherwise use yet (the Trains/News buttons land there in later
 * phases).
 */
export const QUICK_BUILD_STORAGE_KEY = "railroads.quickBuild";

function readQuickBuildSetting(): boolean {
  try {
    return window.localStorage.getItem(QUICK_BUILD_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeQuickBuildSetting(enabled: boolean): void {
  try {
    window.localStorage.setItem(QUICK_BUILD_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // localStorage unavailable (private browsing, etc.) — setting just won't persist.
  }
}

/** Floating "Trains" button (SPEC PLAN Phase 6): opens the train list. Stacked above the quick
 * build toggle in the same bottom-right corner the toolbar.ts comment above earmarked for it. */
export function createTrainListButton(container: HTMLElement, onClick: () => void): HTMLElement {
  const btn = h(
    "button",
    { className: "train-list-button", "aria-label": strings.trains.trainsButton, onClick },
    icon("trains"),
    h("span", null, strings.trains.trainsButton),
  );
  container.appendChild(btn);
  return btn;
}

export function createQuickBuildToggle(
  container: HTMLElement,
  onChange: (enabled: boolean) => void,
): HTMLElement {
  let quickBuild = readQuickBuildSetting();
  const toggle = h(
    "button",
    {
      className: `quick-build-toggle${quickBuild ? " active" : ""}`,
      "aria-label": strings.build.quickBuild,
      onClick: () => {
        quickBuild = !quickBuild;
        toggle.classList.toggle("active", quickBuild);
        writeQuickBuildSetting(quickBuild);
        onChange(quickBuild);
      },
    },
    h("span", { className: "switch" }),
    h("span", { className: "quick-build-label" }, strings.build.quickBuild),
  );
  container.appendChild(toggle);
  onChange(quickBuild); // fire once on startup so callers know the initial persisted value
  return toggle;
}
