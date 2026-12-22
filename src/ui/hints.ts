/**
 * First-game hints (SPEC/PLAN Phase 11, Phase 93): a lightweight tip sequence — build track, build two stations, buy a
 * train, watch it earn. Each tip waits until the player has done it and rings the button to press. Shown once per browser/
 * device (a localStorage flag), skippable at any point, and never intercepts map input: it's a small floating card, not an
 * overlay over the canvas.
 */
import { h } from "./h";
import { locomotiveById } from "../data/trains";
import { strings } from "./strings";
import type { GameState } from "../sim/state";

const SEEN_KEY = "railroads.hintsSeen";

function hasSeenHints(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markHintsSeen(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // localStorage unavailable — the hints will just show again next time, harmless.
  }
}

/** One tip. Without `done` it is read and closed with OK; with it the tip stays until the player has done the thing. */
interface Tip {
  text: string;
  done?: () => boolean;
  /** The control to ring while the tip is up. */
  target?: () => Element | null;
}

const TIP_POLL_MS = 250;
/** Things that use the bottom of the screen or cover the map: the card steps aside while one is open. */
const COVERING = ".panel-open, .sheet, .confirm-bar, .route-sheet, .game-over, .chooser";

/** The station the current tip asks the player to tap; the map rings it. */
let tipStationId: number | null = null;
export function getTipStationId(): number | null {
  return tipStationId;
}

/** Mounts the hint card into `container` if this is the player's first game; no-ops otherwise. */
export function showFirstGameHints(container: HTMLElement, state: GameState): void {
  container.querySelector(".hint-card")?.remove(); // a card left from the game before this one
  tipStationId = null;
  if (hasSeenHints()) return;
  const s = strings.hints;
  const toolButton = (label: string): Element | null => {
    const btn = container.querySelector(`.toolbar button[aria-label="${label}"]`);
    return btn?.classList.contains("active") ? null : btn;
  };
  const stations = (): GameState["stations"] => state.stations.filter((x) => !x.passingLoop);
  const tips: Tip[] = [];
  // 1830–1837: only the weak Grasshopper/Planet are for sale (Playtest 2: "nothing to do" for 8 years).
  const norris = locomotiveById("norris-4-2-0");
  if (norris && state.startYear < norris.introYear) tips.push({ text: s.earlyEngines(norris) });
  // Hard starts with little cash and a $190k+ locomotive: say so before the player spends it all on track.
  if (state.difficulty === "hard") tips.push({ text: s.hardMoney });
  tips.push(
    {
      text: s.track,
      done: () => state.trackGraph.edgeCount > 0,
      target: () => toolButton(strings.toolbar.track),
    },
    {
      text: s.station,
      done: () => stations().length >= 2,
      target: () => toolButton(strings.toolbar.station),
    },
    {
      text: s.buy,
      done: () => state.trains.some((t) => t.orders.length >= 2),
      target: () => container.querySelector(".station-buy-train-btn:not(:disabled)"),
    },
    { text: s.run, done: () => state.trains.some((t) => t.lifetimeRevenue > 0) },
    { text: s.earned, target: () => container.querySelector(".goals-button") },
  );
  let step = 0;
  let ringed: Element | null = null;
  const card = h("div", { className: "hint-card first-tips" });

  function ring(el: Element | null): void {
    if (el === ringed) return;
    ringed?.classList.remove("tip-target");
    el?.classList.add("tip-target");
    ringed = el;
  }

  function render(): void {
    const tip = tips[step] as Tip;
    const isLast = step === tips.length - 1;
    card.replaceChildren(
      h("div", { className: "hint-card-text" }, tip.text),
      h(
        "div",
        { className: "hint-card-actions" },
        isLast
          ? null
          : h(
              "button",
              {
                className: "hint-card-btn hint-card-btn-skip",
                "aria-label": s.skipLabel,
                onClick: finish,
              },
              s.skip,
            ),
        tip.done
          ? null
          : h(
              "button",
              {
                className: "hint-card-btn hint-card-btn-next",
                "aria-label": isLast ? s.doneLabel : s.nextLabel,
                onClick: () => (isLast ? finish() : advance()),
              },
              isLast ? s.done : s.next,
            ),
      ),
    );
  }

  function advance(): void {
    step++;
    render();
    poll();
  }

  function poll(): void {
    if (!card.isConnected) return stop(); // another game replaced this one
    const tip = tips[step] as Tip;
    if (tip.done?.()) return advance();
    ring(tip.target?.() ?? null);
    tipStationId =
      tip.text === s.buy ? (stations().find((x) => x.hasEngineShed)?.id ?? null) : null;
    card.classList.toggle("tip-aside", container.querySelector(COVERING) !== null);
  }

  function stop(): void {
    window.clearInterval(timer);
    ring(null);
    tipStationId = null;
  }

  function finish(): void {
    markHintsSeen();
    stop();
    card.remove();
  }

  const timer = window.setInterval(poll, TIP_POLL_MS);
  render();
  container.appendChild(card);
  poll();
}

/** A one-off hint card (Phase 47: "add a train"), in the first-game hints' look. Skipped while the first-game tips are
 * on screen; returns false then so the caller can fall back to a toast. */
export function showHintCard(container: HTMLElement, text: string): boolean {
  if (container.querySelector(".hint-card")) return false;
  const card = h(
    "div",
    { className: "hint-card", "data-testid": "hint-card" },
    h("div", { className: "hint-card-text" }, text),
    h(
      "div",
      { className: "hint-card-actions" },
      h(
        "button",
        {
          className: "hint-card-btn hint-card-btn-next",
          "aria-label": strings.hints.nextLabel,
          onClick: () => card.remove(),
        },
        strings.hints.next,
      ),
    ),
  );
  container.appendChild(card);
  return true;
}
