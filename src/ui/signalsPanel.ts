/**
 * The "Signals" tool (Phase 114): a small card with the works department's switch and budget and the worst three
 * bottlenecks, and the confirm bar for a passing loop, signal box or flyover tapped on the map.
 */
import { WORKS_BUDGET, type InterlockingKind, type WorksBudget } from "../data/works";
import { buildPassingLoop, computePassingLoopPlan, removeStation } from "../sim/commands";
import { stationRefund } from "../sim/commands";
import type { GameState } from "../sim/state";
import {
  buildInterlocking,
  computeInterlockingPlan,
  interlockingAt,
  interlockingRefund,
  removeInterlocking,
} from "../sim/works/interlocking";
import { bottlenecks, setWorks, waitHoursAt, type Work } from "../sim/works/works";
import { recordBuild } from "../undo/undo";
import { hideConfirmBar, showConfirmBar } from "./buildHud";
import { showChooser } from "./chooser";
import { formatMoney } from "./format";
import { h } from "./h";
import { nearestStationName } from "./placeNames";
import { panelStrings } from "./panelStrings";
import { strings } from "./strings";
import { showToast } from "./toast";
import { worksStrings as t } from "./worksStrings";

export interface SignalsHost {
  ui: HTMLElement;
  state: () => GameState;
  /** After something was built or removed at `tile`. */
  changed: (tile: number) => void;
  focus: (tile: number) => void;
}

export interface SignalsTool {
  show: () => void;
  hide: () => void;
  /** Redraws the card when its contents changed (cheap to call once a day). */
  refresh: () => void;
  /** A tap on the map at tile `tile` (screen point for the chooser). */
  tap: (tile: number, x: number, y: number) => void;
}

/** A tile and its eight neighbours, the tile itself first. */
function around(state: GameState, tile: number): number[] {
  const w = state.map.width;
  return [0, -1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]
    .map((d) => tile + d)
    .filter((n) => n >= 0 && n < w * state.map.height && state.trackGraph.hasTrack(n));
}

export function createSignalsTool(host: SignalsHost): SignalsTool {
  let card: HTMLElement | null = null;
  let shown = "";

  const reason = (tile: number): Node => {
    const hours = waitHoursAt(host.state(), tile);
    return h("span", null, hours >= 1 ? t.waits(hours) : t.noWait);
  };

  const confirm = (
    tile: number,
    title: string,
    cost: number,
    ok: boolean,
    removal: boolean,
    run: () => { ok: boolean; reason?: keyof typeof strings.build.reasons },
  ): void => {
    showConfirmBar(host.ui, {
      mode: removal ? "bulldoze" : "track",
      cost,
      ok,
      title,
      confirmLabel: removal ? t.remove : t.build,
      ...(removal ? {} : { note: reason(tile) as HTMLElement }),
      onConfirm: () => {
        const result = run();
        hideConfirmBar();
        if (!result.ok) showToast(host.ui, strings.build.reasons[result.reason!], "warn");
        else host.changed(tile);
        render();
      },
      onCancel: () => hideConfirmBar(),
    });
  };

  const offer = (tile: number, what: Work): void => {
    const state = host.state();
    const plan =
      what === "loop"
        ? computePassingLoopPlan(state, tile)
        : computeInterlockingPlan(state, tile, what);
    confirm(tile, t.title(what), plan.cost, plan.valid && plan.cost <= state.cash, false, () =>
      recordBuild(state, () =>
        what === "loop" ? buildPassingLoop(state, tile) : buildInterlocking(state, tile, what),
      ),
    );
  };

  const tap = (at: number, x: number, y: number): void => {
    const state = host.state();
    hideConfirmBar();
    const near = around(state, at);
    // an existing work: offer to take it down
    const works = near.find((n) => interlockingAt(state, n));
    const loop = state.stations.find((s) => s.passingLoop && near.includes(s.tile));
    const junction = near.find(
      (n) =>
        state.trackGraph.neighborsOf(n).length >= 3 && !state.stations.some((s) => s.tile === n),
    );
    if (junction !== undefined) {
      const kinds: InterlockingKind[] = ["box", "flyover"];
      const open = kinds.filter((k) => computeInterlockingPlan(state, junction, k).valid);
      if (open.length === 2) {
        showChooser(
          host.ui,
          x,
          y,
          open.map((k, i) => ({
            kind: "station" as const,
            id: i,
            name: `${t.name[k]} · ${formatMoney(computeInterlockingPlan(state, junction, k).cost)}`,
          })),
          (pick) => offer(junction, open[pick.id]!),
          ["signals", "doubleTrack"],
        );
        return;
      }
      if (open.length === 1) return offer(junction, open[0]!);
    }
    if (works !== undefined) {
      const i = interlockingAt(state, works)!;
      return confirm(works, t.title(i.kind), interlockingRefund(i), true, true, () =>
        recordBuild(state, () => removeInterlocking(state, works)),
      );
    }
    if (junction !== undefined) {
      const why = computeInterlockingPlan(state, junction, "box").reason;
      if (why) showToast(host.ui, strings.build.reasons[why], "warn");
      return;
    }
    if (loop) {
      return confirm(loop.tile, t.title("loop"), stationRefund(state, loop), true, true, () =>
        recordBuild(state, () => removeStation(state, loop.id)),
      );
    }
    const spot = near.find((n) => computePassingLoopPlan(state, n).valid);
    if (spot !== undefined) offer(spot, "loop");
    else showToast(host.ui, t.tapHint, "info");
  };

  function render(): void {
    if (!card) return;
    const state = host.state();
    const works = state.works;
    const auto = works?.auto === true;
    const worst = bottlenecks(state).slice(0, 3);
    const budget = works?.budget ?? "normal";
    const rows = worst.map((b) => {
      const tile = typeof b.spot === "string" ? b.place.tile : b.spot.tile;
      return { tile, text: t.place(nearestStationName(state, tile), b.hours) };
    });
    const look = `${auto}|${budget}|${rows.map((r) => `${r.tile}:${r.text}`).join()}`;
    if (look === shown) return;
    shown = look;
    card.replaceChildren(
      h(
        "button",
        {
          className: `signals-switch${auto ? " active" : ""}`,
          "data-testid": "works-switch",
          "aria-pressed": String(auto),
          onClick: () => {
            setWorks(state, { auto: !auto });
            render();
          },
        },
        h("span", null, t.department),
        h("span", { className: "switch" }),
      ),
      h("div", { className: "signals-explain" }, panelStrings.worksExplained),
      ...(auto
        ? [
            h(
              "div",
              { className: "signals-budget" },
              ...(Object.keys(WORKS_BUDGET) as WorksBudget[]).map((b) =>
                h(
                  "button",
                  {
                    className: b === budget ? "active" : "",
                    "data-budget": b,
                    onClick: () => {
                      setWorks(state, { budget: b });
                      render();
                    },
                  },
                  t.budget[b],
                ),
              ),
            ),
          ]
        : []),
      ...(rows.length === 0
        ? [h("div", { className: "signals-none" }, t.none)]
        : rows.map((r) =>
            h("button", { className: "signals-place", onClick: () => host.focus(r.tile) }, r.text),
          )),
    );
  }

  return {
    show: () => {
      if (card) return;
      card = h("div", { className: "signals-card", "data-testid": "signals-card" });
      shown = "";
      host.ui.appendChild(card);
      render();
    },
    hide: () => {
      if (!card) return;
      card.remove();
      card = null;
      hideConfirmBar();
    },
    refresh: render,
    tap,
  };
}
