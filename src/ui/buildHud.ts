/**
 * Build-mode HUD (SPEC §5.2): a floating cost label that follows the drag (offset from the
 * finger, so the label is never hidden under it), and the confirm bar shown on release
 * (✓ Build($X) / ✕, with a tap-to-cycle bridge-type chip when the path crosses water/a river).
 */
import { safeInsets } from "../render/safeInsets";
import { h } from "./h";
import { icon } from "./icons";
import { strings } from "./strings";
import { tunnelStrings } from "./tunnelStrings";
import { formatMoney } from "./format";
import type { BuildMode } from "../render/buildPreview";

let costLabelEl: HTMLElement | null = null;
let confirmBarEl: HTMLElement | null = null;

function ensureCostLabel(container: HTMLElement): HTMLElement {
  if (costLabelEl && costLabelEl.isConnected) return costLabelEl;
  costLabelEl = h("div", { className: "build-cost-label" });
  container.appendChild(costLabelEl);
  return costLabelEl;
}

/** Positions the cost label near (screenX, screenY) but offset up-and-away from the touch point,
 * clamped to stay fully inside the viewport (and below the top bar). */
export function showDragCostLabel(
  container: HTMLElement,
  screenX: number,
  screenY: number,
  cost: number,
  ok: boolean,
  viewportW: number,
  viewportH: number,
  /** Replaces the money figure (bulldoze: "+$3k", or why there is nothing to remove). */
  text?: string,
  /** Why a red drag is refused, one short line beside the figure. */
  reason?: string,
): void {
  const el = ensureCostLabel(container);
  el.textContent = text ?? formatMoney(cost);
  if (reason && !ok) el.textContent += ` · ${reason}`;
  el.classList.toggle("build-cost-blocked", !ok);

  const OFFSET_Y = 46;
  const labelW = reason && !ok ? 250 : 90;
  const labelH = 28;
  let left = screenX - labelW / 2;
  let top = screenY - OFFSET_Y - labelH;
  left = Math.max(
    8 + safeInsets().left,
    Math.min(viewportW - labelW - 8 - safeInsets().right, left),
  );
  top = Math.max(
    52 + safeInsets().top,
    Math.min(viewportH - labelH - 8 - safeInsets().bottom, top),
  );
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  el.style.display = "block";
}

export function hideDragCostLabel(): void {
  if (costLabelEl) costLabelEl.style.display = "none";
}

export interface ConfirmBarOptions {
  mode: BuildMode;
  cost: number;
  ok: boolean;
  /** Set when the path includes a bridge — label of the current type, tap to cycle. */
  bridgeLabel?: string;
  /** Replaces the default button label / adds a lead-in line (station removal: "Remove Ashtown"). */
  title?: string;
  confirmLabel?: string;
  /** One line over the bar, shown before the money is spent (Phase 101). */
  note?: HTMLElement;
  onConfirm: () => void;
  onCancel: () => void;
  onCycleBridge?: () => void;
  /** Phase 114: one more way to build, beside the plain one ("+ Stations"). */
  extra?: { label: string; ariaLabel: string; onPick: () => void };
  /** Phase 114: the line could go through the hill: which way is chosen, and what the tunnel costs. */
  tunnel?: {
    through: boolean;
    /** The other way is a different line that goes round, not the same one over the top. */
    round: boolean;
    price: string;
    onChoose: (through: boolean) => void;
  };
}

const CONFIRM_LABEL: Record<BuildMode, string> = {
  track: strings.build.confirmBuild,
  double: strings.build.confirmUpgrade,
  electrify: strings.build.confirmElectrify,
  bulldoze: strings.build.confirmBulldoze,
};

export function showConfirmBar(container: HTMLElement, options: ConfirmBarOptions): void {
  hideConfirmBar();

  const costText =
    options.mode === "bulldoze" ? `+${formatMoney(options.cost)}` : formatMoney(options.cost);
  const children: Node[] = [];
  if (options.title) children.push(h("span", { className: "confirm-bar-title" }, options.title));
  children.push(h("span", { className: "confirm-bar-cost" }, costText));
  if (options.bridgeLabel) {
    children.push(
      h(
        "button",
        {
          className: "confirm-bar-bridge",
          "aria-label": strings.build.tapToChangeBridge,
          onClick: () => options.onCycleBridge?.(),
        },
        options.bridgeLabel,
      ),
    );
  }
  const { extra } = options;
  if (extra)
    children.push(
      h(
        "button",
        {
          className: "confirm-bar-bridge confirm-bar-extra",
          "aria-label": extra.ariaLabel,
          onClick: () => extra.onPick(),
        },
        extra.label,
      ),
    );
  const tunnel = options.tunnel;
  if (tunnel) {
    const side = (through: boolean, label: string): HTMLElement =>
      h(
        "button",
        {
          className: tunnel.through === through ? "confirm-bar-way chosen" : "confirm-bar-way",
          "aria-pressed": String(tunnel.through === through),
          "data-testid": through ? "way-through" : "way-over",
          onClick: () => tunnel.onChoose(through),
        },
        label,
      );
    children.push(
      h(
        "div",
        { className: "confirm-bar-ways", role: "group", "aria-label": tunnelStrings.choose },
        side(false, tunnel.round ? tunnelStrings.roundTheHills : tunnelStrings.overTheHill),
        side(true, tunnelStrings.tunnel(tunnel.price)),
      ),
    );
  }
  children.push(
    h(
      "button",
      {
        className: "confirm-bar-build",
        disabled: !options.ok,
        onClick: () => options.onConfirm(),
      },
      icon("check", "icon-sm"),
      options.confirmLabel ?? CONFIRM_LABEL[options.mode],
    ),
    h(
      "button",
      {
        className: "confirm-bar-cancel",
        "aria-label": strings.ui.close,
        onClick: () => options.onCancel(),
      },
      icon("close"),
    ),
  );

  if (options.note) children.push(h("div", { className: "confirm-bar-note" }, options.note));
  confirmBarEl = h("div", { className: "confirm-bar" }, ...children);
  container.appendChild(confirmBarEl);
}

export function hideConfirmBar(): void {
  if (confirmBarEl) {
    confirmBarEl.remove();
    confirmBarEl = null;
  }
}

export function isConfirmBarOpen(): boolean {
  return confirmBarEl !== null;
}

/** Where the open bar (with its note) starts, in screen px: whatever is below that is covered. */
export function confirmBarTop(): { y: number; left: number; right: number } | null {
  if (!confirmBarEl) return null;
  const rects = [confirmBarEl, ...confirmBarEl.querySelectorAll(".confirm-bar-note")].map((el) =>
    el.getBoundingClientRect(),
  );
  return {
    y: Math.min(...rects.map((r) => r.top)),
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
  };
}

/** Phase 104: "Undo +$50k", beside the round buttons, while the last build can be taken back. */
export function createUndoButton(
  container: HTMLElement,
  onUndo: () => void,
): { element: HTMLElement; update: (refund: number | null) => void } {
  const label = h("span", null);
  const element = h(
    "button",
    { className: "undo-build floating-hidden", onClick: onUndo },
    icon("undo", "icon-sm"),
    label,
  );
  container.appendChild(element);
  let shown: string | null = null;
  return {
    element,
    update: (refund) => {
      const text =
        refund === null
          ? null
          : strings.build.undo(`${refund < 0 ? "−" : "+"}${formatMoney(Math.abs(refund))}`);
      if (text === shown) return;
      shown = text;
      element.classList.toggle("floating-hidden", text === null);
      if (text !== null) label.textContent = text;
    },
  };
}
