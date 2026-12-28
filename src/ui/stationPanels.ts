/**
 * Station mode panels (SPEC §6.1, §6.3, PLAN Phase 5):
 * - `openStationPlacementPanel` — tapping a track tile in Station mode: type picker
 *   (Depot/Station/Terminal, live cost) plus a supplies/accepts preview, before confirming.
 * - `openStationPanel` — tapping a built station (Station or Info mode): name + rename, type +
 *   upgrade, supplies/accepts, a waiting-cargo placeholder (Phase 7 does real cargo flow).
 */
import { play } from "../audio/engine";
import { waitingInfo, type WaitingInfo } from "./waitingSplit";
import { renderRouteStation } from "./routeView";
import { CARGO, CARGO_TYPES, type CargoType } from "../data/cargo";
import {
  STATION_IMPROVEMENT_TYPES,
  STATION_IMPROVEMENTS,
  STATION_TYPES,
  STATION_TYPE_DEFS,
} from "../data/stations";
import type { StationImprovementType, StationType } from "../data/stations";
import { improvementEstimate, typeUpgradeEstimate } from "../sim/stations/estimates";
import { improvementHint, stationTypeBenefit, terminalHint } from "./stationUpgrades";
import { locomotiveById } from "../data/trains";
import {
  buildImprovement,
  buildStation,
  buildEngineShed,
  computeEngineShedPlan,
  buildWaterTower,
  computeImprovementPlan,
  computeStationBuildPlan,
  computeStationUpgradePlan,
  computeWaterTowerPlan,
  renameStation,
  upgradeStation,
  demolishStation,
  stationRefund,
} from "../sim/commands";
import { stationSupplyGrowth } from "../sim/economy/industryDynamics";
import { chainPayEstimate } from "../sim/economy/longHaulPay";
import { processorStatus } from "../sim/economy/processing";
import { stationCatchmentTiles } from "../sim/stations/placement";
import { previewStationEconomy, stationStorageCap, type StationEconomy } from "../sim/stations";
import type { Industry } from "../sim/economy/types";
import type { Station } from "../sim/stations/types";
import type { GameState } from "../sim/state";
import { calendarFromTicks } from "../sim/time";
import { SMALL_TOWN_ROAD_SINCE, STATION_STAFF, smallTownRoadLoss } from "../data/economy";
import { stationMonthlyCost } from "../sim/finance/costs";
import { missingInputs } from "../sim/trains/loading";
import { cargoChip, cargoDemandTile, missingInputNote } from "./infoPanels";
import { h } from "./h";
import type { FlowPeriod } from "../sim/stations/flow";
import { acceptorsOf } from "../sim/stations/acceptors";
import { INDUSTRIES, inputStorageCap } from "../data/industries";
import { locoArt } from "./trainArt";
import { cargoIcon, icon, type IconName } from "./icons";
import { cardList, cardRow } from "./components/cardRow";
import { emptyState } from "./components/emptyState";
import { footerButton } from "./components/footer";
import { section } from "./components/section";
import { statRow, statTile } from "./components/statTile";
import { tabs } from "./components/tabs";
import type { Tone } from "./components/tone";
import { closePanel, openPanel } from "./panel";
import { openDestinationsSheet } from "./passengerDestinations";
import { panelStrings } from "./panelStrings";
import { strings } from "./strings";
import { formatMoney, formatYearly } from "./format";
import { showToast } from "./toast";
import { recordBuild } from "../undo/undo";

const STATION_TYPE_KEY = "railroads.lastStationType";
let lastStationType: StationType | null = null;

/** The type the Station tool opens with: the last one built, else the everyday "Station" (Depot is a
 * freight-siding size — PLAYTEST-1 Bug 8). */
/** The status word of a train in a list: "Turning" while it reverses at the end of its run (Phase 53C). */
function trainStatusName(t: {
  status: keyof typeof strings.trains.statusNames;
  turning?: boolean;
}): string {
  return t.status === "loading" && t.turning
    ? strings.trains.turningName
    : strings.trains.statusNames[t.status];
}

function rememberedStationType(): StationType {
  if (lastStationType) return lastStationType;
  try {
    const stored = localStorage.getItem(STATION_TYPE_KEY);
    if (stored && (STATION_TYPES as readonly string[]).includes(stored)) {
      return stored as StationType;
    }
  } catch {
    // storage unavailable — fall through to the default
  }
  return "station";
}

function rememberStationType(type: StationType): void {
  lastStationType = type;
  try {
    localStorage.setItem(STATION_TYPE_KEY, type);
  } catch {
    // ignore: the in-memory value still applies this session
  }
}

function currentYear(state: GameState): number {
  return calendarFromTicks(state.startYear, state.ticks).year;
}

/** A supply chip (STYLE §6: "supplies ... with waiting amounts as a thin bar under each chip") —
 * the per-month rate as a cargo chip, with a thin waiting-cargo bar underneath (plus a literal
 * "N waiting" line, PLAN Phase 16 — a bar alone doesn't say *how much* is piled up) when this
 * station has some of that cargo waiting for pickup. */
function supplyChipStack(
  container: HTMLElement,
  cargo: CargoType,
  ratePerMonth: number,
  waiting?: { amount: number; cap: number },
  onTap?: () => void,
  trend?: string,
  pileFull?: string,
  split?: WaitingInfo,
): HTMLElement {
  const children: Node[] = [
    cargoChip(
      container,
      cargo,
      ratePerMonth,
      strings.station.supplyRate(CARGO[cargo].unit),
      false,
      false,
      onTap,
    ),
  ];
  if (waiting && waiting.cap > 0) {
    const pct = Math.max(0, Math.min(100, (waiting.amount / waiting.cap) * 100));
    children.push(
      h(
        "div",
        { className: "cargo-bar-track mini" },
        h("div", {
          className: "cargo-bar-fill",
          style: { width: `${pct}%`, background: CARGO[cargo].color },
        }),
      ),
    );
    if (waiting.amount > 0.5 && !split) {
      children.push(
        h(
          "span",
          { className: "cargo-waiting-label" },
          strings.station.waitingCount(String(Math.round(waiting.amount))),
        ),
      );
    }
  }
  if (split)
    children.push(
      h(
        "div",
        { className: "waiting-rows", "data-testid": "waiting-split" },
        h(
          "div",
          { className: "waiting-row waiting-line" },
          strings.station.waitingLine(split.waiting, split.nextDays),
        ),
      ),
    );
  if (split?.routes) {
    const block = renderRouteStation(split.routes);
    // The block is the way into the route list ("Where to"): all routes, and the towns no train from here calls at.
    if (onTap)
      block.append(
        h("button", { className: "dest-link", onClick: onTap }, strings.routes.listLink),
      );
    children.push(block);
  }
  if (trend) children.push(h("span", { className: "cargo-waiting-label supply-trend" }, trend));
  if (pileFull)
    children.push(
      h(
        "span",
        { className: "cargo-waiting-label pile-full", "data-testid": "pile-full" },
        pileFull,
      ),
    );
  if (onTap && !split?.routes)
    children.push(
      h("button", { className: "dest-link", onClick: onTap }, strings.station.destinations.tapHint),
    );
  return h("div", { className: "supply-chip-stack" }, ...children);
}

/** The three best passenger routes a station without a passenger train could have: towns that already have a station first. */
function previewRoutes(
  state: GameState,
  economy: StationEconomy,
  station?: Station,
): Array<{ name: string; perMonth: number; served: boolean }> {
  if (economy.passengerRoutes || !economy.passengerUnconnected) return [];
  const served = new Set<number>();
  for (const [id, eco] of state.stationEconomy)
    if (id !== station?.id && eco.passengerTownId !== undefined) served.add(eco.passengerTownId);
  return economy.passengerUnconnected
    .filter((r) => r.perMonth >= 0.5)
    .map((r) => ({
      name: state.cities[r.cityId]?.name ?? strings.fallback.place,
      perMonth: r.perMonth,
      served: served.has(r.cityId),
    }))
    .sort((a, b) => Number(b.served) - Number(a.served) || b.perMonth - a.perMonth)
    .slice(0, 3);
}

/** Supplies/Demands (STYLE §6): pictogram chips above all actions. `waitingPile`/`station`
 * (only known for an already-built station, not the placement preview) attach a thin waiting-
 * cargo bar under each matching supply chip instead of a separate "Waiting cargo" section —
 * `station` (rather than a single shared cap) is needed because PLAN Phase 16's real per-cargo
 * capacities mean each cargo's storage cap is now different (`stationStorageCap`). */
function economyBody(
  container: HTMLElement,
  economy: StationEconomy,
  waitingPile?: Partial<Record<CargoType, { amount: number }>>,
  station?: Station,
  acceptedBy?: (cargo: CargoType) => { text: string; badge?: IconName } | undefined,
  state?: GameState,
): Node[] {
  // Passengers (Phase 35): tapping the tile opens "Where passengers go".
  const passengerTap =
    state && station && (economy.passengerRoutes || economy.passengerUnconnected)
      ? () => openDestinationsSheet(container, state, station, economy)
      : undefined;
  // Phase 93: until a passenger train calls, the supply is the town's whole wish to travel, far more than any line carries.
  // Show what the best single route would send, and the routes below it.
  const preview = state ? previewRoutes(state, economy, station) : [];
  const supplyEntries = (Object.entries(economy.supply) as Array<[CargoType, number]>)
    .map(([cargo, v]): [CargoType, number] =>
      cargo === "passengers" && preview.length > 0
        ? [cargo, Math.max(...preview.map((p) => p.perMonth))]
        : [cargo, v],
    )
    .filter(([, v]) => v > 0.05);
  const previewLine =
    preview.length > 0
      ? h(
          "div",
          {
            className: "route-preview",
            "data-testid": "route-preview",
            title: strings.station.previewRoutesTitle,
          },
          icon("town", "icon-xs"),
          ...preview.map((p) =>
            h(
              "span",
              { className: p.served ? "served" : "" },
              strings.station.previewRoute(p.name, Math.round(p.perMonth)),
            ),
          ),
        )
      : null;
  const acceptEntries = (Object.entries(economy.acceptPoints) as Array<[CargoType, number]>).sort(
    (a, b) => CARGO_TYPES.indexOf(a[0]) - CARGO_TYPES.indexOf(b[0]),
  );
  const suppliedCargo = new Set(supplyEntries.map(([c]) => c));
  const extraWaiting = waitingPile
    ? CARGO_TYPES.filter((c) => !suppliedCargo.has(c) && (waitingPile[c]?.amount ?? 0) > 0.5)
    : [];

  // Phase 36: ONE short trend per raw producer's cargo ("↑ 6 %/yr"); nothing when flat.
  const trendFor = (cargo: CargoType): string | undefined => {
    const rate = state && station ? stationSupplyGrowth(state, station, cargo) : undefined;
    const pct = rate === undefined ? 0 : Math.round(rate * 100);
    if (pct === 0) return undefined;
    return pct > 0 ? strings.station.growth.up(pct) : strings.station.growth.down(-pct);
  };
  const trends = supplyEntries.map(([cargo]) => trendFor(cargo));
  // Phase 41: freight the producers made that the pile had no room for, last month.
  const pileFullFor = (cargo: CargoType): string | undefined => {
    const lost =
      state && station ? state.stationFlow.get(station.id)?.lastMonth[cargo]?.pileFullUnits : 0;
    if (!lost || lost < 0.5 || !station) return undefined;
    const bigger = stationStorageCap({ ...station, type: "terminal" }, cargo);
    return strings.station.pileFull(
      Math.round(lost),
      CARGO[cargo].unit,
      bigger > stationStorageCap(station, cargo) ? Math.round(bigger) : undefined,
    );
  };
  // Phase 40: ONE line for the long-haul chain's cargo the station supplies (ore or bars).
  const chainCargo = state
    ? supplyEntries.map(([c]) => c).find((c) => CARGO[c].chainLeg !== undefined)
    : undefined;
  const chainEstimate = state && chainCargo ? chainPayEstimate(state, chainCargo) : undefined;
  const chainLine = chainEstimate
    ? h(
        "div",
        { className: "panel-row hint", "data-testid": "chain-pay" },
        strings.station.chainPay(
          chainEstimate.sinkName,
          chainEstimate.perTon,
          formatMoney(chainEstimate.perYear),
        ),
      )
    : null;
  // Phase 78: where an industry's output is shared with another station, say how.
  const splitLines =
    state && economy.outputSplits
      ? economy.outputSplits.map((sp) => {
          const industry = state.industries[sp.industryId];
          const works = industry ? INDUSTRIES[industry.type].name : strings.fallback.place;
          const others = sp.others
            .filter((o) => o.share >= 0.005)
            .map((o) => ({
              pct: Math.round(o.share * 100),
              station: state.stations.find((x) => x.id === o.stationId)?.name ?? "?",
            }));
          return h(
            "div",
            { className: "panel-row hint", "data-testid": "output-split" },
            strings.station.outputSplit(works, Math.round(sp.share * 100), others),
          );
        })
      : [];
  // Phase 42: ONE line when buses and cars take this town's local trips.
  const roadTown =
    economy.passengerTownId !== undefined ? state?.cities[economy.passengerTownId] : undefined;
  const roadLoss =
    state && roadTown
      ? smallTownRoadLoss(roadTown.population, calendarFromTicks(state.startYear, state.ticks).year)
      : 0;
  const roadLine =
    roadLoss >= 0.005
      ? h(
          "div",
          { className: "panel-row hint", "data-testid": "road-competition" },
          strings.station.roadCompetition(Math.round(roadLoss * 100), SMALL_TOWN_ROAD_SINCE),
        )
      : null;
  const growthHint = trends.some((t) => t)
    ? h(
        "details",
        { className: "processing-details" },
        h("summary", null, strings.station.growth.details),
        h("div", { className: "panel-row hint" }, strings.station.growth.hint),
      )
    : null;

  return [
    section(
      strings.station.supplies,
      [
        supplyEntries.length > 0 || extraWaiting.length > 0
          ? h(
              "div",
              { className: "chip-row" },
              ...supplyEntries.map(([cargo, amount], i) =>
                supplyChipStack(
                  container,
                  cargo,
                  amount,
                  station
                    ? {
                        amount: waitingPile?.[cargo]?.amount ?? 0,
                        cap: stationStorageCap(station, cargo),
                      }
                    : undefined,
                  cargo === "passengers" ? passengerTap : undefined,
                  trends[i],
                  pileFullFor(cargo),
                  cargo === "passengers" && state && station
                    ? waitingInfo(state, station.id)
                    : undefined,
                ),
              ),
              ...extraWaiting.map((cargo) =>
                supplyChipStack(
                  container,
                  cargo,
                  0,
                  {
                    amount: waitingPile?.[cargo]?.amount ?? 0,
                    cap: station ? stationStorageCap(station, cargo) : 1,
                  },
                  undefined,
                  undefined,
                  undefined,
                  cargo === "passengers" && state && station
                    ? waitingInfo(state, station.id)
                    : undefined,
                ),
              ),
            )
          : emptyState(strings.station.noSupplies, "cargo"),
        ...(previewLine ? [previewLine] : []),
        ...(chainLine ? [chainLine] : []),
        ...splitLines,
        ...(roadLine ? [roadLine] : []),
        ...(growthHint ? [growthHint] : []),
      ],
      strings.station.perMonthNote,
    ),
    section(strings.station.accepts, [
      acceptEntries.length > 0
        ? h(
            "div",
            { className: "chip-row" },
            ...acceptEntries.map(([cargo, points]) =>
              cargoDemandTile(container, cargo, points, false, acceptedBy?.(cargo)),
            ),
          )
        : emptyState(strings.station.noDemands, "cargo"),
    ]),
  ];
}

/** Processor books whose "details" are open (kept across live re-renders). */
const openProcessorDetails = new Set<number>();

/** Names joined as "grain or livestock" / "iron ore and coal". */
function cargoNames(cargos: readonly CargoType[], mode: "all" | "any"): string {
  return cargos.map((c) => CARGO[c].name.toLowerCase()).join(mode === "any" ? " or " : " and ");
}

/** One block per processor (Steel Mill, Factory …) in the station's catchment, kept to a heading and ~3 short
 * lines (PLAN Phase 34): "Food plant · makes food from grain or livestock", "Last month: 40 t grain → 40 t food",
 * "Stock: 12 t grain". "Missing" only for an input no train brings; the explanation sits behind "details". */
function processingSection(state: GameState, station: Station): Node[] {
  const t = strings.station.processing;
  const seen = new Set<number>();
  const out: Node[] = [];
  const tiles = stationCatchmentTiles(
    state.map,
    station.tile,
    STATION_TYPE_DEFS[station.type].catchmentRadius,
  );
  for (const tile of tiles) {
    const id = state.map.industryId[tile] as number;
    const industry = id >= 0 ? state.industries[id] : undefined;
    if (!industry || seen.has(id)) continue;
    seen.add(id);
    const status = processorStatus(state, industry, [station.id]);
    if (!status) continue;
    const def = INDUSTRIES[industry.type];
    const inputs = Object.keys(def.consumes) as CargoType[];
    const products = Object.keys(def.produces) as CargoType[];
    const productNames = cargoNames(products, "all");
    const amount = (cargo: CargoType, n: number): string => {
      const unit = CARGO[cargo].unit;
      return `${Math.round(n)}${unit ? ` ${unit}` : ""}`;
    };
    const missingSet = new Set<CargoType>(status.needsAny ? inputs : status.missing);
    const onWaySet = new Set<CargoType>(status.onTheWay);
    const inCells: Node[] = inputs.map((cargo) => {
      const have = status.stock[cargo] ?? 0;
      const cap = inputStorageCap(def, cargo);
      const isFull = have >= cap;
      const tone = isFull ? "full" : missingSet.has(cargo) ? "missing" : "";
      return h(
        "div",
        { className: `recipe-cell recipe-in ${tone}`.trim(), "data-cargo": cargo },
        cargoIcon(cargo, "cargo-icon-lg"),
        h("span", { className: "recipe-amount" }, amount(cargo, have)),
        h(
          "span",
          { className: `recipe-gauge ${tone}`.trim() },
          h("span", {
            className: "recipe-gauge-fill",
            style: { width: `${Math.min(100, (have / cap) * 100)}%` },
          }),
        ),
        isFull
          ? h("span", { className: "recipe-tag" }, t.full)
          : missingSet.has(cargo)
            ? h("span", { className: "recipe-tag" }, icon("warning", "icon-xs"))
            : onWaySet.has(cargo)
              ? h("span", { className: "recipe-tag", title: t.onTheWay }, icon("trains", "icon-xs"))
              : h("span", { className: "recipe-tag" }),
      );
    });
    const joined: Node[] = [];
    inCells.forEach((cell, i) => {
      if (i > 0)
        joined.push(h("span", { className: "recipe-op" }, def.recipeMode === "any" ? "/" : "+"));
      joined.push(cell);
    });
    const outCells: Node[] = products.map((cargo) =>
      h(
        "div",
        { className: "recipe-cell recipe-out", "data-cargo": cargo },
        cargoIcon(cargo, "cargo-icon-lg"),
        h(
          "span",
          { className: "recipe-amount" },
          status.monthsAgo === undefined ? "–" : amount(cargo, status.madeLast[cargo] ?? 0),
        ),
        h("span", { className: "recipe-tag" }, t.perMonth),
      ),
    );
    const details = h(
      "details",
      {
        className: "processing-details",
        ...(openProcessorDetails.has(id) ? { open: true } : {}),
        onToggle: (e: Event) => {
          if ((e.currentTarget as HTMLDetailsElement).open) openProcessorDetails.add(id);
          else openProcessorDetails.delete(id);
        },
      },
      h("summary", { "aria-label": t.details }, icon("info", "icon-xs")),
      h("div", { className: "panel-row hint" }, t.note(productNames)),
    );
    out.push(
      section(def.name, [
        h(
          "div",
          { className: "recipe-row" },
          h("div", { className: "recipe-inputs" }, ...joined),
          h("span", { className: "recipe-arrow" }, "→"),
          ...outCells,
        ),
        details,
      ]),
    );
  }
  return out;
}

/** "Results here" (PLAN Phase 30B, 34): what was sent from this station (counted when loaded, with the fares
 * earned once delivered), what was delivered here, and — passengers/mail only — the unserved demand. Reads
 * `state.stationFlow`; shows the last full month, else this month, else this/last year (long loops). */
function resultsSection(state: GameState, station: Station): Node[] {
  const t = strings.station.results;
  const flow = state.stationFlow.get(station.id);
  const empty = [section(t.title, [emptyState(t.none, "coin")])];
  if (!flow) return empty;
  const candidates: Array<[FlowPeriod, string]> = [
    [flow.lastMonth, t.lastMonthNote],
    [flow.month, t.thisMonthNote],
    [flow.year, t.thisYearNote],
    [flow.lastYear, t.lastYearNote],
  ];
  const [period, note] = candidates.find(([p]) => Object.keys(p).length > 0) ?? [];
  if (!period || !note) return empty;
  let sentTotal = 0;
  let lostUnits = 0;
  const lines: Node[] = [];
  for (const cargo of CARGO_TYPES) {
    const b = period[cargo];
    if (!b) continue;
    const sent = b.sent ?? 0;
    sentTotal += sent;
    const delivered = b.delivered ?? 0;
    const people = cargo === "passengers" || cargo === "mail";
    if (people) {
      lostUnits += b.lostUnits;
    }
    const lost = people && b.lostUnits >= 0.5;
    if (sent < 0.5 && delivered < 0.5 && !lost) continue;
    const cell = (text: string, title = ""): HTMLElement =>
      h("span", { className: "flow-cell", ...(title ? { title } : {}) }, text);
    // A journey can take longer than a month, and fares are paid on arrival: loaded-but-not-yet-paid is "on arrival",
    // not "$0" (Phase 35 item 6).
    const fares = b.revenue >= 1 ? formatMoney(b.revenue) : sent >= 0.5 ? t.pending : "–";
    lines.push(
      h(
        "div",
        { className: "flow-row" },
        cargoIcon(cargo, "cargo-icon-lg"),
        h("span", { className: "flow-name" }, CARGO[cargo].name),
        cell(sent >= 0.5 ? String(Math.round(sent)) : "–"),
        cell(fares),
        delivered >= 0.5
          ? cell(
              String(Math.round(delivered)),
              t.deliveredTitle(formatMoney(b.deliveredRevenue ?? 0)),
            )
          : cell("–"),
        lost
          ? h(
              "span",
              { className: "flow-lost" },
              t.unserved(Math.round(b.lostUnits), formatMoney(b.lostRevenue)),
            )
          : null,
      ),
    );
  }
  if (lines.length === 0) return empty;
  const table = h(
    "div",
    { className: "flow-table" },
    h(
      "div",
      { className: "flow-row flow-head" },
      ...["", "", t.sentHead, t.faresHead, t.deliveredHead].map((text) => h("span", null, text)),
    ),
    ...lines,
  );
  return [
    section(t.title, [table], note),
    // Phase 90: "run more trains" only when a real part of the people did not fit (a stray few are not a full platform)
    ...(lostUnits >= 0.5 && lostUnits >= 0.1 * (sentTotal + lostUnits)
      ? [h("div", { className: "hint" }, t.unservedHint)]
      : []),
  ];
}

/** "Waiting for transfer: 40 t coal from Idrija" (PLAN Phase 18 C): the Warehouse hub's transfer
 * stock, grouped by cargo and where it was first loaded. Shown for any station that has a
 * Warehouse (with a hint when empty) or still holds transfer cargo. */
function transferSection(container: HTMLElement, state: GameState, station: Station): Node[] {
  const lots = state.stationTransfer.get(station.id) ?? [];
  const hasWarehouse = station.improvements.includes("warehouse");
  if (!hasWarehouse && lots.length === 0) return [];
  const groups = new Map<string, { cargo: CargoType; units: number; origin: string }>();
  for (const lot of lots) {
    const origin =
      state.stations.find((st) => st.id === lot.originStationId)?.name ??
      strings.station.unknownOrigin;
    const key = `${lot.cargoType}|${origin}`;
    const g = groups.get(key) ?? { cargo: lot.cargoType, units: 0, origin };
    g.units += lot.units;
    groups.set(key, g);
  }
  if (groups.size === 0) {
    return [
      section(strings.station.transferTitle, [
        emptyState(strings.station.transferEmpty, "warehouse"),
      ]),
    ];
  }
  const rows = [...groups.values()].map((g) => {
    const def = CARGO[g.cargo];
    return h(
      "div",
      { className: "panel-row transfer-row" },
      cargoChip(container, g.cargo, Math.round(g.units), def.unit ? ` ${def.unit}` : ""),
      h("span", null, strings.station.transferFrom(def.name.toLowerCase(), g.origin)),
    );
  });
  return [section(strings.station.transferTitle, rows)];
}

const TYPE_ICONS: Record<StationType, IconName> = {
  depot: "depot",
  station: "station",
  terminal: "terminal",
};

/** The station type's numbers as stat tiles (STYLE §8.2): catchment, max train length, storage per
 * cargo, upkeep per year (building + staff wages). */
function statsGrid(type: StationType, year: number): Node {
  const def = STATION_TYPE_DEFS[type];
  const side = def.catchmentRadius * 2 + 1;
  const upkeep = stationMonthlyCost(type, year);
  return statRow(
    statTile({ icon: "target", value: `${side}×${side}`, caption: strings.station.catchment }),
    statTile({
      icon: "trains",
      value: String(def.maxTrainLength),
      caption: strings.station.maxTrainLength,
    }),
    statTile({
      icon: "cargo",
      value: String(def.storagePerCargo),
      caption: strings.station.storagePerCargo,
    }),
    statTile({
      icon: "coin",
      value: formatYearly(upkeep.total),
      caption: strings.station.yearlyMaintenance,
      title: strings.station.upkeepBreakdown(
        formatYearly(upkeep.upkeep),
        STATION_STAFF[type],
        formatYearly(upkeep.staff),
      ),
    }),
  );
}

export interface StationPlacementCallbacks {
  /** Fired whenever the selected type changes (including the initial call) so the caller can
   * update the map's catchment-tint overlay. */
  onPreview: (tile: number, type: StationType, ok: boolean) => void;
  /** Fired once the panel closes, for any reason (Build succeeded, Cancel, the panel's own ✕, or
   * the Android back button) — the caller clears its catchment overlay here rather than in each
   * individual close path. */
  onClose: () => void;
}

/** The industries a station of `type` at `tile` would reach. */
function industriesInReach(state: GameState, tile: number, type: StationType): Industry[] {
  const radius = STATION_TYPE_DEFS[type].catchmentRadius;
  const ids = new Set(
    stationCatchmentTiles(state.map, tile, radius).map((t) => state.map.industryId[t] as number),
  );
  return [...ids].flatMap((id) => (id >= 0 ? (state.industries[id] ?? []) : []));
}

/** Phase 101: the works a station here would reach that need more than one input, with those nobody brings. */
function worksNotes(state: GameState, tile: number, type: StationType): Node[] {
  return industriesInReach(state, tile, type).flatMap(
    (works) => missingInputNote(works.type, missingInputs(state, works.id)) ?? [],
  );
}

/** Phase 101: the same for a track not built yet, by what stands at its two ends: "Steel Mill stops buying without iron ore" for one
 * from a coal mine to a mill. */
export function trackEndsNote(state: GameState, path: readonly number[]): HTMLElement | null {
  const ends = [path[0], path[path.length - 1]].filter((t): t is number => t !== undefined);
  const near = ends.flatMap((t) => industriesInReach(state, t, rememberedStationType()));
  for (const works of near) {
    const missing = missingInputs(state, works.id);
    const carrying = missing.find((c) =>
      near.some((i) => i !== works && INDUSTRIES[i.type].produces[c] !== undefined),
    );
    const note = missingInputNote(works.type, missing, carrying);
    if (note) return note;
  }
  return null;
}

/** Opens the "New Station" placement panel for `tile` (already validated as a legal site by the
 * caller — SPEC §6.1: straight/diagonal through-track or a dead-end, not already a station). The
 * panel is built once and updated in place as the player taps between types, rather than
 * re-opened (which would replay the slide-in transition on every tap). */
export function openStationPlacementPanel(
  container: HTMLElement,
  state: GameState,
  tile: number,
  callbacks: StationPlacementCallbacks,
): void {
  let selectedType: StationType = rememberedStationType();

  const typeButtonByType = new Map<StationType, HTMLButtonElement>();
  const typeButtons = STATION_TYPES.map((type) => {
    const def = STATION_TYPE_DEFS[type];
    // the whole price, land included: the same figure as on the Build button
    const plan = computeStationBuildPlan(state, tile, type);
    const btn = h(
      "button",
      {
        className: "station-type-btn",
        onClick: () => {
          selectedType = type;
          update();
        },
      },
      icon(TYPE_ICONS[type], "type-icon"),
      h("span", null, strings.station.types[type]),
      h("span", { className: "cost" }, formatMoney(plan.cost)),
      h(
        "span",
        { className: "type-platforms", title: strings.station.platforms(def.trainCapacity) },
        ...Array.from({ length: def.trainCapacity }, () => h("i", { className: "plat-pip" })),
        h("b", null, String(def.trainCapacity)),
      ),
    );
    typeButtonByType.set(type, btn);
    return btn;
  });

  const landEl = h("div", { className: "hint station-land", "data-testid": "station-land" });
  const statsEl = h("div", { className: "station-stats" });
  const economyEl = h("div", { className: "station-economy" });
  const buildBtn = footerButton({
    kind: "primary",
    label: strings.station.build,
    className: "panel-action-build",
  });
  const cancelBtn = footerButton({
    icon: "close",
    ariaLabel: strings.ui.close,
    className: "panel-action-cancel",
    onClick: () => closePanel(),
  });

  buildBtn.addEventListener("click", () => {
    const result = recordBuild(state, () => buildStation(state, tile, selectedType));
    if (!result.ok) {
      showToast(container, strings.build.reasons[result.reason], "warn");
      return;
    }
    play("station");
    rememberStationType(selectedType);
    closePanel();
  });

  function update(): void {
    for (const [type, btn] of typeButtonByType)
      btn.classList.toggle("active", type === selectedType);

    const year = currentYear(state);
    const plan = computeStationBuildPlan(state, tile, selectedType);
    const affordable = plan.cost <= state.cash;
    const economy = previewStationEconomy(
      state.map,
      state.cities,
      state.industries,
      state.stations,
      tile,
      selectedType,
      year,
    );

    const land = plan.land - plan.landGrant;
    landEl.textContent = land >= 1000 ? strings.station.landIncluded(formatMoney(land)) : "";
    landEl.hidden = land < 1000;
    statsEl.replaceChildren(statsGrid(selectedType, year));
    economyEl.replaceChildren(
      ...economyBody(container, economy, undefined, undefined, undefined, state),
      ...worksNotes(state, tile, selectedType),
    );
    buildBtn.replaceChildren(
      icon("hammer", "icon-sm"),
      h("span", null, `${strings.station.build} · ${formatMoney(plan.cost)}`),
    );
    buildBtn.disabled = !plan.valid || !affordable;

    callbacks.onPreview(tile, selectedType, plan.valid);
  }

  openPanel(container, {
    title: strings.station.newStationTitle,
    thumb: icon("station"),
    body: [
      h("div", { className: "station-type-picker" }, ...typeButtons),
      landEl,
      statsEl,
      economyEl,
    ],
    footer: [buildBtn, cancelBtn],
    onClose: () => callbacks.onClose(),
    live: () => {
      buildBtn.disabled =
        !computeStationBuildPlan(state, tile, selectedType).valid ||
        computeStationBuildPlan(state, tile, selectedType).cost > state.cash;
    },
  });

  update();
}

/** Phase 29 D: "Accepted by: Trieste Port (export)" — and a badge when only industries accept the cargo. */
function acceptedBySource(
  state: GameState,
  station: Station,
  cargo: CargoType,
): { text: string; badge?: IconName } | undefined {
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  const list = acceptorsOf(state.map, state.cities, state.industries, station, cargo, year);
  if (list.length === 0) return undefined;
  const s = strings.station.acceptedBy;
  const names = list.map((a) => {
    if (a.kind === "city") return s.city(state.cities[a.id]?.name ?? strings.fallback.place);
    const ind = state.industries[a.id];
    const near = (ind && nearestCityName(state, ind.y * state.map.width + ind.x)) ?? "";
    return s.industry(near, INDUSTRIES[a.type].name, a.type === "port");
  });
  const industries = list.filter((a) => a.kind === "industry");
  const onlyIndustries = industries.length === list.length;
  const first = industries[0];
  const badge: IconName | undefined =
    onlyIndustries && first?.kind === "industry"
      ? first.type === "port"
        ? "anchor"
        : "factory"
      : undefined;
  return { text: s.text(names), ...(badge ? { badge } : {}) };
}

type StationTab = "cargo" | "trains" | "build";

/** The town in the subtitle follows the name's rule: the city the name starts with, else the nearest one. */
function stationTownName(state: GameState, station: Station): string | null {
  let named: string | null = null;
  for (const city of state.cities)
    if (station.name.startsWith(city.name) && city.name.length > (named?.length ?? 0))
      named = city.name;
  return named ?? nearestCityName(state, station.tile);
}

function nearestCityName(state: GameState, tile: number): string | null {
  const width = state.map.width;
  const tx = tile % width;
  const ty = Math.floor(tile / width);
  let best: { name: string; d: number } | null = null;
  for (const city of state.cities) {
    for (const ct of city.tiles) {
      const d = Math.hypot((ct % width) - tx, Math.floor(ct / width) - ty);
      if (!best || d < best.d) best = { name: city.name, d };
    }
  }
  return best?.name ?? null;
}

const STATUS_ICONS: Record<string, { icon: IconName; tone: Tone }> = {
  moving: { icon: "play", tone: "steel" },
  loading: { icon: "cargo", tone: "brass" },
  waitingForBlock: { icon: "signal", tone: "signal" },
  waitingForStation: { icon: "signal", tone: "signal" },
  noRoute: { icon: "warning", tone: "signal" },
  stuck: { icon: "warning", tone: "signal" },
  broken: { icon: "wrench", tone: "signal" },
};

/** Trains that call here as card rows: loco side view, name, status icon + next stop. */
function trainsTab(state: GameState, station: Station, handlers?: StationPanelHandlers): Node {
  const serving = state.trains.filter((t) => t.orders.some((o) => o.stationId === station.id));
  if (serving.length === 0) return emptyState(strings.trains.none, "trains");
  const hint = terminalHint(state, station);
  const list = cardList(
    ...serving.map((t) => {
      const st = STATUS_ICONS[t.status] ?? STATUS_ICONS["moving"]!;
      const next = state.stations.find((x) => x.id === t.orders[t.currentOrderIndex]?.stationId);
      const loco = locomotiveById(t.locoModelId);
      const statusIcon = icon(st.icon, `icon-sm tone-${st.tone}`);
      return cardRow({
        className: "train-loco-btn",
        thumb: h("div", { className: "eng-thumb" }, loco ? locoArt(loco, 32) : icon("steam")),
        title: t.name,
        meta: h(
          "span",
          { className: "card-meta-inline" },
          statusIcon,
          next ? `${trainStatusName(t)} · ${next.name}` : trainStatusName(t),
        ),
        chevron: true,
        onClick: () => handlers?.onOpenTrain?.(t.id),
      });
    }),
  );
  return hint ? h("div", { className: "station-trains" }, hintLine(hint), list) : list;
}

/** A one-line advisory (icon + text) used for "Terminal recommended". */
function hintLine(text: string): HTMLElement {
  return h("div", { className: "station-hint" }, icon("warning", "icon-sm"), h("span", null, text));
}

const IMPROVEMENT_ICONS: Record<StationImprovementType, IconName> = {
  postOffice: "news",
  hotel: "hotel",
  warehouse: "warehouse",
  coldStorage: "snowflake",
  freightYard: "freightYard",
  livestockPens: "pens",
};

/** Build tab: upgrade card, improvements grid (built ones checked), water tower, engine shed, stats. */
function buildTab(
  container: HTMLElement,
  state: GameState,
  station: Station,
  render: () => void,
  handlers?: StationPanelHandlers,
): Node[] {
  const stationId = station.id;
  const out: Node[] = [];
  const nextType = STATION_TYPES[STATION_TYPES.indexOf(station.type) + 1] as
    StationType | undefined;
  const terminalAdvice = terminalHint(state, station);
  if (terminalAdvice) out.push(hintLine(terminalAdvice));
  if (nextType) {
    const plan = computeStationUpgradePlan(state, stationId, nextType);
    out.push(
      h(
        "button",
        {
          className: "station-upgrade-btn upgrade-card",
          disabled: plan.cost > state.cash,
          onClick: () => {
            const result = upgradeStation(state, stationId, nextType);
            if (!result.ok) {
              showToast(container, strings.build.reasons[result.reason], "warn");
              return;
            }
            render();
          },
        },
        icon(TYPE_ICONS[nextType], "upgrade-icon"),
        h(
          "span",
          { className: "upgrade-text" },
          h(
            "span",
            { className: "upgrade-title" },
            `${strings.station.upgradeToPrefix}${strings.station.types[nextType]}`,
          ),
          h("span", { className: "upgrade-cost" }, formatMoney(plan.cost)),
          h("span", { className: "upgrade-benefit" }, stationTypeBenefit(nextType)),
          estimateLine(typeUpgradeEstimate(state, station, nextType)),
        ),
        icon("arrowUp", "icon-sm"),
      ),
    );
  }

  /** One improvement row: icon, name, one-line benefit, optional hint, cost / check on the right. */
  const improvementRow = (opts: {
    className: string;
    icon: IconName;
    name: string;
    benefit: string;
    hint?: { text: string; helps: boolean } | undefined;
    estimate?: number | undefined;
    trailing: Node | string;
    built?: boolean;
    onClick?: () => void;
    disabled?: boolean;
  }): HTMLElement =>
    cardRow({
      className: `${opts.className}${opts.built ? " done" : ""}`,
      thumb: icon(opts.icon, opts.built ? "icon-sm tone-go" : "icon-sm tone-brass"),
      title: opts.name,
      meta: h(
        "span",
        { className: "improvement-meta" },
        h("span", null, opts.benefit),
        opts.hint
          ? h(
              "span",
              { className: `improvement-hint ${opts.hint.helps ? "helps" : "warns"}` },
              opts.hint.text,
            )
          : null,
        opts.estimate !== undefined ? estimateLine(opts.estimate) : null,
      ),
      trailing: opts.trailing,
      ...(opts.onClick ? { onClick: opts.onClick } : {}),
      ...(opts.disabled !== undefined ? { disabled: opts.disabled } : {}),
    });
  const checkMark = (): Node => icon("check", "icon-sm tone-go");

  const rows: HTMLElement[] = STATION_IMPROVEMENT_TYPES.map((type) => {
    const def = STATION_IMPROVEMENTS[type];
    const common = {
      className: "station-improvement-btn",
      icon: IMPROVEMENT_ICONS[type],
      name: strings.station.improvementNames[type],
      benefit: strings.station.improvementBenefit[type],
    };
    if (station.improvements.includes(type)) {
      return improvementRow({ ...common, built: true, trailing: checkMark() });
    }
    const plan = computeImprovementPlan(state, stationId, type);
    const notYetAvailable = def.availableYear !== undefined && !plan.valid && plan.cost === 0;
    return improvementRow({
      ...common,
      hint: improvementHint(state, station, type),
      estimate: improvementEstimate(state, station, type),
      trailing: notYetAvailable
        ? strings.station.improvementAvailableFrom(def.availableYear as number)
        : formatMoney(plan.cost),
      disabled: !plan.valid || plan.cost > state.cash,
      onClick: () => {
        const result = buildImprovement(state, stationId, type);
        if (!result.ok) {
          showToast(container, strings.build.reasons[result.reason], "warn");
          return;
        }
        render();
      },
    });
  });

  if (station.hasWaterTower) {
    rows.push(
      improvementRow({
        className: "station-water-tower-btn",
        icon: "waterTower",
        name: strings.station.waterTowerBuilt,
        benefit: strings.station.waterTowerBenefit,
        built: true,
        trailing: checkMark(),
      }),
    );
  } else {
    const waterTowerPlan = computeWaterTowerPlan(state, stationId);
    rows.push(
      improvementRow({
        className: "station-water-tower-btn",
        icon: "waterTower",
        name: strings.station.buildWaterTower,
        benefit: strings.station.waterTowerBenefit,
        trailing: formatMoney(waterTowerPlan.cost),
        disabled: waterTowerPlan.cost > state.cash,
        onClick: () => {
          const result = buildWaterTower(state, stationId);
          if (!result.ok) {
            showToast(container, strings.build.reasons[result.reason], "warn");
            return;
          }
          render();
        },
      }),
    );
  }
  if (station.hasEngineShed) {
    rows.push(
      improvementRow({
        className: "station-engine-shed-row",
        icon: "shed",
        name: strings.station.engineShedBuilt,
        benefit: strings.station.engineShedBenefit,
        built: true,
        trailing: checkMark(),
      }),
    );
  } else {
    const shedPlan = computeEngineShedPlan(state, stationId);
    rows.push(
      improvementRow({
        className: "station-engine-shed-row",
        icon: "shed",
        name: strings.station.buildEngineShed,
        benefit: strings.station.engineShedBenefit,
        trailing: formatMoney(shedPlan.cost),
        disabled: shedPlan.cost > state.cash,
        onClick: () => {
          const result = buildEngineShed(state, stationId);
          if (!result.ok) {
            showToast(container, strings.build.reasons[result.reason], "warn");
            return;
          }
          render();
        },
      }),
    );
  }
  out.push(section(strings.station.improvements, [cardList(...rows)]));
  out.push(
    section(strings.ui.stats, [
      statsGrid(station.type, calendarFromTicks(state.startYear, state.ticks).year),
    ]),
  );
  out.push(demolishButton(container, state, station, render, handlers));
  return out;
}

/** "≈ +$X/yr at current traffic" (an estimate from this station's own revenue), or nothing. */
function estimateLine(gain: number | undefined): HTMLElement | null {
  return gain === undefined
    ? null
    : h(
        "span",
        { className: "upgrade-estimate improvement-hint helps", "data-testid": "upgrade-estimate" },
        strings.station.estimate(formatMoney(Math.round(gain / 100) * 100)),
      );
}

/** Station whose Demolish button has been tapped once (two-tap confirm: demolishing is irreversible). */
let demolishArmed: number | null = null;

function demolishButton(
  container: HTMLElement,
  state: GameState,
  station: Station,
  render: () => void,
  handlers?: StationPanelHandlers,
): Node {
  const refund = formatMoney(stationRefund(state, station));
  const users = state.trains.filter((t) => t.orders.some((o) => o.stationId === station.id)).length;
  const armed = demolishArmed === station.id;
  const p = strings.station.demolish;
  const btn = footerButton({
    icon: "trash",
    label: armed ? p.confirm(refund) : p.label(refund),
    kind: "danger",
    className: "station-demolish-btn btn-danger",
    onClick: () => {
      if (!armed) {
        demolishArmed = station.id;
        window.setTimeout(() => {
          if (demolishArmed === station.id) {
            demolishArmed = null;
            if (btn.isConnected) render();
          }
        }, 4000);
        render();
        return;
      }
      demolishArmed = null;
      const result = demolishStation(state, station.id);
      if (!result.ok) {
        showToast(container, strings.build.reasons[result.reason], "warn");
        render();
        return;
      }
      closePanel();
      handlers?.onDemolished?.(station.tile);
    },
  });
  return h(
    "div",
    { className: "station-demolish" },
    users > 0 ? h("p", { className: "station-demolish-note" }, p.note(users)) : null,
    btn,
  );
}

export interface StationPanelHandlers {
  /** Fired when the player taps "Buy train" — only shown when the station has an Engine Shed. */
  onBuyTrain: () => void;
  /** Fired when the player taps a train in the panel's Trains list (STYLE §6). */
  onOpenTrain: (trainId: number) => void;
  /** Fired after the station was demolished from the Build tab (the map redraws its tile). */
  onDemolished?: (tile: number) => void;
}

/** Opens the management panel for an already-built station (Station or Info mode tap). The name
 * appears once, as the panel title — STYLE §3's usual plain-text title, plus a small pencil-icon
 * button that swaps it for an inline edit field (Enter/blur commits, Escape cancels). */
export function openStationPanel(
  container: HTMLElement,
  state: GameState,
  stationId: number,
  handlers?: StationPanelHandlers,
  initialTab: StationTab = "cargo",
): void {
  let editingName = false;
  let tab: StationTab = initialTab;

  const render = (): void => {
    const station = state.stations.find((s) => s.id === stationId);
    if (!station) return;
    const economy = state.stationEconomy.get(stationId);

    const titleNode = editingName
      ? h(
          "div",
          { className: "station-title-row" },
          h("input", {
            className: "station-name-input",
            type: "text",
            value: station.name,
            "aria-label": strings.station.rename,
            onKeydown: (e: KeyboardEvent) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              else if (e.key === "Escape") {
                editingName = false;
                render();
              }
            },
            onBlur: (e: Event) => {
              const input = e.target as HTMLInputElement;
              if (input.value !== station.name) {
                const result = renameStation(state, stationId, input.value);
                if (!result.ok) showToast(container, strings.build.reasons[result.reason], "warn");
              }
              editingName = false;
              render();
            },
          }),
        )
      : h(
          "div",
          { className: "station-title-row" },
          h("span", { className: "station-title-text" }, station.name),
          h(
            "button",
            {
              className: "station-title-edit-btn",
              "aria-label": strings.station.rename,
              onClick: () => {
                editingName = true;
                render();
              },
            },
            icon("edit", "icon-sm"),
          ),
        );

    const body: Node[] = [];

    if (tab === "cargo") {
      body.push(...processingSection(state, station));
      if (economy) {
        const pile = state.stationCargo.get(stationId);
        body.push(
          ...economyBody(
            container,
            economy,
            pile,
            station,
            (cargo) => acceptedBySource(state, station, cargo),
            state,
          ),
        );
      }
      body.push(...transferSection(container, state, station));
      body.push(...resultsSection(state, station));
    } else if (tab === "trains") {
      body.push(trainsTab(state, station, handlers));
    } else {
      body.push(...buildTab(container, state, station, render, handlers));
    }

    const footer: Node[] = [];
    if (handlers && !station.passingLoop) {
      if (station.hasEngineShed) {
        footer.push(
          footerButton({
            kind: "primary",
            icon: "trains",
            label: strings.trains.buyTitle,
            className: "station-buy-train-btn",
            onClick: () => handlers.onBuyTrain(),
          }),
        );
      } else {
        // no shed: the footer builds it right here, then offers Buy train
        const cost = computeEngineShedPlan(state, stationId).cost;
        footer.push(
          footerButton({
            // one shed serves a whole network: only the first is what to do next
            kind: state.stations.some((s) => s.hasEngineShed) ? "secondary" : "primary",
            icon: "shed",
            label: panelStrings.buildShed(formatMoney(cost)),
            className: "station-build-shed-btn",
            disabled: cost > state.cash,
            onClick: () => {
              const result = buildEngineShed(state, stationId);
              if (!result.ok) {
                showToast(container, strings.build.reasons[result.reason], "warn");
                return;
              }
              render();
            },
          }),
        );
      }
    }

    const nearestCity = stationTownName(state, station);
    const subtitle = `${strings.station.types[station.type]}${nearestCity ? ` · ${nearestCity}` : ""}`;
    const tabRow = tabs(
      [
        { id: "cargo", label: strings.station.tabs.cargo, icon: "cargo" },
        { id: "trains", label: strings.station.tabs.trains, icon: "trains" },
        { id: "build", label: strings.station.tabs.build, icon: "hammer" },
      ] as const,
      tab,
      (id) => {
        tab = id;
        render();
      },
    );

    openPanel(container, {
      title: titleNode,
      subtitle,
      thumb: icon(TYPE_ICONS[station.type]),
      tabs: tabRow,
      body,
      footer,
      key: `station:${stationId}:${tab}`,
      live: render,
    });
    if (editingName) {
      const input = container.querySelector<HTMLInputElement>(".station-name-input");
      input?.focus();
      input?.select();
    }
  };

  render();
}
