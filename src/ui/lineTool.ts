/**
 * The Line tool (Phase 114): tap or drag from one place to another, read one bar, press Build. The planning is
 * `sim/linePlan.ts`; this is the picking, the marks on the map and the bar.
 */
import { CARGO } from "../data/cargo";
import { LOAN_INCREMENT } from "../data/finance";
import { INDUSTRIES } from "../data/industries";
import { STATION_TYPE_DEFS, STATION_TYPES, type StationType } from "../data/stations";
import { locomotiveById } from "../data/trains";
import { TILE_SIZE, type Camera } from "../render/camera";
import type { GhostPreview } from "../render/buildPreview";
import { drawLineOverlay, type LineMark, type MarkHit } from "../render/lineMarks";
import { creditLimit, takeLoan } from "../sim/commands";
import {
  buildLine,
  linePartners,
  placeAt,
  placeCentre,
  placeName,
  placeNear,
  planLine,
  type LineOptions,
  type LinePlan,
  type LineResult,
  type Partner,
  type Place,
} from "../sim/linePlan";
import { inBounds, tileIndex } from "../sim/map/grid";
import type { GameState } from "../sim/state";
import { recordBuild } from "../undo/undo";
import type { BuildDragHandlers } from "./cameraInput";
import { formatMoney } from "./format";
import { h } from "./h";
import { icon } from "./icons";
import { lineStrings as s } from "./lineStrings";
import { formatDistance, loadSettings } from "./settings";
import { strings } from "./strings";
import { showToast } from "./toast";

export interface LineToolHost {
  ui: HTMLElement;
  state: () => GameState;
  camera: Camera;
  setGhost: (ghost: GhostPreview | null) => void;
  /** A line was built over these tiles. */
  built: (tiles: number[]) => void;
  /** Back to looking at the map. */
  done: () => void;
  isMiniMap: (x: number, y: number) => boolean;
}

/** How many partners are planned in full, for their yearly figure. */
const PLANNED = 6;
/** Of those, how many may show a figure (the rest stay dots). */
const FIGURES = 4;
const DRAG_PX = 10;

const keyOf = (p: Place): string => `${p.kind}:${p.id}`;
/** A yearly figure is an estimate: round it to a figure that says so ($48k reads $50k, $720k reads $700k). */
function roughly(n: number): string {
  const step = Math.max(1000, 5 * 10 ** (Math.floor(Math.log10(Math.max(1, n))) - 1));
  return formatMoney(Math.round(n / step) * step);
}
const same = (a: Place, b: Place): boolean => a.kind === b.kind && a.id === b.id;

export interface LineTool {
  handlers: BuildDragHandlers;
  activate: () => void;
  deactivate: () => void;
  tap: (x: number, y: number) => void;
  /** Each frame while the tool is on: plans a partner, draws the marks. */
  frame: (
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    /** Screen areas the marks keep out of. */
    taken: ReadonlyArray<{ x: number; y: number; w: number; h: number }>,
  ) => void;
  /** True while the bar with the price is up. */
  isPlanning: () => boolean;
}

export function createLineTool(host: LineToolHost): LineTool {
  let active = false;
  let from: Place | null = null;
  let to: Place | null = null;
  let options: LineOptions = {};
  let result: LineResult | null = null;
  let cheaper: { options: LineOptions; plan: LinePlan } | null = null;
  let details = false;
  let queue: Partner[] = [];
  let partners: Partner[] = [];
  let planned = new Map<string, LineResult>();
  let hits: MarkHit[] = [];
  let bar: HTMLElement | null = null;
  let drag: { x: number; y: number; startX: number; startY: number; moved: boolean } | null = null;
  let shortShown = 0;
  /** A new bar finds its side (top or bottom) on the next frame, when the map has settled. */
  let placeBar = false;

  function reset(): void {
    from = to = null;
    options = {};
    result = null;
    cheaper = null;
    details = false;
    queue = [];
    partners = [];
    planned = new Map();
    hits = [];
    drag = null;
    host.setGhost(null);
  }

  function world(canvasX: number, canvasY: number): { x: number; y: number } {
    return host.camera.screenToWorld(canvasX, canvasY, window.innerWidth, window.innerHeight);
  }

  function worldOfTile(t: number): { x: number; y: number } {
    const w = host.state().map.width;
    return { x: ((t % w) + 0.5) * TILE_SIZE, y: (Math.floor(t / w) + 0.5) * TILE_SIZE };
  }

  const worldOf = (place: Place): { x: number; y: number } =>
    worldOfTile(placeCentre(host.state(), place));

  /** The place under the finger: a mark, else a station, industry or town on or just beside it. */
  function pick(canvasX: number, canvasY: number): Place | null {
    const state = host.state();
    const inside = (r: MarkHit): boolean =>
      canvasX >= r.x && canvasX <= r.x + r.w && canvasY >= r.y && canvasY <= r.y + r.h;
    const mark = [...hits].reverse().find(inside);
    const marked = mark && partners.find((p) => keyOf(p.place) === mark.key);
    const at = world(canvasX, canvasY);
    const x = Math.floor(at.x / TILE_SIZE);
    const y = Math.floor(at.y / TILE_SIZE);
    if (!inBounds(state.map, x, y)) return marked?.place ?? null;
    const exact = placeAt(state, tileIndex(state.map, x, y));
    if (exact) return exact;
    if (marked) return marked.place;
    const reach = Math.min(4, Math.max(1, Math.round(22 / (TILE_SIZE * host.camera.zoom))));
    return placeNear(state, x, y, reach);
  }

  function setFrom(place: Place): void {
    const held = drag; // a drag picks the first place while the finger is still down
    reset();
    drag = held;
    from = place;
    partners = linePartners(host.state(), place);
    queue = partners.slice(0, PLANNED);
    render();
  }

  function plan(a: Place, b: Place, opts: LineOptions): LineResult {
    return planLine(host.state(), a, b, opts);
  }

  function setTo(place: Place): void {
    if (!from) return;
    to = place;
    options = {};
    details = false;
    replan();
    if (result?.ok) frameTiles(result.path);
  }

  function replan(): void {
    if (!from || !to) return;
    result = plan(from, to, options);
    cheaper = null;
    if (result.ok && result.short > 0) {
      for (const opts of [{ cheap: true }, { cheap: true, train: false }]) {
        const r = plan(from, to, opts);
        if (r.ok && r.short === 0) {
          cheaper = { options: opts, plan: r };
          break;
        }
      }
    }
    shortShown = result.ok ? result.short : 0;
    host.setGhost(result.ok ? { mode: "track", path: result.path, ok: result.short === 0 } : null);
    render();
  }

  // ---- the bar --------------------------------------------------------------------------------

  function removeBar(): void {
    bar?.remove();
    bar = null;
  }

  function chip(
    label: string | Node,
    onClick: () => void,
    attrs: Record<string, unknown> = {},
  ): HTMLButtonElement {
    return h("button", { className: "line-chip", ...attrs, onClick }, label);
  }

  function closeButton(): HTMLElement {
    return h(
      "button",
      {
        className: "line-close",
        "aria-label": s.close,
        onClick: () => {
          reset();
          render();
        },
      },
      icon("close"),
    );
  }

  function render(): void {
    removeBar();
    if (!active) return;
    // the first-game tips say the same, so only one of the two is up
    if (!from) {
      if (host.ui.querySelector(".hint-card")) return;
      bar = h("div", { className: "line-prompt" }, s.pickFirst);
    } else if (!to || !result) {
      const name = placeName(host.state(), from);
      bar = h(
        "div",
        { className: "line-bar line-asking" },
        h(
          "span",
          { className: "line-title" },
          partners.length > 0 ? s.pickSecond(name) : s.noPartner(name),
        ),
        closeButton(),
      );
    } else bar = planBar(result);
    host.ui.appendChild(bar);
    placeBar = true;
  }

  /** Where the bar hides the least of the line, or of the first place and its best partners: at the bottom if it can, else at
   * the top, else at a side (the map can't zoom out without limit). */
  function chooseSide(): void {
    if (!bar || !from || bar.classList.contains("line-prompt")) return;
    const el = bar;
    const sides = [[], ["line-top"], ["line-side"], ["line-side", "line-side-left"]];
    el.classList.remove("line-top", "line-side", "line-side-left");
    if (details) return; // the figures need the room: at the bottom, over the map
    const spots =
      to && result?.ok
        ? [result.path[0] as number, result.path.at(-1) as number].map(worldOfTile)
        : [worldOf(from), ...best().slice(0, 3)];
    const ends = spots.map((p) =>
      host.camera.worldToScreen(p.x, p.y, window.innerWidth, window.innerHeight),
    );
    const m = 20; // the station and its name
    const costs = sides.slice(0, to ? 4 : 2).map((side) => {
      el.classList.remove("line-top", "line-side", "line-side-left");
      if (side.length > 0) el.classList.add(...side);
      const r = el.getBoundingClientRect();
      return ends.filter(
        (p) => p.x > r.left - m && p.x < r.right + m && p.y > r.top - m && p.y < r.bottom + m,
      ).length;
    });
    el.classList.remove("line-top", "line-side", "line-side-left");
    const side = sides[costs.indexOf(Math.min(...costs))]!;
    if (side.length > 0) el.classList.add(...side);
  }

  /** The partners worth most, best first, once planned. */
  function best(): Array<{ x: number; y: number }> {
    return partners
      .map((p) => ({ p, r: planned.get(keyOf(p.place)) }))
      .filter((x) => x.r?.ok && x.r.yearly.profit > 0)
      .sort((a, b) => (b.r as LinePlan).yearly.profit - (a.r as LinePlan).yearly.profit)
      .map((x) => worldOf(x.p.place));
  }

  function failText(r: Extract<LineResult, { ok: false }>): string {
    const state = host.state();
    const w = r.wanted;
    if (!w) return s.fail[r.reason];
    const cargo = CARGO[w.cargo].name;
    const industry = w.industryId === undefined ? undefined : state.industries[w.industryId];
    const place =
      w.stationId !== undefined
        ? placeName(state, { kind: "station", id: w.stationId })
        : industry
          ? INDUSTRIES[industry.type].name
          : undefined;
    return place ? s.wanted(cargo, place) : s.wantedNowhere(cargo.toLowerCase());
  }

  function planBar(r: LineResult): HTMLElement {
    const state = host.state();
    const a = from as Place;
    const b = to as Place;
    const title = s.title(placeName(state, a), placeName(state, b));
    if (!r.ok) {
      return h(
        "div",
        { className: "line-bar line-failed", role: "group" },
        h(
          "div",
          { className: "line-text" },
          h("span", { className: "line-title" }, title),
          h("span", { className: "line-warn" }, failText(r)),
        ),
        closeButton(),
      );
    }
    const km = formatDistance(r.km, loadSettings().units);
    const earn = !r.train
      ? s.noTrain
      : r.needs
        ? s.waits(CARGO[r.needs.cargo].name.toLowerCase())
        : r.yearly.profit >= 0
          ? s.earns(roughly(r.yearly.profit))
          : s.loses(roughly(-r.yearly.profit));
    const money = h(
      "button",
      {
        className: "line-money",
        "aria-label": s.details,
        "aria-expanded": String(details),
        onClick: () => {
          details = !details;
          render();
        },
      },
      h("span", { className: "line-title" }, `${title} · ${km}`),
      h(
        "span",
        { className: "line-figures" },
        h(
          "span",
          { className: "line-price", "data-testid": "line-price" },
          formatMoney(r.costs.total),
        ),
        h(
          "span",
          {
            className: `line-earn ${!r.train || r.needs ? "" : r.yearly.profit >= 0 ? "good" : "bad"}`,
            "data-testid": "line-earn",
          },
          earn,
        ),
        r.short > 0 ? h("span", { className: "line-short" }, s.short(formatMoney(r.short))) : null,
        icon("chevronRight", "icon-xs"),
      ),
    );

    const chips: HTMLElement[] = [];
    chips.push(
      chip(
        h("span", null, icon(r.train ? "check" : "close", "icon-xs"), s.train),
        () => {
          options = { ...options, train: !r.train };
          delete options.cars;
          replan();
        },
        { "aria-pressed": String(r.train !== undefined) },
      ),
    );
    if (r.train) {
      const n = r.train.cars.length;
      const max = locomotiveById(r.train.locoModelId)?.maxCars ?? n;
      const step = (d: number) => () => {
        options = { ...options, cars: n + d };
        replan();
      };
      chips.push(
        h(
          "span",
          { className: "line-cars" },
          chip("−", step(-1), { "aria-label": s.fewerCars, disabled: n <= 1 }),
          h("span", { className: "line-cars-n" }, s.cars(n)),
          chip("+", step(1), { "aria-label": s.moreCars, disabled: n >= max }),
        ),
      );
    }
    const fresh = r.ends.find((e) => e.stationId === undefined);
    if (fresh) {
      const next = STATION_TYPES[
        (STATION_TYPES.indexOf(fresh.type) + 1) % STATION_TYPES.length
      ] as StationType;
      chips.push(
        chip(
          strings.station.types[fresh.type],
          () => {
            options = { ...options, size: next };
            delete options.cheap;
            replan();
          },
          { "aria-label": s.stationSize },
        ),
      );
    }
    if (r.short > 0) {
      if (cheaper) {
        const c = cheaper;
        chips.push(
          chip(s.cheaper(formatMoney(c.plan.costs.total)), () => {
            options = c.options;
            replan();
          }),
        );
      }
      const need = Math.ceil(r.short / LOAN_INCREMENT) * LOAN_INCREMENT;
      if (creditLimit(state) - state.finance.loans >= need)
        chips.push(
          chip(s.borrow(formatMoney(need)), () => {
            const loan = takeLoan(state, need);
            if (!loan.ok) showToast(host.ui, strings.build.reasons[loan.reason], "warn");
            replan();
          }),
        );
    }

    const build = h(
      "button",
      { className: "line-build", disabled: r.short > 0, onClick: confirm },
      icon("check", "icon-sm"),
      s.build,
    );
    return h(
      "div",
      { className: "line-bar line-planned", role: "group" },
      details ? breakdown(r) : null,
      h("div", { className: "line-row" }, money, closeButton()),
      h("div", { className: "line-row" }, h("div", { className: "line-chips" }, ...chips), build),
    );
  }

  function breakdown(r: LinePlan): HTMLElement {
    const b = s.breakdown;
    const rows: Array<[string, number]> = [
      [b.track, r.costs.track],
      [b.stations, r.costs.stations],
      [b.land, r.costs.land],
      [b.train, r.costs.train],
    ];
    if (r.train) rows.push([b.takings, r.yearly.revenue], [b.running, -r.yearly.costs]);
    return h(
      "dl",
      { className: "line-breakdown", "data-testid": "line-breakdown" },
      ...rows.flatMap(([label, v]) => [h("dt", null, label), h("dd", null, formatMoney(v))]),
    );
  }

  function confirm(): void {
    if (!from || !to) return;
    const state = host.state();
    const fresh = plan(from, to, options);
    if (!fresh.ok || fresh.short > 0) {
      replan();
      return;
    }
    const trains = state.trains.length;
    const built = recordBuild(state, () => buildLine(state, fresh));
    if (!built.ok) {
      showToast(host.ui, strings.build.reasons[built.reason] ?? s.cantBuild, "warn");
      replan();
      return;
    }
    const train = state.trains[trains];
    host.built(fresh.path);
    frameTiles(fresh.path, true);
    reset();
    removeBar();
    showToast(host.ui, train ? s.built(train.name) : s.builtNoTrain);
    host.done();
  }

  // ---- the view -------------------------------------------------------------------------------

  /** Brings the tiles into the part of the screen the bar leaves free, zooming out if it must. */
  function frameTiles(tiles: readonly number[], always = false): void {
    const state = host.state();
    const w = state.map.width;
    const xs = tiles.map((t) => ((t % w) + 0.5) * TILE_SIZE);
    const ys = tiles.map((t) => (Math.floor(t / w) + 0.5) * TILE_SIZE);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const barTop = bar?.getBoundingClientRect().top ?? vh - 40;
    const free = { left: 90, right: vw - 90, top: 92, bottom: always ? vh - 40 : barTop - 26 };
    const cam = host.camera;
    const inView = [cam.worldToScreen(x0, y0, vw, vh), cam.worldToScreen(x1, y1, vw, vh)];
    if (
      !always &&
      inView[0]!.x >= free.left &&
      inView[0]!.y >= free.top &&
      inView[1]!.x <= free.right &&
      inView[1]!.y <= free.bottom
    )
      return;
    const fit = Math.min(
      (free.right - free.left) / Math.max(1, x1 - x0),
      (free.bottom - free.top) / Math.max(1, y1 - y0),
    );
    const zoom = Math.min(cam.zoom, fit);
    cam.zoomAt(vw / 2, vh / 2, zoom / cam.zoom, vw, vh);
    cam.x = (x0 + x1) / 2 - ((free.left + free.right) / 2 - vw / 2) / cam.zoom;
    cam.y = (y0 + y1) / 2 - ((free.top + free.bottom) / 2 - vh / 2) / cam.zoom;
  }

  // ---- marks ----------------------------------------------------------------------------------

  function marks(): LineMark[] {
    let figures = 0;
    const known = partners.slice(0, 24).map((p) => {
      const r = planned.get(keyOf(p.place));
      return { p, r: r?.ok && r.train && !r.needs ? r : undefined };
    });
    known.sort((a, b) => (b.r?.yearly.profit ?? -Infinity) - (a.r?.yearly.profit ?? -Infinity));
    return known.map(({ p, r }) => {
      const mark: LineMark = {
        key: keyOf(p.place),
        ...worldOf(p.place),
        good: r !== undefined && r.yearly.profit > 0,
      };
      if (r && figures < FIGURES) {
        figures++;
        const money = roughly(Math.abs(r.yearly.profit));
        mark.label = r.yearly.profit >= 0 ? s.markProfit(money) : s.markLoss(money);
      }
      return mark;
    });
  }

  /** Once the figures are in: if no good partner is on the screen, zoom out to the best one. */
  function showBest(): void {
    if (!from) return;
    const good = best();
    const first = good[0];
    if (!first) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const seen = good.some((at) => {
      const q = host.camera.worldToScreen(at.x, at.y, vw, vh);
      return q.x > 80 && q.x < vw - 80 && q.y > 60 && q.y < vh - 80;
    });
    if (seen) return;
    const w = host.state().map.width;
    const tile = Math.floor(first.y / TILE_SIZE) * w + Math.floor(first.x / TILE_SIZE);
    frameTiles([placeCentre(host.state(), from), tile]);
  }

  function frame(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    taken: Parameters<LineTool["frame"]>[3],
  ): void {
    if (!active) return;
    const state = host.state();
    if (from && !to && queue.length > 0) {
      const next = queue.shift() as Partner;
      planned.set(keyOf(next.place), plan(from, next.place, {}));
      if (queue.length === 0) {
        if (!drag) showBest(); // never move the map under a finger
        placeBar = true;
      }
    }
    // money came in or went out: the bar says what is short
    if (to && result?.ok) {
      const short = Math.max(0, Math.ceil(result.costs.total - state.cash));
      if (short > 0 !== shortShown > 0) replan();
    }
    if (!from) return;
    if (placeBar && !drag) {
      placeBar = false;
      chooseSide();
    }
    const stations =
      to && result?.ok
        ? result.ends.map((e) => ({
            ...worldOfTile(e.tile),
            radius: STATION_TYPE_DEFS[e.type].catchmentRadius,
          }))
        : [];
    const covered = [
      bar?.getBoundingClientRect(),
      host.ui.querySelector(".hint-card")?.getBoundingClientRect(),
    ]
      .filter((r): r is DOMRect => r !== undefined)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    covered.push(
      ...taken,
      { x: 0, y: 0, w: viewportW, h: 46 },
      { x: 0, y: 46, w: 66, h: viewportH },
    );
    hits = drawLineOverlay(
      ctx,
      host.camera,
      viewportW,
      viewportH,
      {
        from: worldOf(from),
        marks: to ? [] : marks(),
        stations,
        ...(drag?.moved ? { drag: { x: drag.x, y: drag.y } } : {}),
      },
      covered,
    );
  }

  function tap(x: number, y: number): void {
    const place = pick(x, y);
    if (!place) {
      if (!from) showToast(host.ui, s.pickFirst, "info");
      return;
    }
    if (!from) return setFrom(place);
    if (same(place, from)) {
      reset();
      return render();
    }
    setTo(place);
  }

  const handlers: BuildDragHandlers = {
    claim: (x, y) => !host.isMiniMap(x, y) && pick(x, y) !== null,
    onStart: (x, y) => {
      drag = { x, y, startX: x, startY: y, moved: false };
    },
    onMove: (x, y) => {
      if (!drag) return;
      drag.x = x;
      drag.y = y;
      if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) > DRAG_PX) {
        drag.moved = true;
        const start = pick(drag.startX, drag.startY);
        if (start) setFrom(start);
      }
    },
    onEnd: (committed) => {
      const d = drag;
      drag = null;
      if (!d || !committed) return;
      if (!d.moved) return tap(d.startX, d.startY);
      const end = pick(d.x, d.y);
      if (from && end && !same(end, from)) setTo(end);
    },
  };

  return {
    handlers,
    activate: () => {
      active = true;
      reset();
      render();
    },
    deactivate: () => {
      active = false;
      reset();
      removeBar();
    },
    tap,
    frame,
    isPlanning: () => active && to !== null,
  };
}
