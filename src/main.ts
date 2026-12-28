import { getPickMarks } from "./ui/pickMarks";
import { GameLoop, type GameSpeed } from "./render/loop";
import { carCapacity } from "./sim/trains/capacity";
import { routesAt } from "./sim/track/routes";
import { FpsCounter } from "./render/fps";
import { Camera, MIN_ZOOM, TILE_SIZE } from "./render/camera";
import { TerrainRenderer } from "./render/terrain";
import { TrackRenderer } from "./render/track";
import { drawBuildPreview, type BuildMode, type GhostPreview } from "./render/buildPreview";
import { drawCityLabels, cityWorldCenter } from "./render/labels";
import { refreshSafeInsets } from "./render/safeInsets";
import {
  drawStations,
  drawPickHighlights,
  drawStationLabels,
  stationFootprintCityTiles,
  stationWorldOf,
} from "./render/stations";
import { drawStationSupplyBubbles, stationLabelAnchor } from "./render/stationSupplyBubbles";
import { drawStationCatchment, type StationCatchmentPreview } from "./render/stationPreview";
import { consistLengthTiles, drawTrains, layoutConsist } from "./render/trains";
import { startBreakdown } from "./sim/trains/breakdown";
import { drawRepairCrews } from "./render/repairCrews";
import { emitIndustrySmoke } from "./render/industrySmoke";
import {
  addFloatingLabel,
  drawDeliveryLabels,
  isLabelExpired,
  type FloatingLabel,
} from "./render/deliveryLabels";
import {
  drawCatchmentsOverlay,
  drawCargoHeatmapOverlay,
  drawTrackTypeOverlay,
  drawTrainProfitOverlay,
} from "./render/overlays";
import { drawMapEdge, drawSeaBackdrop } from "./render/mapEdge";
import { MiniMapRenderer } from "./render/minimap";
import { drawZoomMarkers } from "./render/zoomMarkers";
import type { ReservedScreenRect } from "./render/reservedRects";
import { CameraInput, type BuildDragHandlers } from "./ui/cameraInput";
import { createDebugControls } from "./ui/debugControls";
import { createTopBar } from "./ui/topBar";
import { nextStuck, stuckTrains } from "./ui/stuckTrains";
import {
  createFloatingPill,
  createToolbar,
  createQuickBuildToggle,
  type ToolId,
} from "./ui/toolbar";
import { openCityPanel, openIndustryPanel, stationsServingList } from "./ui/infoPanels";
import { closeChooser, showChooser } from "./ui/chooser";
import { openScenarioStart } from "./ui/scenarioStart";
import { drawGoalMarkers } from "./render/goalMarkers";
import {
  resolveInfoPick,
  resolveStationPick,
  stationTouchRadius,
  type PickCandidate,
  type PickOutcome,
} from "./ui/picking";
import { openStationPanel, openStationPlacementPanel, trackEndsNote } from "./ui/stationPanels";
import { missingInputs } from "./sim/trains/loading";
import { closePanel } from "./ui/panel";
import { initBackButton } from "./ui/backButton";
import { showToast } from "./ui/toast";
import { recordBuild, undoable, undoLast } from "./undo/undo";
import { networkCentre } from "./sim/stations/cluster";
import { strings } from "./ui/strings";
import {
  defaultOverlayState,
  openMenuPanel,
  type OverlayState,
  type OverlayToggle,
} from "./ui/menuPanel";
import {
  confirmBarTop,
  createUndoButton,
  hideConfirmBar,
  isConfirmBarOpen,
  hideDragCostLabel,
  showConfirmBar,
  showDragCostLabel,
} from "./ui/buildHud";
import {
  createGameState,
  type GameState,
  type NewGameOptions,
  type RandomNewGameOptions,
} from "./sim/state";
import {
  buildImprovement,
  buildStation,
  buildTrack,
  setNodeRoute,
  bulldoze,
  buyTrain,
  civicInvestment,
  computeBuildPlan,
  computeBulldozePlan,
  computeElectrifyPlan,
  computeUpgradePlan,
  electrifyTrack,
  refreshStationEconomy,
  removeStation,
  repayLoan,
  sellTrain,
  setOrders,
  stationRefund,
  stationRemovalBlocker,
  takeLoan,
  relayTrack,
  rebuildBridge,
  computeRebuildBridgePlan,
  type RebuildBridgePlan,
  overhaulLocomotive,
  computeOverhaulCommandPlan,
  upgradeTrack,
  type BuildPlan,
  type BulldozePlan,
  type ElectrifyPlan,
  type UpgradePlan,
} from "./sim/commands";
import { suggestLegalConnection } from "./sim/trackSuggest";
import { buildTrackWithStations, stationsForTrack } from "./sim/linePlan";
import { createLineTool } from "./ui/lineTool";
import { lineStrings } from "./ui/lineStrings";
import { INDUSTRIES, type IndustryType } from "./data/industries";
import type { City } from "./sim/economy/types";
import { findBuildPath } from "./sim/track/pathfind";
import { landPrices } from "./sim/economy/land";
import { creditTerms, type CreditTerms } from "./sim/finance/credit";
import { netWorth } from "./sim/finance/ledger";
import { directionIndex } from "./sim/track/graph";
import { spanTilesBetween, validBridgeTypes } from "./sim/track/cost";
import { tunnelOption, type TunnelOption } from "./sim/track/tunnelPlan";
import { insideTunnel } from "./sim/track/tunnels";
import { tunnelStrings } from "./ui/tunnelStrings";
import { findStationBends } from "./sim/track/layout";
import { canPlaceStationAt, stationAtTile, stationCatchmentTiles } from "./sim/stations";
import { getStationFlow as getStationFlowOf, type StationFlow } from "./sim/stations/flow";
import { wornEdges } from "./sim/track/condition";
import { washOut, type Washout } from "./sim/track/washout";
import { terrainId } from "./sim/map/terrain";
import { inBounds, tileIndex } from "./sim/map/grid";
import { calendarFromTicks, isMonthBoundary, isYearBoundary } from "./sim/time";
import type { MapSizeName, Roughness, WaterLevel } from "./data/mapGen";
import { emptyLedgerPeriod, type Difficulty } from "./data/finance";
import type { RegionId } from "./sim/regions";
import type { BridgeType } from "./data/track";
import { STATION_TYPE_DEFS, type StationImprovementType, type StationType } from "./data/stations";
import { CARGO, type CargoType } from "./data/cargo";
import type { DeliveryEvent } from "./sim/state";
import { advanceOneHour } from "./sim/tick";
import type { Train, TrainOrder } from "./sim/trains/types";
import type { Station } from "./sim/stations/types";
import { debugTriggerCrash, installErrorBoundary } from "./ui/errorBoundary";
import { dismissHeadlines, isHeadline, showRivalHeadline } from "./ui/rivalHeadline";
import { createRivalButton, openRivalPanel } from "./ui/rivalPanel";
import { drawRivalTrack, drawRivalTrains, rivalTargets } from "./render/rival";
import { rivalColors } from "./render/palette";
import type { RivalId } from "./data/rival";
import { announceNewEngine, dismissNewEngineCard } from "./ui/newEngineCard";
import { closeSheet } from "./ui/sheet";
import { openRosterSheet } from "./ui/roster";
import {
  openBuyTrainPanel,
  openTrainListPanel,
  openTrainPanel,
  setStationPickHooks,
} from "./ui/trainPanels";
import { createTrainListButton } from "./ui/toolbar";
import { frameInto, frameNearest, inArea } from "./ui/framing";
import { linePartners } from "./sim/linePlan";
import { ELECTRIFICATION_ERA } from "./data/track";
import { hudStrings } from "./ui/hudStrings";
import { h } from "./ui/h";
import { safeInsets } from "./render/safeInsets";
import {
  createNewsButton,
  formatNewsItem,
  newsFocusTile,
  newsToastKind,
  openNewsPanel,
} from "./ui/newsPanel";
import { openHelpPanel } from "./ui/helpPanel";
import { createSignalsTool } from "./ui/signalsPanel";
import { drawFlyovers, drawSignalBoxes, drawSignals, drawWaitMarks } from "./render/signals";
import type { WaitMark } from "./render/signals";
import { bottlenecks, setWorks } from "./sim/works/works";
import { interlockingAt, interlockingRefund, removeInterlocking } from "./sim/works/interlocking";
import { WORKS_JAM_HOURS } from "./data/works";
import { worksStrings } from "./ui/worksStrings";
import { openFinancePanel } from "./ui/financePanel";
import { monthlyTrend } from "./sim/finance/report";
import { eventTargets } from "./ui/townEventStrings";
import { openBoardPanel } from "./ui/boardPanel";
import { clearYearReportBadge, setYearReportBadge, syncBoardBadge } from "./ui/yearReportBadge";
import { createGoalsButton, openGoalCelebration, openGoalsPanel } from "./ui/goalsPanel";
import { createContractsButton, openContractsPanel } from "./ui/contractsPanel";
import { isPanelOpen } from "./ui/panel";
import { formatMoney } from "./ui/format";
import { devicePixelRatioNow } from "./render/pixelSnap";
import { openTitleScreen } from "./ui/titleScreen";
import { autosave, exportSaveJson, latestSaveSlot, loadSlot, OldMapScaleError } from "./save";
import { migrateSaveFile } from "./save/migrate";
import { deserializeGameState } from "./save/serialize";
import { createStatusBanner } from "./ui/statusBanner";
import { openGameOver } from "./ui/gameOver";
import { openScenarioEnd } from "./ui/scenarioEnd";
import { createFrontPages } from "./ui/frontPage";
import { openCharterEnd } from "./ui/charterUi";
import { story } from "./ui/storyStrings";
import { closeCharter, charterStanding, charterYearsLeft } from "./sim/charter";
import { recordCharterStars } from "./save/profile";
import { openHistoryScreen } from "./ui/historyScreen";
import { openAchievementsScreen } from "./ui/achievementsScreen";
import { achievementName } from "./ui/historyStrings";
import { recordAchievement, recordScenarioStars, todayIso } from "./save/profile";
import { scenarioDefOf, scenarioTargets } from "./sim/scenario";
import { scenarioById, scenarioNewGameOptions } from "./data/scenarios";
import { setStaleReservationReporter } from "./sim/trains";
import { App } from "@capacitor/app";
import { loadSettings, saveSettings, type Settings } from "./ui/settings";
import { renderSettingsScreen } from "./ui/settingsScreen";
import { renderSaveLoadScreen } from "./ui/saveLoadScreen";
import { drawGridOverlay } from "./render/overlays";
import { showFirstGameHints, showHintCard } from "./ui/hints";
import { finishIntro, startIntro, withIntro } from "./ui/intro";
import { audioState, initAudio, play, setSoundLevel } from "./audio/engine";
import { coinSound, newsSound } from "./audio/eventSounds";
import { updateMapSounds } from "./audio/mapSounds";
import { initMusic, musicState, setMusicLevel } from "./audio/music/player";

const RIVER_ID = terrainId("river");
const WATER_ID = terrainId("water");

const DEBUG = new URLSearchParams(window.location.search).has("debug");
/** `?debug=1&debugHud=0` keeps `window.__game` but hides the fps line and dev controls (store screenshots). */
const DEBUG_HUD = DEBUG && new URLSearchParams(window.location.search).get("debugHud") !== "0";
if (DEBUG) setStaleReservationReporter((message) => console.warn(`[stale reservation] ${message}`));

const DEFAULT_NEW_GAME: NewGameOptions = {
  seed: 12345,
  size: "medium",
  waterLevel: "normal",
  roughness: "normal",
};

interface DragState {
  mode: BuildMode;
  path: number[];
  /** Last tile the path was extended to, so onMove can skip recomputing A* for sub-tile jitter. */
  lastGoalTile: number;
  bridgeOverride: BridgeType | null;
  plan: BuildPlan | UpgradePlan | ElectrifyPlan | BulldozePlan;
  cost: number;
  ok: boolean;
  /** Phase 114: the tunnel version of the line, the line as drawn, and which of the two is chosen. */
  tunnel?: { option: TunnelOption; drawn: number[]; through: boolean };
  /** Set when the drag broke a build rule and the path is the proposed smallest legal connection (Phase 33). */
  suggested?: boolean;
}

function main(): void {
  startIntro(DEBUG);
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  if (!canvas) throw new Error("missing #game-canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas context unavailable");
  const uiRoot = document.getElementById("ui");
  if (!uiRoot) throw new Error("missing #ui");
  const ui: HTMLElement = uiRoot;

  const dpr = devicePixelRatioNow();
  function resize(): void {
    const canvasEl = canvas as HTMLCanvasElement;
    canvasEl.width = Math.round(window.innerWidth * dpr);
    canvasEl.height = Math.round(window.innerHeight * dpr);
    refreshSafeInsets();
  }
  resize();
  window.addEventListener("resize", resize);

  let currentOptions: NewGameOptions = DEFAULT_NEW_GAME;
  let state: GameState = createGameState(currentOptions);
  if (!state.works) setWorks(state, {}); // Phase 114: count where trains wait
  // Installed as early as possible so it covers everything below too — an uncaught exception
  // during map generation or the very first render is exactly the kind of thing a player should
  // see a recovery dialog for, not a silently frozen title screen.
  installErrorBoundary(ui, () => state);
  const camera = new Camera(state.map.width, state.map.height);
  const terrainRenderer = new TerrainRenderer(state.map, state.cities, state.industries);
  const trackRenderer = new TrackRenderer(state.map.width, state.map.height, state.trackGraph);
  const miniMapRenderer = new MiniMapRenderer(state.map);
  let lastMapContentVersion = state.mapContentVersion;
  /** Station tiles (PLAN Phase 16.1) — a double edge never tapers, and no fillet arc is drawn,
   * through one of these (see `track.ts`/`trains.ts`). Recomputed whenever a station is built
   * (the only way this set changes — there's no bulldoze-station command) and handed to both the
   * cached track renderer (which needs to bust its chunk cache on a change) and the per-frame
   * station/train renderers. */
  let stationTiles: ReadonlySet<number> = new Set();
  function refreshStationTiles(): void {
    stationTiles = new Set(state.stations.map((s) => s.tile));
    trackRenderer.setStations(stationTiles);
  }
  const cameraInput = new CameraInput(canvas, camera, () => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));

  let currentTool: ToolId = "info";
  let quickBuild = false;
  let settings: Settings = loadSettings();
  let overlayState: OverlayState = defaultOverlayState();
  let dragState: DragState | null = null;
  let lastStuckTrainId: number | null = null;
  let ghost: GhostPreview | null = null;
  let stationPreview: StationCatchmentPreview | null = null;
  let stationPlacementOpen = false;
  /** Set while the Buy Train dialog's orders editor is "tap a station to add it" mode is active —
   * intercepts the next station tap instead of opening that station's own panel. */
  let stationPickHandler: ((stationId: number) => void) | null = null;
  /** Floating `+$` delivery labels (SPEC §8.1) — drained from `state.pendingDeliveries` each tick,
   * pruned once their real-time animation finishes. */
  let floatingLabels: FloatingLabel[] = [];

  const queueDeliveryLabel = (delivery: DeliveryEvent, now: number): void => {
    const station = state.stations.find((s) => s.id === delivery.stationId);
    if (!station) return;
    // PLAN Phase 16: "+$1.2k · 28 passengers" — names what got delivered, not just the payout,
    // so a floating label alone answers "how many units was that?" (SPEC §8.1's floating label
    // didn't say, which was part of the units-confusion the Phase 16 play-test flagged).
    const def = CARGO[delivery.cargoType];
    const units = delivery.units;
    // under half a unit would read "0 passengers"
    const countText =
      units !== undefined && Math.round(units) > 0
        ? `${Math.round(units)} ${def.unitsNoun}`
        : undefined;
    addFloatingLabel(
      floatingLabels,
      {
        stationTile: station.tile,
        text: delivery.transferred
          ? `${strings.trains.transferred}${countText ? ` · ${countText}` : ""}`
          : countText
            ? `+${formatMoney(delivery.revenue)} · ${countText}`
            : `+${formatMoney(delivery.revenue)}`,
        color: def.color,
        startMs: now,
        ...(delivery.transferred ? {} : { revenue: delivery.revenue, deliveries: 1 }),
      },
      formatMoney,
      strings.trains.deliveriesMerged,
      loop.getSpeed() >= 4,
    );
  };

  function currentYear(): number {
    return calendarFromTicks(state.startYear, state.ticks).year;
  }

  function screenToTile(canvasX: number, canvasY: number): number | null {
    const world = camera.screenToWorld(canvasX, canvasY, window.innerWidth, window.innerHeight);
    const tx = Math.floor(world.x / TILE_SIZE);
    const ty = Math.floor(world.y / TILE_SIZE);
    if (!inBounds(state.map, tx, ty)) return null;
    return tileIndex(state.map, tx, ty);
  }

  function invalidateAlongPath(path: readonly number[]): void {
    const touched = [...path];
    for (let i = 0; i < path.length - 1; i++) {
      touched.push(...spanTilesBetween(state.map, path[i] as number, path[i + 1] as number));
    }
    trackRenderer.invalidateTiles(touched);
  }

  /** Common wiring for "the live GameState object changed out from under every renderer/input
   * handler" — a brand-new random/region map (`regenerate`) and a loaded save (`loadGame`) both
   * need every one of these resets, so a save/load bug can't silently diverge from a New Game one. */
  let gameOverEl: HTMLElement | null = null;
  /** Speed the player had when a dialog paused the game (Phase 73): closing the dialog resumes it. */
  let speedBeforeDialog: GameSpeed = 1;
  /** While a new game waits for its first train: how many trains it began with. Null once the clock has been started. */
  let startsWithTrains: number | null = null;
  function startClockWithFirstTrain(): void {
    if (startsWithTrains === null) return;
    if (!state.trains.slice(startsWithTrains).some((t) => t.orders.length >= 2)) return;
    startsWithTrains = null;
    if (loop.getSpeed() === 0) loop.setSpeed(1);
  }
  function pauseForDialog(): void {
    const s = loop.getSpeed();
    if (s !== 0) speedBeforeDialog = s;
    loop.setSpeed(0);
  }
  function resumeAfterDialog(): void {
    if (loop.getSpeed() === 0) loop.setSpeed(speedBeforeDialog);
  }

  /** Bankruptcy (Phase 39): stop the clock and show the game-over card once per game. */
  function showGameOverOnce(): void {
    if (gameOverEl || !state.finance.bankrupt) return;
    // A scenario that is still running or already lost shows its own card (within a day of the bankruptcy).
    if (state.scenario && state.scenario.status !== "won") return;
    pauseForDialog();
    gameOverEl = openGameOver(ui, state, {
      onHistory: () => openHistoryScreen(ui, state),
      onLoadLast: () => {
        void latestSaveSlot().then(async (slot) => {
          const loaded = slot ? await loadSlot(slot.slotId) : null;
          if (loaded && !loaded.finance.bankrupt) loadGame(loaded);
          else window.alert(strings.gameOver.noSave);
        });
      },
      onNewGame: () => {
        gameOverEl?.remove();
        openTitleScreen(ui, {
          onStart: (options) => regenerate(options),
          onLoad: (loaded) => loadGame(loaded),
        });
      },
    });
  }

  let scenarioEndShown = false;
  /** Achievements already announced in this game (a loaded game starts with its own, announced silently). */
  let seenAchievements = new Set<string>();

  /** A new achievement (Phase 46): a one-line toast, and the profile remembers it across games. */
  function announceAchievements(): void {
    const fresh: string[] = [];
    for (const id of Object.keys(state.history.achievements)) {
      if (seenAchievements.has(id)) continue;
      seenAchievements.add(id);
      recordAchievement(id, todayIso());
      fresh.push(id);
    }
    if (fresh.length === 0) return;
    // One toast for the batch, so a burst of unlocks never stacks over the map.
    play("fanfare", { volume: 0.6 });
    const first = strings.achievements.toast(achievementName(fresh[0] as string));
    showToast(ui, fresh.length > 1 ? strings.achievements.more(first, fresh.length - 1) : first);
  }

  /** Scenario result (Phase 46): stop the clock and show the win/lose card once per game. */
  function showScenarioEndOnce(): void {
    const run = state.scenario;
    if (scenarioEndShown || !run || run.status === "active") return;
    scenarioEndShown = true;
    pauseForDialog();
    const newBest = run.status === "won" && recordScenarioStars(run.id, run.stars);
    const def = scenarioDefOf(state);
    const card = openScenarioEnd(ui, state, {
      newBest,
      onHistory: () => openHistoryScreen(ui, state),
      onRetry: () => {
        card?.remove();
        if (def) regenerate(scenarioNewGameOptions(def));
      },
      onScenarios: () => {
        card?.remove();
        openTitleScreen(
          ui,
          { onStart: (options) => regenerate(options), onLoad: (loaded) => loadGame(loaded) },
          "scenarios",
        );
      },
      onKeepPlaying: () => {
        card?.remove();
        resumeAfterDialog();
      },
    });
  }

  /** Phase 114: front pages (src/ui/frontPage.ts). Debug pages have them only when asked (`frontPages=1`), so scripted
   * games are never stopped by one. */
  const frontPagesOn = (): boolean =>
    loadSettings().frontPages &&
    (!DEBUG || new URLSearchParams(window.location.search).get("frontPages") === "1");
  /** Fingers on the screen. A first finger starts over: an element removed mid-touch never reports its release. */
  const pointersDown = new Set<number>();
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.isPrimary) pointersDown.clear();
      pointersDown.add(e.pointerId);
    },
    true,
  );
  for (const type of ["pointerup", "pointercancel"] as const)
    window.addEventListener(type, (e) => pointersDown.delete(e.pointerId), true);
  const frontPages = createFrontPages(ui, {
    state: () => state,
    enabled: frontPagesOn,
    busy: () =>
      pointersDown.size > 0 ||
      isPanelOpen() ||
      dragState !== null ||
      stationPickHandler !== null ||
      stationPlacementOpen ||
      isConfirmBarOpen() ||
      document.querySelector(
        ".sheet, .overlay-screen, .modal-scrim, .game-over, .new-engine-scrim, .chooser, .hint-card, " +
          ".title-screen, .rule-picker-scrim, #intro:not(.intro-gone)",
      ) !== null,
    getSpeed: () => loop.getSpeed(),
    setSpeed: (speed) => loop.setSpeed(speed as GameSpeed),
  });

  /** Phase 114: the Charter's closing page, once, when the fifteenth year is over. */
  let charterEnd: HTMLElement | null = null;
  function showCharterEndOnce(): void {
    const result = state.charter?.result;
    if (charterEnd || !result || result.seen || dragState || pointersDown.size > 0) return;
    closePanel(true);
    closeSheet();
    frontPages.reset();
    pauseForDialog();
    recordCharterStars(state.regionId ?? "random", result.stars);
    play("fanfare");
    const done = (): void => {
      closeCharter(state);
      charterEnd?.remove();
      charterEnd = null;
    };
    charterEnd = openCharterEnd(ui, state, {
      onPlayOn: () => {
        done();
        resumeAfterDialog();
      },
      onNewGame: () => {
        done();
        openMainMenu();
      },
    });
  }

  function applyState(newState: GameState): void {
    state = newState;
    scenarioEndShown = false;
    frontPages.reset();
    charterEnd?.remove();
    charterEnd = null;
    seenAchievements = new Set(Object.keys(state.history.achievements));
    for (const id of seenAchievements) recordAchievement(id, todayIso());
    camera.setMapSize(state.map.width, state.map.height);
    terrainRenderer.setMap(state.map, state.cities, state.industries);
    trackRenderer.setMap(state.map.width, state.map.height, state.trackGraph);
    refreshStationTiles();
    miniMapRenderer.setMap(state.map);
    lastMapContentVersion = state.mapContentVersion;
    dragState = null;
    ghost = null;
    stationPickHandler = null;
    floatingLabels = [];
    hideConfirmBar();
    hideDragCostLabel();
    // A new world invalidates whatever was open about the old one (Bug 10: panels, sheets, cards).
    closePanel(true);
    closeSheet();
    dismissNewEngineCard();
    dismissHeadlines();
    rivalButton.refresh(state);
    clearYearReportBadge();
    syncBoardBadge(state);
    gameOverEl?.remove();
    gameOverEl = null;
    lastStuckTrainId = null;
    newsButton.refreshBadge(state);
    if (!state.works) setWorks(state, {});
    marksKey = "";
    setTool("info");
  }

  /** Phase 85: new maps and loaded saves run behind the intro overlay when slow (never under `?debug=1`, whose e2e
   * tests call these synchronously). */
  function regenerate(options: NewGameOptions): void {
    if (DEBUG) regenerateNow(options);
    else withIntro(strings.intro.buildingMap, () => regenerateNow(options));
  }

  function regenerateNow(options: NewGameOptions): void {
    currentOptions = options;
    applyState(createGameState(options));
    if (!DEBUG) {
      // Phase 72: a new game opened on empty countryside while the first tip says "lay a line"; start on the biggest
      // town that exists in the start year. (Debug pages keep the old framing: their e2e shots depend on it.)
      const year = currentYear();
      let biggest: (typeof state.cities)[number] | undefined;
      for (const c of state.cities) {
        if (c.foundingYear !== undefined && c.foundingYear > year) continue;
        if (!biggest || c.population > biggest.population) biggest = c;
      }
      const targets = scenarioTargets(state);
      if (targets.length > 0) frameTiles(targets);
      else if (biggest && !frameFirstPair(biggest))
        focusTile({ x: biggest.anchorX, y: biggest.anchorY });
      // A scenario first says what it wants; the tips follow.
      if (state.scenario) openScenarioStart(ui, state, () => showFirstGameHints(ui, state));
      else showFirstGameHints(ui, state);
      // The clock waits while the player reads the tips and lays the first line (scenarios have a deadline); it starts
      // with the first train that has a route, or when the player picks a speed.
      loop.setSpeed(0);
      startsWithTrains = state.trains.length;
    }
  }

  /** The first view: the biggest town and the best town to join it to (the Line tool's own first choice), clear of the
   * toolbar, the round buttons and the tip card. False when no partner fits on one screen. */
  function frameFirstPair(town: (typeof state.cities)[number]): boolean {
    const inset = safeInsets();
    const view = { w: window.innerWidth, h: window.innerHeight };
    const clear = (left: number, top: number, right: number, bottom: number) => ({
      left: left + inset.left,
      top: top + inset.top,
      right: view.w - right - inset.right,
      bottom: view.h - bottom - inset.bottom,
    });
    // roomy first (past the mini-map, above the tip); tighter for towns that lie farther apart
    const areas = [clear(200, 90, 160, 130), clear(130, 70, 110, 90)];
    const worldOf = (c: (typeof state.cities)[number]): { x: number; y: number } => ({
      x: (c.anchorX + 0.5) * TILE_SIZE,
      y: (c.anchorY + 0.5) * TILE_SIZE,
    });
    const partners = linePartners(state, { kind: "city", id: town.id });
    for (const partner of partners) {
      if (partner.place.kind !== "city") continue;
      const other = state.cities[partner.place.id];
      if (!other) continue;
      const fit = areas
        .map((area) => frameInto([worldOf(town), worldOf(other)], view, area, MIN_ZOOM, 1))
        .find((f) => f !== null);
      if (!fit) continue;
      camera.zoom = fit.zoom;
      camera.x = fit.x;
      camera.y = fit.y;
      camera.clampToMap();
      return true;
    }
    return false;
  }

  /** A save loaded from the title screen/Load screen (SPEC §13) — unlike `regenerate`, the map
   * isn't being freshly generated, so `currentOptions` is only a best-effort guess (only used by
   * the `?debug=1`-only regenerate control, never reachable from a real loaded game). */
  function loadGame(loaded: GameState): void {
    if (DEBUG) loadGameNow(loaded);
    else withIntro(strings.intro.loadingSave, () => loadGameNow(loaded));
  }

  function loadGameNow(loaded: GameState): void {
    startsWithTrains = null;
    ui.querySelector(".hint-card")?.remove(); // tips are about the game that was open
    const loadedScenario = scenarioDefOf(loaded);
    currentOptions = loadedScenario
      ? scenarioNewGameOptions(loadedScenario)
      : loaded.regionId
        ? { seed: loaded.seed, region: loaded.regionId }
        : { seed: loaded.seed, size: "medium", waterLevel: "normal", roughness: "normal" };
    // Phase 38: a save's queued news and delivery labels are old; don't replay them as toasts.
    loaded.pendingNews.length = 0;
    loaded.pendingDeliveries.length = 0;
    applyState(loaded);
    // A finished scenario is not announced again on load.
    if (loaded.scenario && loaded.scenario.status !== "active") scenarioEndShown = true;
    const centre = networkCentre(state);
    if (centre) focusTile({ x: Math.round(centre.x), y: Math.round(centre.y) });
  }

  /** Phase 55: the ☰ menu's "Main menu": autosaves (never under `?debug=1`), pauses, and shows the title screen. Continue
   * loads that autosave; starting or loading something else replaces this game, and the speed it had comes back. */
  function openMainMenu(): void {
    closePanel();
    const speed = loop.getSpeed();
    loop.setSpeed(0);
    // The save finishes first, so the title screen's Continue finds it.
    const saved = DEBUG ? Promise.resolve() : autosave(state).catch(() => {});
    void saved.then(() =>
      openTitleScreen(ui, {
        onStart: (options) => {
          regenerate(options);
          if (DEBUG) loop.setSpeed(speed); // a real new game waits, paused (`regenerateNow`)
        },
        onLoad: (loaded) => {
          loadGame(loaded);
          loop.setSpeed(speed);
        },
      }),
    );
  }

  function startStationPlacement(tile: number): void {
    // only the tool column is in the way on the left: a site just tapped stays put unless the panel would cover it
    keepVisibleBesidePanel(tile % state.map.width, Math.floor(tile / state.map.width), 70);
    stationPlacementOpen = true;
    openStationPlacementPanel(ui, state, tile, {
      onPreview: (previewTile, type, ok) => {
        stationPreview = {
          tile: previewTile,
          catchment: stationCatchmentTiles(
            state.map,
            previewTile,
            STATION_TYPE_DEFS[type].catchmentRadius,
          ),
          ok,
        };
      },
      onClose: () => {
        stationPreview = null;
        stationPlacementOpen = false;
      },
    });
  }

  /** World-px point roughly at a river mouth (midway between the last river tile and the water
   * it flows into) — used by e2e tests to frame a closeup screenshot without guessing coordinates. */
  function findRiverMouth(): { x: number; y: number } | null {
    const map = state.map;
    for (let idx = 0; idx < map.terrain.length; idx++) {
      if ((map.terrain[idx] as number) !== RIVER_ID) continue;
      const next = map.riverNext[idx] as number;
      if (next < 0 || (map.terrain[next] as number) !== WATER_ID) continue;
      const x = idx % map.width;
      const y = Math.floor(idx / map.width);
      const nx = next % map.width;
      const ny = Math.floor(next / map.width);
      return { x: ((x + nx) / 2 + 0.5) * TILE_SIZE, y: ((y + ny) / 2 + 0.5) * TILE_SIZE };
    }
    return null;
  }

  /** Screen-space hit test against every train as drawn, the nearest one wins: trains are small and moving, so this is
   * simpler and more accurate than mapping the tap back to a tile. On a station's own tile only the engine counts
   * (Phase 114), or a long train standing there would hide the station from the finger. */
  function findTrainAt(
    canvasX: number,
    canvasY: number,
    viewportW: number,
    viewportH: number,
    engineOnly: boolean,
  ): Train | null {
    let reach = TILE_SIZE * camera.zoom * 0.6;
    let found: Train | null = null;
    const env = {
      mapWidth: state.map.width,
      graph: state.trackGraph,
      stationTiles: new Set(state.stations.map((st) => st.tile)),
      splitCache: new Map(),
    };
    const far = consistLengthTiles(60) * TILE_SIZE * camera.zoom + reach;
    for (const train of state.trains) {
      const distTo = (x: number, y: number): number => {
        const at = camera.worldToScreen(x * TILE_SIZE, y * TILE_SIZE, viewportW, viewportH);
        return Math.hypot(at.x - canvasX, at.y - canvasY);
      };
      const head = distTo(train.renderToX, train.renderToY);
      if (head > far) continue;
      const cars = engineOnly ? [] : layoutConsist(env, train, 1).slice(1);
      const dist = Math.min(head, ...cars.map((v) => distTo(v.x, v.y)));
      if (dist <= reach) {
        reach = dist;
        found = train;
      }
    }
    return found;
  }

  /** Stations within their (generous) touch radius of the tap, nearest first (PLAN Phase 17 C). */
  function stationsNearTap(
    canvasX: number,
    canvasY: number,
    viewportW: number,
    viewportH: number,
  ): Station[] {
    const radius = stationTouchRadius(TILE_SIZE, camera.zoom);
    const hits: Array<{ station: Station; dist: number }> = [];
    for (const station of state.stations) {
      if (station.passingLoop) continue; // loops cannot be in orders (Phase 30A)
      const sx = (station.tile % state.map.width) + 0.5;
      const sy = Math.floor(station.tile / state.map.width) + 0.5;
      const screen = camera.worldToScreen(sx * TILE_SIZE, sy * TILE_SIZE, viewportW, viewportH);
      const dist = Math.hypot(screen.x - canvasX, screen.y - canvasY);
      if (dist <= radius) hits.push({ station, dist });
    }
    hits.sort((p, q) => p.dist - q.dist);
    return hits.map((x) => x.station);
  }

  function stationCandidate(station: Station): PickCandidate {
    return { kind: "station", id: station.id, name: station.name };
  }

  /** Phase 72: a panel covers the right ~45 % of a phone screen; if what it was opened for (a station, a train) would
   * sit under it or off screen, pan so it stays in the free part beside the panel. Already visible there: no move. */
  function keepVisibleBesidePanel(tileX: number, tileY: number, left = 130): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelW = Math.min(420, Math.max(320, vw * 0.46));
    const right = vw - panelW;
    const top = 60; // the top bar
    const p = camera.worldToScreen((tileX + 0.5) * TILE_SIZE, (tileY + 0.5) * TILE_SIZE, vw, vh);
    if (p.x >= left + 30 && p.x <= right - 30 && p.y >= top + 20 && p.y <= vh - 30) return;
    const wantX = (left + right) / 2;
    const wantY = (top + vh) / 2;
    glideTo(camera.x + (p.x - wantX) / camera.zoom, camera.y + (p.y - wantY) / camera.zoom);
  }

  /** Moves the view there in a quarter of a second, so the eye can follow (Phase 110). At once when the player asked for less motion, and in
   * debug runs, where tests read positions right away. A finger on the map stops it. */
  let glide = 0;
  function glideTo(x: number, y: number): void {
    window.cancelAnimationFrame(glide);
    if (DEBUG || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      camera.x = x;
      camera.y = y;
      return;
    }
    const from = { x: camera.x, y: camera.y };
    let last = { ...from };
    const started = performance.now();
    const step = (now: number): void => {
      if (Math.abs(camera.x - last.x) + Math.abs(camera.y - last.y) > 0.5 && now > started) return; // moved by hand
      const t = Math.min(1, Math.max(0, (now - started) / 260));
      const k = 1 - (1 - t) ** 3;
      camera.x = from.x + (x - from.x) * k;
      camera.y = from.y + (y - from.y) * k;
      camera.clampToMap();
      last = { x: camera.x, y: camera.y };
      if (t < 1) glide = window.requestAnimationFrame(step);
    };
    glide = window.requestAnimationFrame(step);
  }

  function showTrainPanel(trainId: number): void {
    openTrainPanel(ui, state, trainId);
    const t = state.trains.find((tr) => tr.id === trainId);
    if (t) keepVisibleBesidePanel(t.renderToX, t.renderToY);
  }

  function openStationById(stationId: number, tab?: "build"): void {
    const station = state.stations.find((st) => st.id === stationId);
    if (station)
      keepVisibleBesidePanel(
        station.tile % state.map.width,
        Math.floor(station.tile / state.map.width),
      );
    openStationPanel(
      ui,
      state,
      stationId,
      {
        onBuyTrain: () => openBuyTrain(stationId),
        onOpenTrain: (trainId) => showTrainPanel(trainId),
        onDemolished: (tile) => {
          refreshStationTiles();
          trackRenderer.invalidateTiles([tile]);
        },
      },
      tab,
    );
  }

  function openCityById(cityId: number): void {
    const city = state.cities[cityId];
    const at = city && cityWorldCenter(city, state.map.width);
    if (at) keepVisibleBesidePanel(at.x / TILE_SIZE - 0.5, at.y / TILE_SIZE - 0.5);
    openCityPanel(ui, state, cityId, openStationById);
  }

  function openPicked(pick: PickCandidate): void {
    if (pick.kind === "train") showTrainPanel(pick.id);
    else if (pick.kind === "station") openStationById(pick.id);
    else if (pick.kind === "industry") {
      const industry = state.industries[pick.id];
      if (industry) {
        keepVisibleBesidePanel(industry.x + 0.5, industry.y + 0.5);
        openIndustryPanel(ui, industry, {
          industries: state.industries,
          cities: state.cities,
          startYear: state.startYear,
          missingInputs: (id) => missingInputs(state, id),
          onCenter: (target) => {
            camera.x = (target.x + 0.5) * TILE_SIZE;
            camera.y = (target.y + 0.5) * TILE_SIZE;
          },
        });
      }
    } else openCityById(pick.id);
  }

  /** Delivers a station chosen while adding stops to an order list. */
  function deliverStationPick(stationId: number): void {
    // Picking stays on after each tap (PLAN Phase 29 C): the panel cancels it when it closes or is toggled off.
    stationPickHandler?.(stationId);
    pulseStation(stationId);
  }

  /** A short ring on the map where a stop was just added. */
  function pulseStation(stationId: number): void {
    const station = state.stations.find((st) => st.id === stationId);
    if (!station) return;
    const x = station.tile % state.map.width;
    const y = Math.floor(station.tile / state.map.width);
    const at = camera.worldToScreen(
      (x + 0.5) * TILE_SIZE,
      (y + 0.5) * TILE_SIZE,
      window.innerWidth,
      window.innerHeight,
    );
    const ring = document.createElement("div");
    ring.className = "pick-pulse";
    ring.style.left = `${at.x}px`;
    ring.style.top = `${at.y}px`;
    ui.appendChild(ring);
    window.setTimeout(() => ring.remove(), 700);
  }

  function applyOutcome(
    outcome: PickOutcome,
    canvasX: number,
    canvasY: number,
    onPick: (pick: PickCandidate) => void,
  ): void {
    if (outcome.type === "single") onPick(outcome.pick);
    else if (outcome.type === "choose") showChooser(ui, canvasX, canvasY, outcome.options, onPick);
  }

  /** Screen px of the map covered by the open panel (bottom sheet: its height; side panel: its width). */
  function coveredByPanel(): { bottom: number; right: number } {
    const el = document.querySelector<HTMLElement>(".panel.panel-open");
    if (!el) return { bottom: 0, right: 0 };
    if (el.classList.contains("panel-bottom")) return { bottom: el.offsetHeight, right: 0 };
    return { bottom: 0, right: el.offsetWidth };
  }

  /** Zooms out, if need be, until the stations a new train could call at (all of them, else the nearest) are on the map
   * left above the route sheet. Returns how to get the old view back, or null if it was left alone. */
  function showStopsAbove(originId: number, sheetPx: number): (() => void) | null {
    const view = { w: window.innerWidth, h: window.innerHeight };
    const area = { left: 110, top: 80, right: view.w - 40, bottom: view.h - sheetPx - 20 };
    const stops = state.stations
      .filter((st) => !st.passingLoop)
      .sort((a, b) => Number(b.id === originId) - Number(a.id === originId))
      .map((st) => ({
        x: ((st.tile % state.map.width) + 0.5) * TILE_SIZE,
        y: (Math.floor(st.tile / state.map.width) + 0.5) * TILE_SIZE,
      }));
    if (stops.every((p) => inArea(camera.worldToScreen(p.x, p.y, view.w, view.h), area)))
      return null;
    const fit = frameNearest(stops, view, area, camera.minZoom, camera.zoom);
    if (!fit) return null;
    const before = { x: camera.x, y: camera.y, zoom: camera.zoom };
    // not clamped here: the next frame does, knowing how much the sheet covers (a coast town can then come up)
    Object.assign(camera, { zoom: fit.zoom, x: fit.x, y: fit.y });
    return () => {
      Object.assign(camera, before);
    };
  }

  function openBuyTrain(stationId: number): void {
    openBuyTrainPanel(ui, state, stationId, {
      pickStationOnMap: (onPicked) => {
        stationPickHandler = onPicked;
      },
      cancelPickStationOnMap: () => {
        stationPickHandler = null;
      },
      panCameraBy: (dyScreenPx) => {
        camera.y += dyScreenPx / camera.zoom;
      },
      showStopsAbove: (sheetPx) => showStopsAbove(stationId, sheetPx),
    });
  }

  setStationPickHooks({
    pickStationOnMap: (onPicked) => {
      stationPickHandler = onPicked;
    },
    cancelPickStationOnMap: () => {
      stationPickHandler = null;
    },
  });

  function handleTap(canvasX: number, canvasY: number): void {
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    // Mini-map tap-to-jump (SPEC §10.1) takes priority over everything else under it.
    if (overlayState.miniMap && !isPanelOpen()) {
      const jumpTo = miniMapRenderer.worldPointAt(canvasX, canvasY, viewportH);
      if (jumpTo) {
        camera.x = jumpTo.x;
        camera.y = jumpTo.y;
        return;
      }
    }

    closeChooser();

    const world = camera.screenToWorld(canvasX, canvasY, viewportW, viewportH);
    const tileX = Math.floor(world.x / TILE_SIZE);
    const tileY = Math.floor(world.y / TILE_SIZE);
    const inMap = inBounds(state.map, tileX, tileY);
    const idx = inMap ? tileIndex(state.map, tileX, tileY) : -1;
    const cityId = inMap ? (state.map.cityId[idx] as number) : -1;
    const industryIdx = inMap ? (state.map.industryId[idx] as number) : -1;

    // Adding stops to a train's orders: only stations are pickable (PLAN Phase 17 C). A tap on a
    // city or industry picks the station serving it.
    if (stationPickHandler) {
      const near = stationsNearTap(canvasX, canvasY, viewportW, viewportH);
      let serving: Station[] = [];
      let placeName = "";
      if (cityId >= 0 && state.cities[cityId]) {
        const city = state.cities[cityId];
        placeName = city.name;
        serving = stationsServingList(state, city.tiles);
      } else if (industryIdx >= 0 && state.industries[industryIdx]) {
        const industry = state.industries[industryIdx];
        placeName = INDUSTRIES[industry.type].name;
        serving = stationsServingList(state, [idx]);
      }
      const outcome = resolveStationPick({
        stationsNear: near.map(stationCandidate),
        serving: serving.map(stationCandidate),
      });
      if (outcome.type === "none") {
        if (placeName) showToast(ui, strings.city.noStationIn(placeName), "warn");
        return;
      }
      applyOutcome(outcome, canvasX, canvasY, (pick) => deliverStationPick(pick.id));
      return;
    }

    if (currentTool === "line") {
      lineTool.tap(canvasX, canvasY);
      return;
    }

    if (currentTool === "station") {
      // Placing a station needs tile precision; only a tap on an existing station's own tile
      // opens it.
      const station = inMap ? stationAtTile(state.stations, idx) : undefined;
      if (station) {
        openStationById(station.id);
      } else if (inMap && canPlaceStationAt(state.map, state.trackGraph, idx)) {
        startStationPlacement(idx);
      } else if (inMap) {
        showToast(ui, strings.station.tapTrackTile, "warn");
      }
      return;
    }
    if (currentTool === "signals") {
      if (inMap)
        signalsTool.tap(markAt(canvasX, canvasY, viewportW, viewportH) ?? idx, canvasX, canvasY);
      return;
    }
    if (currentTool !== "info") return;
    // Phase 114: a jam mark on the map opens the Signals tool there
    const jam = markAt(canvasX, canvasY, viewportW, viewportH);
    if (jam !== undefined) {
      setTool("signals");
      signalsTool.tap(jam, canvasX, canvasY);
      return;
    }

    const onStation = inMap && stationAtTile(state.stations, idx) !== undefined;
    const trainHit = findTrainAt(canvasX, canvasY, viewportW, viewportH, onStation);
    const near = stationsNearTap(canvasX, canvasY, viewportW, viewportH);
    const industry = industryIdx >= 0 ? state.industries[industryIdx] : undefined;
    const city = cityId >= 0 ? state.cities[cityId] : undefined;
    const outcome = resolveInfoPick({
      trains: trainHit ? [{ kind: "train", id: trainHit.id, name: `Train ${trainHit.id}` }] : [],
      stationsNear: near.map(stationCandidate),
      onStationTile: near[0]?.tile === idx,
      industry: industry
        ? { kind: "industry", id: industryIdx, name: INDUSTRIES[industry.type].name }
        : null,
      city: city ? { kind: "city", id: cityId, name: city.name } : null,
    });
    applyOutcome(outcome, canvasX, canvasY, openPicked);
  }
  cameraInput.setOnTap(handleTap);
  const lineTool = createLineTool({
    ui,
    state: () => state,
    camera,
    setGhost: (g) => {
      ghost = g;
    },
    built: (path) => {
      invalidateAlongPath(path);
      refreshStationTiles();
      play("build");
    },
    done: () => setTool("info"),
    isMiniMap: (x, y) =>
      overlayState.miniMap &&
      !isPanelOpen() &&
      miniMapRenderer.worldPointAt(x, y, window.innerHeight) !== null,
  });

  // --- Phase 114: the Signals tool and the marks where trains lose time -------------------------
  const signalsTool = createSignalsTool({
    ui,
    state: () => state,
    changed: (tile) => {
      refreshStationTiles();
      trackRenderer.invalidateTiles([tile]);
      marksKey = "";
      play("build");
    },
    focus: (tile) =>
      focusTile({ x: tile % state.map.width, y: Math.floor(tile / state.map.width) }),
  });
  let marks: WaitMark[] = [];
  let marksKey = "";
  /** The rings of the Signals tool; elsewhere, with the works department off, the places badly jammed. */
  function waitMarks(): WaitMark[] {
    const tool = currentTool === "signals";
    const key = `${tool}|${Math.floor(state.ticks / 24)}|${state.trackVersion}|${state.works?.auto}`;
    if (key === marksKey) return marks;
    marksKey = key;
    marks = [];
    if (tool || state.works?.auto === false) {
      for (const b of bottlenecks(state)) {
        if (!tool && b.hours < WORKS_JAM_HOURS) continue;
        const tile = typeof b.spot === "string" ? b.place.tile : b.spot.tile;
        marks.push({ tile, hours: b.hours, label: tool ? `${Math.round(b.hours)} h` : "" });
      }
    }
    return marks;
  }
  function markAt(x: number, y: number, vw: number, vh: number): number | undefined {
    const w = state.map.width;
    for (const mark of waitMarks()) {
      const p = camera.worldToScreen(
        ((mark.tile % w) + 0.5) * TILE_SIZE,
        (Math.floor(mark.tile / w) + 0.5) * TILE_SIZE,
        vw,
        vh,
      );
      // the plain mark sits just above its tile
      if (Math.hypot(p.x - x, p.y - (mark.label ? 0 : 16) - y) <= 26) return mark.tile;
    }
    return undefined;
  }

  // --- Build mode drag handling (SPEC §5.2) ---------------------------------------------------

  function planFor(
    mode: BuildMode,
    path: number[],
  ): { plan: BuildPlan | UpgradePlan | ElectrifyPlan | BulldozePlan; cost: number; ok: boolean } {
    if (mode === "track") {
      const plan = computeBuildPlan(
        state,
        path,
        dragState?.bridgeOverride ?? undefined,
        dragState?.tunnel?.through,
      );
      return { plan, cost: plan.cost, ok: plan.valid };
    }
    if (mode === "double") {
      const plan = computeUpgradePlan(state, path);
      return { plan, cost: plan.cost, ok: plan.valid };
    }
    if (mode === "electrify") {
      const plan = computeElectrifyPlan(state, path);
      return { plan, cost: plan.cost, ok: plan.valid };
    }
    const plan = computeBulldozePlan(state, path);
    return { plan, cost: plan.refund, ok: plan.valid };
  }

  function firstBridgeStep(plan: BuildPlan): { kind: "river" | "water"; span: number } | null {
    const step = plan.toBuild.find((s) => s.bridge !== null);
    if (!step || !step.bridgeKind) return null;
    return { kind: step.bridgeKind, span: step.bridgeSpan.length || 1 };
  }

  function bridgeLabelFor(type: BridgeType): string {
    if (type === "wood") return "Wood bridge";
    if (type === "stone") return "Stone bridge";
    return "Steel bridge";
  }

  /** Steps of `plan` that break a build rule (sharp turn, junction layout) — drawn red in the preview. */
  function badSteps(plan: BuildPlan): Array<{ a: number; b: number }> {
    return [
      ...plan.sharpSteps,
      ...plan.layoutViolations.flatMap((v) => v.steps.map(([a, b]) => ({ a, b }))),
    ];
  }

  /** Bug 3: a build that leaves a station on a bend trains can't run through is allowed, but says so. */
  function warnStationBends(plan: BuildPlan): void {
    if (!plan.valid) return;
    const stationTileSet = new Set(state.stations.map((st) => st.tile));
    const bends = findStationBends(state.trackGraph, state.map.width, stationTileSet, plan.toBuild);
    const first = bends[0];
    const station = first === undefined ? undefined : stationAtTile(state.stations, first);
    if (station) showToast(ui, strings.build.stationBendWarning(station.name), "warn");
  }

  /** Phase 114: the drag would join or cross a tunnel underground. */
  function clashesWithTunnel(plan: BuildPlan): boolean {
    return plan.toBuild.some(
      (s) => insideTunnel(state.trackGraph, s.a) || insideTunnel(state.trackGraph, s.b),
    );
  }

  /** Why `plan` is refused, if it breaks a build rule. */
  function planRuleReason(plan: BuildPlan): string | undefined {
    if (clashesWithTunnel(plan)) return strings.build.reasons["tunnel-here"];
    if (plan.sharpSteps.length > 0) return strings.build.reasons.sharpTurn;
    const v = plan.layoutViolations[0];
    return v ? strings.build.reasons[v.kind] : undefined;
  }

  /** The short reason for a red track drag, when a build rule (not just a missing route) refuses it. */
  function dragRuleReason(plan: BuildPlan): string | undefined {
    if (clashesWithTunnel(plan)) return tunnelStrings.inTheWay;
    if (plan.sharpSteps.length > 0) return strings.build.dragReasons.sharpTurn;
    const v = plan.layoutViolations[0];
    return v ? strings.build.dragReasons[v.kind] : undefined;
  }

  /** Why wires can't go up yet. */
  function noWiresYet(): string | undefined {
    return currentYear() < ELECTRIFICATION_ERA
      ? hudStrings.electricFrom(ELECTRIFICATION_ERA)
      : undefined;
  }

  function updateDragVisuals(canvasX: number, canvasY: number): void {
    if (!dragState) return;
    const sharp = dragState.mode === "track" ? badSteps(dragState.plan as BuildPlan) : [];
    const removal = dragState.mode === "bulldoze" ? (dragState.plan as BulldozePlan) : null;
    ghost = {
      mode: dragState.mode,
      path: dragState.path,
      ok: dragState.ok,
      ...(sharp.length > 0
        ? { badSegments: sharp.map((st) => [st.a, st.b] as [number, number]) }
        : {}),
      ...(removal
        ? {
            removeEdges: removal.edges.map((e) => [e.a, e.b] as [number, number]),
            removeStationTiles: removal.stations.map((st) => st.tile),
          }
        : {}),
    };
    showDragCostLabel(
      ui,
      canvasX,
      canvasY,
      dragState.cost,
      dragState.ok,
      window.innerWidth,
      window.innerHeight,
      removal && !dragState.ok
        ? strings.build.bulldozeHint
        : removal
          ? `+${formatMoney(dragState.cost)}`
          : undefined,
      dragState.mode === "track" && !dragState.ok
        ? dragRuleReason(dragState.plan as BuildPlan)
        : dragState.mode === "electrify"
          ? noWiresYet()
          : undefined,
    );
  }

  function showConfirm(): void {
    if (!dragState) return;
    const { mode, cost, ok, plan } = dragState;
    let bridgeLabel: string | undefined;
    if (mode === "track") {
      const bridge = firstBridgeStep(plan as BuildPlan);
      if (bridge) {
        const options = validBridgeTypes(bridge.kind, bridge.span, currentYear());
        const active = dragState.bridgeOverride ?? options[0];
        if (active) bridgeLabel = bridgeLabelFor(active);
      }
    }
    const why = mode === "electrify" && !ok ? noWiresYet() : undefined;
    const note = why
      ? h("span", { className: "confirm-bar-why" }, why)
      : mode === "track" && ok
        ? trackEndsNote(state, dragState.path)
        : null;
    // Phase 114: a hand-drawn line into a town without a station offers them on the same bar.
    const path = dragState.path;
    const bridge = dragState.bridgeOverride ?? undefined;
    const tunnel = dragState.tunnel?.through;
    const stations = mode === "track" && ok ? stationsForTrack(state, path, bridge, tunnel) : null;
    const bore = dragState.tunnel;
    const gain = bore?.through ? bore.option.quicker : 0;
    const notes = gain
      ? h(
          "div",
          { "data-testid": "tunnel-note" },
          gain >= 0.5 ? tunnelStrings.twiceAsFast : tunnelStrings.quicker(gain),
          ...(note ? [note] : []),
        )
      : note;
    showConfirmBar(ui, {
      mode,
      cost,
      ok,
      ...(notes ? { note: notes } : {}),
      ...(stations && stations.total <= state.cash
        ? {
            extra: {
              label: lineStrings.withStations(
                stations.sites.length,
                formatMoney(stations.total - cost),
              ),
              ariaLabel: lineStrings.withStationsLabel,
              onPick: () => {
                const r = recordBuild(state, () =>
                  buildTrackWithStations(state, path, stations, bridge, tunnel),
                );
                if (!r.ok) showToast(ui, strings.build.reasons[r.reason], "warn");
                else {
                  invalidateAlongPath(path);
                  refreshStationTiles();
                  play("build");
                }
                cancelDrag();
              },
            },
          }
        : {}),
      ...(bore
        ? {
            tunnel: {
              through: bore.through,
              round: bore.option.path.join() !== bore.drawn.join(),
              price: formatMoney(bore.option.tunnelCost),
              onChoose: chooseWay,
            },
          }
        : {}),
      ...(dragState.suggested ? { title: strings.build.suggestedTitle } : {}),
      ...(bridgeLabel !== undefined ? { bridgeLabel } : {}),
      onConfirm: () => {
        commit();
      },
      onCancel: () => {
        cancelDrag();
      },
      onCycleBridge: () => {
        cycleBridge();
      },
    });
    clearConfirmBar(dragState.path);
  }

  /** Phase 114: looks for a tunnel version of the drawn line (once, when the finger lifts). */
  function findTunnel(): void {
    if (!dragState || dragState.mode !== "track" || !dragState.ok) return;
    const option = tunnelOption(
      state,
      dragState.path,
      currentYear(),
      dragState.bridgeOverride ?? undefined,
    );
    if (option) dragState.tunnel = { option, drawn: dragState.path, through: false };
  }

  function chooseWay(through: boolean): void {
    const bore = dragState?.tunnel;
    if (!dragState || !bore || bore.through === through) return;
    bore.through = through;
    replan(through ? bore.option.path : bore.drawn);
    ghost = {
      mode: "track",
      path: dragState.path,
      ok: dragState.ok,
      ...(through ? { tunnels: bore.option.runs } : {}),
    };
    showConfirm();
    clearConfirmBar(dragState.path);
  }

  function replan(path: number[]): void {
    if (!dragState) return;
    dragState.path = path;
    const { plan, cost, ok } = planFor("track", path);
    dragState.plan = plan;
    dragState.cost = cost;
    dragState.ok = ok;
  }

  function cycleBridge(): void {
    if (!dragState || dragState.mode !== "track") return;
    const bridge = firstBridgeStep(dragState.plan as BuildPlan);
    if (!bridge) return;
    const options = validBridgeTypes(bridge.kind, bridge.span, currentYear());
    if (options.length <= 1) return;
    const current = dragState.bridgeOverride ?? options[0];
    const idx = current ? options.indexOf(current) : -1;
    const next = options[(idx + 1) % options.length] as BridgeType;
    dragState.bridgeOverride = next;
    // the tunnel version is priced with the new bridge too; the chosen way stays
    const way = dragState.tunnel?.through ?? false;
    replan(dragState.tunnel?.drawn ?? dragState.path);
    delete dragState.tunnel;
    findTunnel();
    if (way) chooseWay(true);
    else showConfirm();
  }

  function commit(): void {
    if (!dragState) return;
    const { mode, path, bridgeOverride, tunnel, plan } = dragState;
    // a whole tunnel goes, also the part the finger did not run along
    const removed =
      mode === "bulldoze" ? (plan as BulldozePlan).edges.flatMap((e) => [e.a, e.b]) : [];
    const result = recordBuild(state, () =>
      mode === "track"
        ? buildTrack(state, path, bridgeOverride ?? undefined, tunnel?.through)
        : mode === "double"
          ? upgradeTrack(state, path)
          : mode === "electrify"
            ? electrifyTrack(state, path)
            : bulldoze(state, path),
    );

    if (!result.ok) {
      showToast(ui, strings.build.reasons[result.reason], "warn");
    } else {
      invalidateAlongPath(path);
      trackRenderer.invalidateTiles(removed);
      play(mode === "bulldoze" ? "bulldoze" : "build");
      if (mode === "bulldoze") refreshStationTiles();
    }
    cancelDrag();
  }

  /** Phase 104: takes the last build back; says why when a train is already using it. */
  function undoBuild(): void {
    const result = undoLast(state);
    if (!result.ok) {
      showToast(ui, strings.build.reasons[result.reason], "warn");
      return;
    }
    play("bulldoze");
    refreshStationTiles();
    trackRenderer.invalidateTiles(result.tiles);
  }

  /** Phase 104: glides the map so that the ends of the line just drawn are not under the confirm bar. */
  function clearConfirmBar(path: readonly number[]): void {
    const top = confirmBarTop();
    if (top === null) return;
    const w = state.map.width;
    const hidden = [path[0], path[path.length - 1]].flatMap((t) => {
      if (t === undefined) return [];
      const p = camera.worldToScreen(
        ((t % w) + 0.5) * TILE_SIZE,
        (Math.floor(t / w) + 0.5) * TILE_SIZE,
        window.innerWidth,
        window.innerHeight,
      );
      const under = p.x > top.left - 24 && p.x < top.right + 24 && p.y > top.y - 24;
      return under ? [p.y - (top.y - 24)] : [];
    });
    if (hidden.length === 0) return;
    let left = Math.max(...hidden);
    const drawn = dragState;
    const step = (): void => {
      if (dragState !== drawn || left < 0.5) return;
      const move = Math.max(1, left * 0.25);
      left -= move;
      camera.pan(0, -move);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Bulldoze + tap a station: explain if it can't go, else confirm with the refund (Phase 28B). */
  function offerStationRemoval(station: Station): void {
    const blocker = stationRemovalBlocker(state, station);
    if (blocker) {
      showToast(
        ui,
        blocker.reason === "station-in-use"
          ? strings.build.stationInUse(station.name, blocker.trainNames)
          : strings.build.reasons[blocker.reason],
        "warn",
      );
      return;
    }
    const refund = stationRefund(state, station);
    ghost = {
      mode: "bulldoze",
      path: [station.tile, station.tile],
      ok: true,
      removeEdges: [],
      removeStationTiles: [station.tile],
    };
    showConfirmBar(ui, {
      mode: "bulldoze",
      cost: refund,
      ok: true,
      title: strings.build.removeStationTitle(station.name),
      confirmLabel: strings.build.removeStation,
      onConfirm: () => {
        const result = recordBuild(state, () => removeStation(state, station.id));
        if (!result.ok) showToast(ui, strings.build.reasons[result.reason], "warn");
        else {
          play("bulldoze");
          refreshStationTiles();
          trackRenderer.invalidateTiles([station.tile]);
        }
        ghost = null;
        hideConfirmBar();
      },
      onCancel: () => {
        ghost = null;
        hideConfirmBar();
      },
    });
  }

  /** Bulldoze + tap a junction: take down its signal box or flyover. */
  function offerWorksRemoval(node: number): void {
    const works = interlockingAt(state, node);
    if (!works) return;
    showConfirmBar(ui, {
      mode: "bulldoze",
      cost: interlockingRefund(works),
      ok: true,
      title: worksStrings.title(works.kind),
      confirmLabel: worksStrings.remove,
      onConfirm: () => {
        const result = recordBuild(state, () => removeInterlocking(state, node));
        if (!result.ok) showToast(ui, strings.build.reasons[result.reason], "warn");
        else play("bulldoze");
        hideConfirmBar();
      },
      onCancel: () => hideConfirmBar(),
    });
  }

  function cancelDrag(): void {
    dragState = null;
    ghost = null;
    hideConfirmBar();
    hideDragCostLabel();
  }

  const buildHandlers: BuildDragHandlers = {
    onStart: (canvasX, canvasY) => {
      const tile = screenToTile(canvasX, canvasY);
      if (tile === null) return;
      const mode = currentTool as BuildMode;
      const { plan, cost, ok } = planFor(mode, [tile]);
      dragState = { mode, path: [tile], lastGoalTile: tile, bridgeOverride: null, plan, cost, ok };
      updateDragVisuals(canvasX, canvasY);
    },
    onMove: (canvasX, canvasY) => {
      if (!dragState) return;
      const goal = screenToTile(canvasX, canvasY);
      if (goal === null || goal === dragState.lastGoalTile) {
        updateDragVisuals(canvasX, canvasY);
        return;
      }
      dragState.lastGoalTile = goal;
      const start = dragState.path[0] as number;

      let path: number[] | null;
      if (dragState.mode === "double") {
        path = findBuildPath(state.map, start, goal, currentYear(), {
          existingTrackOnly: state.trackGraph,
          land: landPrices(state),
        });
      } else if (dragState.mode === "electrify") {
        // SPEC §5.2: "drag along existing track (single or double)" — unlike Double mode, both
        // are valid to traverse here.
        path = findBuildPath(state.map, start, goal, currentYear(), {
          existingAnyTrack: state.trackGraph,
        });
      } else if (dragState.mode === "bulldoze") {
        // Bulldozing follows the existing track between the two points (like Electrify) and removes
        // exactly the edges along it (Phase 28B, Bug 5); a fingertip a tile off the rail snaps to it.
        const from = snapToTrackNode(start);
        const to = snapToTrackNode(goal);
        path =
          from !== null && to !== null
            ? findBuildPath(state.map, from, to, currentYear(), {
                existingAnyTrack: state.trackGraph,
              })
            : null;
      } else {
        // Prefer a route that obeys the 45° turn rule; if none exists, still show the best route
        // so the offending segment can be drawn red (buildTrack will refuse it, PLAN Phase 18 A).
        path =
          findBuildPath(state.map, start, goal, currentYear(), {
            respectTurns: {
              graph: state.trackGraph,
              stationTiles: new Set(state.stations.map((st) => st.tile)),
            },
            land: landPrices(state),
          }) ?? findBuildPath(state.map, start, goal, currentYear(), { land: landPrices(state) });
      }
      if (path && path.length >= 2) {
        dragState.path = path;
        const { plan, cost, ok } = planFor(dragState.mode, path);
        dragState.plan = plan;
        dragState.cost = cost;
        dragState.ok = ok;
      }
      updateDragVisuals(canvasX, canvasY);
    },
    onEnd: (committed) => {
      if (!dragState) return;
      hideDragCostLabel();
      if (committed && dragState.mode === "bulldoze" && dragState.path.length < 2) {
        const tapped = stationAtTile(state.stations, dragState.path[0] as number);
        const node = dragState?.path[0];
        cancelDrag();
        if (tapped) offerStationRemoval(tapped);
        else if (node !== undefined && interlockingAt(state, node)) offerWorksRemoval(node);
        else showToast(ui, hudStrings.dragAlong, "info");
        return;
      }
      if (committed && dragState.path.length < 2)
        showToast(
          ui,
          dragState.mode === "track" ? hudStrings.dragTrack : hudStrings.dragAlong,
          "info",
        );
      if (!committed || dragState.path.length < 2) {
        cancelDrag();
        return;
      }
      if (dragState.mode === "track") {
        const reason = planRuleReason(dragState.plan as BuildPlan);
        if (reason) {
          // Phase 33: instead of only refusing, propose the smallest legal connection, drawn green; one tap builds it.
          const fix = suggestLegalConnection(
            state,
            dragState.path[0] as number,
            dragState.path[dragState.path.length - 1] as number,
            currentYear(),
            dragState.bridgeOverride ?? undefined,
          );
          if (!fix) {
            showToast(ui, reason, "warn");
          } else {
            showToast(ui, strings.build.suggestedToast(reason), "info");
            dragState.path = fix.path;
            dragState.plan = fix.plan;
            dragState.cost = fix.plan.cost;
            dragState.ok = true;
            dragState.suggested = true;
            ghost = { mode: "track", path: fix.path, ok: true };
            showConfirm();
            return;
          }
        } else warnStationBends(dragState.plan as BuildPlan);
      }
      if (quickBuild) {
        commit();
      } else {
        findTunnel();
        showConfirm();
      }
    },
  };

  /** `tile` itself if track meets it, else a track node among its 8 neighbours (nearest first), else null. */
  function snapToTrackNode(tile: number): number | null {
    const graph = state.trackGraph;
    if (graph.edgesAt(tile).length > 0) return tile;
    const w = state.map.width;
    const x = tile % w;
    const y = Math.floor(tile / w);
    let best: number | null = null;
    let bestD = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx === 0 && dy === 0) || !inBounds(state.map, x + dx, y + dy)) continue;
        const t = tileIndex(state.map, x + dx, y + dy);
        const d = Math.abs(dx) + Math.abs(dy);
        if (d < bestD && graph.edgesAt(t).length > 0) {
          best = t;
          bestD = d;
        }
      }
    }
    return best;
  }

  function setTool(tool: ToolId): void {
    currentTool = tool;
    toolbar.setActive(tool);
    cancelDrag();
    if (tool !== "signals") signalsTool.hide();
    lineTool.deactivate();
    if (stationPlacementOpen) closePanel();
    // Track/Double/Electrify/Bulldoze are drag-to-build; Station and Info are tap-driven (SPEC
    // §6.1's placement flow is a tap + panel, not a drag).
    const isDragBuildMode =
      tool === "track" || tool === "double" || tool === "electrify" || tool === "bulldoze";
    cameraInput.setBuildMode(isDragBuildMode, isDragBuildMode ? buildHandlers : null);
    if (tool === "signals") {
      closePanel();
      signalsTool.show();
    }
    if (tool === "line") {
      lineTool.activate();
      cameraInput.setBuildMode(true, lineTool.handlers);
    }
  }

  /** Applies everything about `settings` that isn't just "read it when needed" — the UI-scale CSS
   * variable and WebAudio init/mute state. Called once at startup and again on every change from
   * the Settings screen (SPEC §13: units/quick build/sound/grid are read live where they're used;
   * only these two need an explicit push). */
  function applySettings(): void {
    ui.style.setProperty("--ui-scale", String(settings.uiScale));
    setSoundLevel(settings.sound);
    setMusicLevel(settings.music);
  }
  applySettings();
  initAudio();
  initMusic(() => ({
    title: ui.querySelector(".title-root") !== null,
    year: currentYear(),
    trouble: state.finance.negativeCashMonths > 0 && !state.finance.bankrupt,
  }));
  // The player is asked for the level, not `settings`: the title screen's Settings changes it too.
  let musicWas = settings.music === "off" ? "normal" : settings.music;
  function toggleMusic(): void {
    const now = musicState().level;
    if (now !== "off") musicWas = now;
    settings = { ...loadSettings(), music: now === "off" ? musicWas : "off" };
    saveSettings(settings);
    setMusicLevel(settings.music);
  }
  ui.addEventListener("click", (e) => {
    const on = (e.target as Element | null)?.closest("button, [role='button'], .toggle-row");
    if (on && !(on as HTMLButtonElement).disabled) play("click");
  });

  /** Mounts a full-screen overlay (matching the title screen's own look) above the live game —
   * used for the in-game ☰ menu's Settings and Save Game entries, both of which reuse the same
   * screens the title screen shows pre-game. */
  function openFullScreenOverlay(render: (close: () => void) => Node): void {
    const overlay = document.createElement("div");
    overlay.className = "title-screen";
    const close = (): void => overlay.remove();
    overlay.appendChild(render(close));
    ui.appendChild(overlay);
  }

  function openSettingsOverlay(): void {
    openFullScreenOverlay((close) =>
      renderSettingsScreen({
        onBack: close,
        onChange: (newSettings, newQuickBuild) => {
          settings = newSettings;
          quickBuild = newQuickBuild;
          quickBuildToggle.classList.toggle("active", newQuickBuild);
          applySettings();
        },
      }),
    );
  }

  function openSaveScreen(): void {
    openFullScreenOverlay((close) => renderSaveLoadScreen({ mode: "save", onBack: close, state }));
  }

  /** Phase 114: Load from the ☰ menu. The running game is autosaved first (as "Main menu" does), after the chosen
   * save has been read, so the rotation cannot write over it. */
  function openLoadScreen(): void {
    openFullScreenOverlay((close) =>
      renderSaveLoadScreen({
        mode: "load",
        onBack: close,
        onLoad: (slotId) => {
          void loadSlot(slotId)
            .then(async (loaded) => {
              if (!loaded) return;
              if (!DEBUG) await autosave(state).catch(() => {});
              close();
              closePanel();
              loadGame(loaded);
            })
            .catch((err) =>
              window.alert(
                err instanceof OldMapScaleError ? strings.saveLoad.oldMapScale : String(err),
              ),
            );
        },
      }),
    );
  }

  const fps = new FpsCounter();

  /** One in-game hour of simulation — shared by the real-time game loop and the `runDays` debug
   * hook (SPEC/PLAN Phase 6 e2e tests drive the sim directly instead of waiting on wall-clock). */
  function tickOnce(): void {
    const tickStart = performance.now();
    advanceOneHour(state);
    fps.sampleTickDuration(performance.now() - tickStart);

    // SPEC §13: autosave monthly (rotating 3 slots). Fire-and-forget — a failed autosave (e.g.
    // IndexedDB unavailable in a private-browsing context) shouldn't interrupt play.
    if (currentTool === "signals" && state.ticks % 24 === 0) signalsTool.refresh();

    if (isMonthBoundary(state.ticks) && !state.finance.bankrupt) {
      void autosave(state).catch(() => {});
    }

    if (state.pendingDeliveries.length > 0) {
      const now = performance.now();
      for (const delivery of state.pendingDeliveries) queueDeliveryLabel(delivery, now);
      const paid = state.pendingDeliveries.reduce((m, d) => m + (d.transferred ? 0 : d.revenue), 0);
      if (paid > 0) play("coin", coinSound(paid));
      state.pendingDeliveries.length = 0;
    }

    if (state.pendingNews.length > 0) {
      const sounds = new Set(state.pendingNews.map(newsSound));
      if (sounds.has("alarm")) play("alarm");
      else if (sounds.has("fanfare")) play("fanfare");
      else if (sounds.has("telegraph")) play("telegraph");
      for (const item of state.pendingNews) {
        // A new locomotive model gets an announcement card (STYLE §11.4) instead of a toast.
        if (item.kind === "newLocomotive") {
          announceNewEngine(ui, item.locoId, () => openRosterSheet(ui, state));
        } else if (item.kind === "rival" && isHeadline(state, item)) {
          const at = newsFocusTile(state, item);
          // the end of the rival is a front page of its own
          if (item.event !== "tookOver" && !(item.event === "bought" && frontPagesOn()))
            showRivalHeadline(ui, state, item, () => (at ? focusTile(at) : openRival()));
        } else if (item.kind === "addTrain" && showHintCard(ui, formatNewsItem(state, item))) {
          // Phase 47: the first "add a train" hint is a card, not a toast (it stays in News as well).
        } else {
          const at = newsFocusTile(state, item);
          const onTap =
            item.kind === "contract" && item.event === "offered"
              ? () =>
                  openContractsPanel(
                    ui,
                    state,
                    () => contractsButton.refreshBadge(state),
                    focusTile,
                  )
              : item.kind === "board"
                ? () => openBoardPanel(ui, state)
                : item.kind === "record"
                  ? () => showTrainPanel(item.trainId)
                  : at
                    ? () => focusTile(at)
                    : undefined;
          // Phase 114: jams and the works department's lines are quiet (the map marks them, News lists them)
          if (item.kind === "works") {
            refreshStationTiles();
            trackRenderer.invalidateTiles([item.tile]);
            continue;
          }
          if (item.kind === "trafficJam" || item.kind === "worksNeed") continue;
          showToast(ui, formatNewsItem(state, item), newsToastKind(item), onTap, false);
        }
      }
      state.pendingNews.length = 0;
      newsButton.refreshBadge(state);
      contractsButton.refreshBadge(state);
      rivalButton.refresh(state);
    }

    if (state.pendingGoalCelebrations.length > 0 && !isPanelOpen() && !frontPagesOn()) {
      const goal = state.pendingGoalCelebrations.shift();
      if (goal) {
        openGoalCelebration(ui, state, goal);
        play("fanfare");
      }
    }

    if (isYearBoundary(state.ticks)) {
      // Phase 28B: never a modal — a toast plus a badge on the Finance button; the report opens from Finance.
      const reportYear = calendarFromTicks(state.startYear, state.ticks).year - 1;
      setYearReportBadge(reportYear);
      syncBoardBadge(state);
      showToast(ui, strings.yearlyReport.toast(reportYear));
      const yearsLeft = charterYearsLeft(state);
      if (yearsLeft !== null) {
        const met = charterStanding(state).filter((c) => c.met).length;
        showToast(ui, story.charter.yearly(met, yearsLeft));
      }
    }
  }

  const loop = new GameLoop({
    tick: (_dt) => {
      tickOnce();
    },
    render: (alpha) => {
      const now = performance.now();
      fps.sample(now);
      cameraInput.update(loop.lastFrameDeltaMs);

      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Phase 81: the pan limit grows by the height / width of the panel covering the map, then snaps back.
      {
        const cover = coveredByPanel();
        camera.coverBottom = cover.bottom;
        camera.coverRight = cover.right;
      }
      camera.setViewport(viewportW, viewportH);
      drawSeaBackdrop(ctx, viewportW, viewportH);

      if (state.mapContentVersion !== lastMapContentVersion) {
        lastMapContentVersion = state.mapContentVersion;
        terrainRenderer.refreshContent();
      }

      terrainRenderer.setYear(calendarFromTicks(state.startYear, state.ticks).year);
      terrainRenderer.setStationFootprint(stationFootprintCityTiles(stationWorldOf(state)));

      const renderStart = performance.now();
      terrainRenderer.draw(ctx, camera, viewportW, viewportH, now);
      drawMapEdge(ctx, camera, viewportW, viewportH);
      trackRenderer.draw(ctx, camera, viewportW, viewportH);
      if (settings.grid) {
        drawGridOverlay(ctx, camera, viewportW, viewportH, state.map.width, state.map.height);
      }
      if (overlayState.trackType) {
        drawTrackTypeOverlay(ctx, camera, viewportW, viewportH, state.map.width, state.trackGraph);
      }
      if (overlayState.catchments) {
        drawCatchmentsOverlay(ctx, camera, viewportW, viewportH, state.map, state.stations);
      }
      if (overlayState.cargoHeatmap) {
        drawCargoHeatmapOverlay(
          ctx,
          camera,
          viewportW,
          viewportH,
          state.map,
          state.stations,
          state.stationEconomy,
          overlayState.heatmapCargo,
        );
      }
      drawRivalTrack(ctx, camera, viewportW, viewportH, state);
      drawStations(ctx, camera, viewportW, viewportH, stationWorldOf(state));
      if (stationPickHandler) {
        drawPickHighlights(
          ctx,
          camera,
          viewportW,
          viewportH,
          stationWorldOf(state),
          getPickMarks(),
          now,
        );
      }
      drawStationSupplyBubbles(ctx, camera, viewportW, viewportH, state);
      drawZoomMarkers(
        ctx,
        camera,
        viewportW,
        viewportH,
        state.map,
        state.industries,
        state.stations,
      );
      if (overlayState.trainProfit) {
        drawTrainProfitOverlay(ctx, camera, viewportW, viewportH, state.trains, state.ticks);
      }
      drawRivalTrains(ctx, camera, viewportW, viewportH, state, alpha);
      drawTrains(
        ctx,
        camera,
        viewportW,
        viewportH,
        state.map.width,
        state.trackGraph,
        state.trains,
        alpha,
        now,
        stationTiles,
        calendarFromTicks(state.startYear, state.ticks).year,
        trackRenderer.tunnelEdges(),
      );
      updateMapSounds(
        state,
        camera,
        viewportW,
        viewportH,
        alpha,
        loop.getSpeed(),
        ui.querySelector(".title-screen") !== null,
      );
      {
        const year = calendarFromTicks(state.startYear, state.ticks).year;
        drawFlyovers(ctx, camera, viewportW, viewportH, state, (onDeck) =>
          drawTrains(
            ctx,
            camera,
            viewportW,
            viewportH,
            state.map.width,
            state.trackGraph,
            onDeck,
            alpha,
            now,
            stationTiles,
            year,
            trackRenderer.tunnelEdges(),
          ),
        );
        drawSignalBoxes(ctx, camera, viewportW, viewportH, state);
        drawSignals(ctx, camera, viewportW, viewportH, state, year);
        drawWaitMarks(
          ctx,
          camera,
          viewportW,
          viewportH,
          state.map.width,
          waitMarks(),
          WORKS_JAM_HOURS,
        );
      }
      drawRepairCrews(
        ctx,
        camera,
        viewportW,
        viewportH,
        state.map.width,
        state.trains,
        state.ticks,
        calendarFromTicks(state.startYear, state.ticks).year,
      );
      emitIndustrySmoke(camera, viewportW, viewportH, state.industries, state.industryEconomy);
      drawGoalMarkers(ctx, camera, viewportW, viewportH, [
        ...scenarioTargets(state),
        ...eventTargets(state),
      ]);
      drawGoalMarkers(
        ctx,
        camera,
        viewportW,
        viewportH,
        rivalTargets(state),
        rivalColors(state.rival?.who).color,
      );
      if (ghost) drawBuildPreview(ctx, camera, viewportW, viewportH, state.map.width, ghost);
      if (stationPreview) {
        drawStationCatchment(ctx, camera, viewportW, viewportH, state.map.width, stationPreview);
      }

      // Floating bottom-right buttons hide entirely while a panel is open (Phase 8 review carry-
      // over — they'd otherwise render on top of/through the panel); labels near them or near the
      // mini-map skip drawing rather than rendering underneath (same review, the station-label/
      // News-button overlap).
      startClockWithFirstTrain();
      const panelOpen = isPanelOpen();
      // Phase 72: Quick build only matters while placing track or stations, so the pill is docked out of the way
      // (hidden) in Info and Bulldoze mode instead of floating over the map; the Settings screen has the same switch.
      const placing =
        currentTool === "track" || currentTool === "double" || currentTool === "station";
      floatingPill.classList.toggle("floating-hidden", panelOpen);
      quickBuildToggle.classList.toggle("floating-hidden", panelOpen || !placing);
      const undo =
        panelOpen || dragState || isConfirmBarOpen() || currentTool === "line"
          ? null
          : undoable(state);
      undoButton.update(undo ? undo.refund : null);
      const reserved: ReservedScreenRect[] = [];
      if (!panelOpen) {
        for (const el of [floatingPill, quickBuildToggle, undoButton.element]) {
          if (el.classList.contains("floating-hidden")) continue;
          const r = el.getBoundingClientRect();
          reserved.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom });
        }
      }
      if (overlayState.miniMap && !panelOpen) {
        const r = miniMapRenderer.screenRect(viewportH);
        reserved.push({ x0: r.x, y0: r.y, x1: r.x + r.width, y1: r.y + r.height });
      }
      const mini =
        overlayState.miniMap && !panelOpen ? miniMapRenderer.screenRect(viewportH) : null;

      drawCityLabels(ctx, camera, viewportW, viewportH, state.cities, state.map.width, reserved);
      drawStationLabels(
        ctx,
        camera,
        viewportW,
        viewportH,
        stationWorldOf(state),
        state.cities,
        (tile) => state.map.cityId[tile] ?? -1,
        reserved,
      );
      if (floatingLabels.length > 0) {
        floatingLabels = floatingLabels.filter((l) => !isLabelExpired(l, now));
        drawDeliveryLabels(
          ctx,
          viewportW,
          viewportH,
          floatingLabels,
          now,
          (tile) => {
            const station = state.stations.find((st) => st.tile === tile);
            return station
              ? stationLabelAnchor(camera, viewportW, viewportH, state, station)
              : undefined;
          },
          {
            fast: loop.getSpeed() >= 4,
            formatRevenue: formatMoney,
            deliveriesText: strings.trains.deliveriesMerged,
          },
        );
      }
      // Phase 114: the Line tool's marks go over the names on the map.
      lineTool.frame(
        ctx,
        viewportW,
        viewportH,
        mini ? [{ x: mini.x, y: mini.y, w: mini.width, h: mini.height }] : [],
      );
      if (overlayState.miniMap && !panelOpen) {
        miniMapRenderer.draw(
          ctx,
          camera,
          viewportW,
          viewportH,
          state.trackGraph,
          state.stations,
          state.cities,
          state.industries,
          state.trackVersion,
          state.mapContentVersion,
          undefined,
          scenarioTargets(state),
          state.rival?.status === "running"
            ? state.rival.lines.map((l) => l.path.slice(0, Math.floor(l.built) + 1))
            : [],
          rivalColors(state.rival?.who).color,
        );
      }
      fps.sampleRenderDuration(performance.now() - renderStart);

      const calendar = calendarFromTicks(state.startYear, state.ticks);
      const yearsLeft = charterYearsLeft(state);
      topBar.update(
        calendar,
        state.cash,
        yearsLeft === null ? "" : story.charter.dateSuffix(yearsLeft),
      );
      topBar.setTrend(monthlyTrend(state));
      topBar.setStuckCount(stuckTrains(state).length);
      statusBanner.update(state);
      showGameOverOnce();
      showScenarioEndOnce();
      showCharterEndOnce();
      frontPages.frame();
      announceAchievements();

      if (DEBUG && debugOverlay) {
        debugOverlay.textContent =
          `fps ${fps.fps.toFixed(1)}  frame ${fps.avgFrameMs.toFixed(2)}ms  render ${fps.avgRenderMs.toFixed(2)}ms\n` +
          `ticks ${state.ticks}  zoom ${camera.zoom.toFixed(2)}  cash ${Math.round(state.cash)}`;
      }
    },
  });

  /** Shows all of `tiles` at once if the zoom allows (a scenario's target towns), else the first of them. */
  function frameTiles(tiles: ReadonlyArray<{ x: number; y: number }>): void {
    const xs = tiles.map((t) => t.x);
    const ys = tiles.map((t) => t.y);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const pad = 8; // tiles of country around them, so the toolbars don't cover a town
    const fit = Math.min(
      window.innerWidth / ((x1 - x0 + 2 * pad) * TILE_SIZE),
      window.innerHeight / ((y1 - y0 + 2 * pad) * TILE_SIZE),
    );
    if (fit < MIN_ZOOM) {
      focusTile(tiles[0]!); // the mini-map marks the others
      return;
    }
    camera.zoom = Math.min(1, fit);
    focusTile({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
  }
  /** Centres the camera on a tile (news that is about a place). */
  function focusTile(at: { x: number; y: number }): void {
    camera.x = (at.x + 0.5) * TILE_SIZE;
    camera.y = (at.y + 0.5) * TILE_SIZE;
  }
  const showFinance = (): void =>
    openFinancePanel(ui, state, { openTrain: showTrainPanel, openStation: openStationById });
  const statusBanner = createStatusBanner(ui, showFinance);
  const topBar = createTopBar(ui, {
    onSetSpeed: (speed: GameSpeed) => {
      startsWithTrains = null;
      loop.setSpeed(speed);
    },
    getSpeed: () => loop.getSpeed(),
    onOpenFinance: showFinance,
    onStuckTap: () => {
      const next = nextStuck(stuckTrains(state), lastStuckTrainId);
      if (!next) return;
      lastStuckTrainId = next.id;
      camera.x = next.renderToX * TILE_SIZE;
      camera.y = next.renderToY * TILE_SIZE;
      showTrainPanel(next.id);
    },
    onOpenRoster: () => openRosterSheet(ui, state),
    onOpenMenu: () =>
      openMenuPanel(ui, {
        getOverlayState: () => overlayState,
        onToggle: (key: OverlayToggle) => {
          overlayState = { ...overlayState, [key]: !overlayState[key] };
        },
        onSetHeatmapCargo: (cargo) => {
          overlayState = { ...overlayState, heatmapCargo: cargo };
        },
        onSaveGame: () => openSaveScreen(),
        onLoadGame: () => openLoadScreen(),
        onOpenSettings: () => openSettingsOverlay(),
        isMusicOn: () => musicState().level !== "off",
        onToggleMusic: toggleMusic,
        onMainMenu: () => openMainMenu(),
        onOpenRoster: () => openRosterSheet(ui, state),
        onOpenHelp: () => openHelpPanel(ui),
        onOpenHistory: () =>
          openHistoryScreen(ui, state, (trainId) => {
            closePanel();
            showTrainPanel(trainId);
          }),
        onOpenAchievements: () => openAchievementsScreen(ui, state),
      }),
  });
  const toolbar = createToolbar(ui, (tool) => setTool(tool));
  const quickBuildToggle = createQuickBuildToggle(ui, (enabled) => {
    quickBuild = enabled;
  });
  const undoButton = createUndoButton(ui, undoBuild);
  const floatingPill = createFloatingPill(ui);
  createGoalsButton(floatingPill, () => openGoalsPanel(ui, state));
  const contractsButton = createContractsButton(floatingPill, () => {
    openContractsPanel(ui, state, () => contractsButton.refreshBadge(state), focusTile);
    contractsButton.refreshBadge(state);
  });
  const openRival = (): void => openRivalPanel(ui, state, focusTile);
  const rivalButton = createRivalButton(floatingPill, openRival);
  rivalButton.refresh(state);
  const newsButton = createNewsButton(floatingPill, () => {
    openNewsPanel(
      ui,
      state,
      () => newsButton.refreshBadge(state),
      focusTile,
      (id) => openStationById(id, "build"),
    );
    newsButton.refreshBadge(state);
  });
  createTrainListButton(floatingPill, () => {
    openTrainListPanel(ui, state, (trainId) => {
      const train = state.trains.find((t) => t.id === trainId);
      if (train) {
        camera.x = train.renderToX * TILE_SIZE;
        camera.y = train.renderToY * TILE_SIZE;
      }
    });
  });

  loop.start();
  initBackButton();

  // Autosave on app pause (SPEC §13), both the Capacitor native-app event and the web/PWA
  // equivalent — whichever fires first wins, the other is a harmless duplicate write to the same
  // rotating slot. Skipped under `?debug=1` so e2e tests never touch IndexedDB unexpectedly.
  if (!DEBUG) {
    // Phase 72: both events fire on one backgrounding; each autosave advances the 3-slot rotation, so two writes a
    // moment apart would overwrite two of the three slots with the same game. Once is enough.
    let lastBackgroundSave = -Infinity;
    const saveOnBackground = (): void => {
      const now = performance.now();
      if (now - lastBackgroundSave < 3000) return;
      lastBackgroundSave = now;
      void autosave(state).catch(() => {});
    };
    App.addListener("pause", saveOnBackground);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) saveOnBackground();
    });
  }

  // Title/New Game screen (PLAN Phase 10/11): skipped under `?debug=1` so the game stays
  // immediately interactive for every existing e2e test and debug tool, which all assume that.
  if (!DEBUG) {
    openTitleScreen(ui, {
      onStart: (options) => regenerate(options),
      onLoad: (loaded) => loadGame(loaded),
    });
    finishIntro();
  }

  let debugOverlay: HTMLDivElement | null = null;

  if (DEBUG_HUD) {
    debugOverlay = document.createElement("div");
    debugOverlay.id = "debug-overlay";
    ui.appendChild(debugOverlay);

    createDebugControls(ui, {
      onRegenerate: (seed, size: MapSizeName) => {
        const base: RandomNewGameOptions = currentOptions.region
          ? { seed, size, waterLevel: "normal", roughness: "normal" }
          : { ...currentOptions, seed, size };
        regenerate(base);
      },
    });
  }

  if (DEBUG) {
    (
      window as unknown as {
        __game: {
          getState: () => GameState;
          /** Debug: downloads the current save as JSON (for bug reports); returns the JSON text. */
          exportSave: () => string;
          getMap: () => GameState["map"];
          getTicks: () => number;
          getCalendar: () => ReturnType<typeof calendarFromTicks>;
          getCities: () => GameState["cities"];
          getIndustries: () => GameState["industries"];
          getCityWorldCenter: (cityId: number) => { x: number; y: number } | null;
          setSpeed: (speed: GameSpeed) => void;
          getSpeed: () => GameSpeed;
          getAvgFrameMs: () => number;
          getAvgRenderMs: () => number;
          getAvgTickMs: () => number;
          findRiverMouth: () => { x: number; y: number } | null;
          regenerate: (options: {
            seed: number;
            size?: MapSizeName;
            waterLevel?: WaterLevel;
            roughness?: Roughness;
            startYear?: number;
            region?: RegionId;
            difficulty?: Difficulty;
            rival?: boolean | RivalId;
            charter?: boolean;
          }) => void;
          /** Debug (Phase 46): starts a scenario by id. */
          startScenario: (id: string) => void;
          camera: {
            getZoom: () => number;
            setZoom: (zoom: number) => void;
            pan: (dxScreen: number, dyScreen: number) => void;
            setCenter: (worldX: number, worldY: number) => void;
            getCenter: () => { x: number; y: number };
          };
          getCash: () => number;
          getTrackEdges: () => Array<{
            a: number;
            b: number;
            double: boolean;
            electrified: boolean;
            bridge: string | null;
            cost: number;
          }>;
          tileScreenPoint: (x: number, y: number) => { x: number; y: number };
          setQuickBuild: (enabled: boolean) => void;
          getStations: () => Array<{
            id: number;
            tile: number;
            x: number;
            y: number;
            type: string;
            name: string;
            hasEngineShed: boolean;
            hasWaterTower: boolean;
            improvements: string[];
          }>;
          getStationEconomy: (stationId: number) => {
            supply: Partial<Record<string, number>>;
            acceptPoints: Partial<Record<string, number>>;
            accepts: string[];
          } | null;
          runDays: (n: number) => void;
          /** Phase 114: `tunnel` bores through the hills the path runs over. */
          buildTrackPath: (path: number[], tunnel?: boolean) => { ok: boolean; reason?: string };
          findBuildPath: (from: number, to: number) => number[] | null;
          setNodeRoute: (
            node: number,
            legA: number,
            legB: number,
            enabled: boolean,
          ) => { ok: boolean; reason?: string };
          getNodeRoutes: (node: number) => Array<[number, number]>;
          electrifyTrackPath: (path: number[]) => { ok: boolean; reason?: string };
          upgradeTrackPath: (path: number[]) => { ok: boolean; reason?: string };
          buildStation: (tile: number, type: StationType) => { ok: boolean; reason?: string };
          buyTrain: (
            stationId: number,
            locoModelId: string,
            cars: CargoType[],
          ) => { ok: boolean; reason?: string; trainId?: number };
          setOrders: (trainId: number, orders: TrainOrder[]) => { ok: boolean; reason?: string };
          sellTrain: (trainId: number) => { ok: boolean; reason?: string };
          getTrains: () => Array<{
            id: number;
            name: string;
            locoModelId: string;
            status: string;
            tile: number;
            x: number;
            y: number;
            /** Continuous rendered position (tile units) — unlike `x`/`y` (the last route node
             * passed), this tracks a moving train between nodes, so e2e tests that need to click
             * exactly on a train (not just screenshot near it) should use these instead. */
            renderX: number;
            renderY: number;
            speed: number;
            cars: string[];
            orders: Array<{ stationId: number; rule: string }>;
            currentOrderIndex: number;
            waitingAtCrossing: boolean;
          }>;
          getTrainCars: (
            trainId: number,
          ) => Array<{ cargoType: CargoType; loadedUnits: number; capacity: number }>;
          /** Test-only: shows the build ghost for `path` (red segments for sharp turns) and toasts
           * the reason, as a finished drag would. */
          debugPreviewBuild: (path: number[]) => void;
          /** Test-only: opens a station's panel directly (a tap on a tile with a train opens the
           * train instead). */
          debugOpenStation: (stationId: number) => void;
          /** Test-only: as if the player tapped a station while adding a stop. */
          debugPickStation: (stationId: number) => void;
          /** Test-only: opens a train's panel. */
          debugOpenTrain: (trainId: number) => void;
          debugOpenCity: (cityId: number) => void;
          /** Test-only (Phase 103): which sounds have played and which loops are on. */
          getAudio: () => ReturnType<typeof audioState>;
          getMusic: () => ReturnType<typeof musicState>;
          /** Test-only: shows a toast. */
          debugToast: (message: string, kind?: "info" | "warn") => void;
          debugBreakdown: (trainId: number, days: number) => void;
          getStationTransfer: (stationId: number) => Array<{
            cargoType: string;
            units: number;
            originTile: number;
            loadedTick: number;
            originStationId?: number;
          }>;
          getStationCargo: (
            stationId: number,
          ) => Partial<Record<string, { amount: number; waitingDays: number }>> | null;
          getFinance: () => GameState["finance"];
          /** Phase 30A: relays worn track (along `path`, or everywhere it is worn). */
          relayTrack: (path?: number[]) => { ok: boolean; reason?: string; cost?: number };
          /** Phase 30A: overhauls a worn locomotive (train must stand loading in an Engine Shed station). */
          overhaulLocomotive: (trainId: number) => { ok: boolean; reason?: string; cost?: number };
          getOverhaulPlan: (trainId: number) => { cost: number; ageAfter: number; valid: boolean };
          /** Phase 30A: interest rate (base + leverage premium), credit limit and what is left to borrow. */
          getCreditTerms: () => CreditTerms;
          /** Phase 30A: land price of one tile now, and its multiplier from nearby population. */
          getLandPrice: (tile: number) => { price: number; multiplier: number };
          /** Phase 30A: washed-out bridges not yet rebuilt (the gaps the map marks). */
          getWashouts: () => Washout[];
          /** Phase 30A: materials and prices for rebuilding a washed-out bridge. */
          getRebuildPlan: (washoutId: number) => RebuildBridgePlan;
          /** Phase 30A: rebuilds a washed-out bridge (default: cheapest legal material). */
          rebuildBridge: (
            washoutId: number,
            type?: "wood" | "stone" | "steel",
          ) => { ok: boolean; reason?: string; cost?: number };
          /** Test-only: washes out the bridge at the edge `a`-`b` as if the river took it. */
          debugWashOut: (a: number, b: number) => number | null;
          /** Phase 30A: worn edges (ratio of rail life used, relay cost), worst first. */
          getWornTrack: () => Array<{ a: number; b: number; ratio: number; cost: number }>;
          /** Phase 30A: revenue loaded here and passengers / mail turned away (units and est. fares) per period. */
          getStationFlow: (stationId: number) => StationFlow | null;
          takeLoan: (amount: number) => { ok: boolean; reason?: string };
          repayLoan: (amount: number) => { ok: boolean; reason?: string };
          /** Test-only: injects a raw-producer/port industry directly (bypassing map-gen
           * placement) so e2e specs can set up a deterministic supply chain without hunting for
           * real industries near buildable track on a given seed. */
          debugPlaceIndustry: (tile: number, type: IndustryType) => number;
          /** Test-only: injects a city directly, same rationale as `debugPlaceIndustry`. */
          debugPlaceCity: (tiles: number[], population: number) => number;
          /** Test-only: sets cash directly (e2e specs that need money without earning it). */
          debugSetCash: (amount: number) => void;
          /** Test-only: books `amount` of passenger revenue and no costs in last year's ledger, so e2e specs can
           * complete a yearly profit/revenue goal without simulating real trains. */
          debugSetLastYearIncome: (amount: number) => void;
          /** Test-only (Phase 12 perf/memory stress specs): builds a deterministic grid track
           * network directly, bypassing normal build validation — see the implementation below. */
          debugBuildStressNetwork: (options: {
            lines?: number;
            doubleEvery?: number;
            stationSpacing?: number;
          }) => { edges: number; stations: number; stationIds: number[] };
          /** Test-only: buys+orders `count` trains shuttling between adjacent stress-network
           * stations, via the real buyTrain/setOrders commands. */
          debugSpawnStressTrains: (count: number) => { spawned: number; failed: number };
          /** Test-only: queues `count` delivery labels at a station. */
          debugQueueDeliveries: (
            stationId: number,
            cargoType: CargoType,
            count: number,
            revenue: number,
          ) => void;
          getFloatingLabels: () => Array<{ stationTile: number; text: string; color: string }>;
          buildImprovement: (
            stationId: number,
            type: StationImprovementType,
          ) => { ok: boolean; reason?: string };
          civicInvestment: (cityId: number) => { ok: boolean; reason?: string };
          getCityGrowth: (cityId: number) => {
            points: number;
            monthlyScore: number;
            lastServed: boolean;
            lastCivicInvestmentTick: number | undefined;
          } | null;
          getOverlayState: () => OverlayState;
          setOverlay: (key: OverlayToggle, enabled: boolean) => void;
          setHeatmapCargo: (cargo: CargoType) => void;
          getMiniMapRect: () => { x: number; y: number; width: number; height: number };
          tapMiniMap: (x: number, y: number) => void;
          /** Test-only (Phase 12 memory-bounds spec): current chunk-cache sizes, bounded by
           * TERRAIN_CHUNK_CACHE_MAX/TRACK_CHUNK_CACHE_MAX regardless of how much of the map the
           * camera has visited this session. */
          getChunkCacheStats: () => { terrainChunks: number; trackChunks: number };
          getFloatingLabelCount: () => number;
          getNewsCount: () => number;
          getNetWorthHistoryCount: () => number;
          /** Test-only (Phase 12 error-boundary spec): fires the same uncaught-exception/
           * unhandled-rejection path a real crash would, without actually corrupting anything. */
          debugThrow: (kind: "sync" | "async") => void;
          /** Test/tools-only (Phase 71 store shots): loads a save file's JSON text as the live game. */
          debugLoadSave: (json: string) => void;
        };
      }
    ).__game = {
      getState: () => state,
      debugLoadSave: (json) =>
        loadGame(deserializeGameState(migrateSaveFile(JSON.parse(json) as unknown).state)),
      exportSave: () => {
        const json = exportSaveJson(state);
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `railroads-${state.ticks}.json`;
        link.click();
        URL.revokeObjectURL(url);
        return json;
      },
      getMap: () => state.map,
      getTicks: () => state.ticks,
      getCalendar: () => calendarFromTicks(state.startYear, state.ticks),
      getCities: () => state.cities,
      getIndustries: () => state.industries,
      getCityWorldCenter: (cityId) => {
        const city = state.cities[cityId];
        return city ? cityWorldCenter(city, state.map.width) : null;
      },
      setSpeed: (speed) => loop.setSpeed(speed),
      getSpeed: () => loop.getSpeed(),
      getAvgFrameMs: () => fps.avgFrameMs,
      getAvgRenderMs: () => fps.avgRenderMs,
      getAvgTickMs: () => fps.avgTickMs,
      findRiverMouth,
      regenerate: (options) => {
        if (options.region) {
          regenerate({
            seed: options.seed,
            region: options.region,
            ...(options.startYear !== undefined ? { startYear: options.startYear } : {}),
            ...(options.difficulty !== undefined ? { difficulty: options.difficulty } : {}),
            ...(options.rival ? { rival: options.rival } : {}),
            ...(options.charter ? { charter: true } : {}),
          });
          return;
        }
        const base: RandomNewGameOptions = currentOptions.region
          ? { seed: options.seed, size: "medium", waterLevel: "normal", roughness: "normal" }
          : { ...currentOptions, ...options, region: undefined };
        regenerate(base);
      },
      startScenario: (id) => {
        const def = scenarioById(id);
        if (def) regenerate(scenarioNewGameOptions(def));
      },
      camera: {
        getZoom: () => camera.zoom,
        setZoom: (zoom) => {
          camera.zoomAt(
            window.innerWidth / 2,
            window.innerHeight / 2,
            zoom / camera.zoom,
            window.innerWidth,
            window.innerHeight,
          );
        },
        pan: (dxScreen, dyScreen) => camera.pan(dxScreen, dyScreen),
        getCenter: () => ({ x: camera.x, y: camera.y }),
        setCenter: (worldX, worldY) => {
          camera.x = worldX;
          camera.y = worldY;
        },
      },
      getCash: () => state.cash,
      getTrackEdges: () =>
        state.trackGraph.allEdges().map((e) => ({
          a: e.a,
          b: e.b,
          double: e.double,
          electrified: e.electrified,
          bridge: e.bridge,
          cost: e.cost,
        })),
      tileScreenPoint: (x, y) => {
        const world = { x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE };
        return camera.worldToScreen(world.x, world.y, window.innerWidth, window.innerHeight);
      },
      setQuickBuild: (enabled) => {
        quickBuild = enabled;
      },
      getStations: () =>
        state.stations.map((s) => ({
          id: s.id,
          tile: s.tile,
          x: s.tile % state.map.width,
          y: Math.floor(s.tile / state.map.width),
          type: s.type,
          name: s.name,
          hasEngineShed: s.hasEngineShed,
          hasWaterTower: s.hasWaterTower,
          improvements: [...s.improvements],
        })),
      getStationEconomy: (stationId) => state.stationEconomy.get(stationId) ?? null,
      runDays: (n) => {
        const ticks = Math.round(n * 24);
        for (let i = 0; i < ticks; i++) tickOnce();
      },
      setNodeRoute: (node, legA, legB, enabled) => {
        const result = setNodeRoute(state, node, legA, legB, enabled);
        if (result.ok) invalidateAlongPath([legA, node, legB]);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      getNodeRoutes: (node) =>
        routesAt(state.trackGraph, node).map(([a, b]) => [a, b] as [number, number]),
      findBuildPath: (from, to) => findBuildPath(state.map, from, to, currentYear(), {}),
      buildTrackPath: (path, tunnel) => {
        const result = buildTrack(state, path, undefined, tunnel);
        if (result.ok) invalidateAlongPath(path);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      electrifyTrackPath: (path) => {
        const result = electrifyTrack(state, path);
        if (result.ok) invalidateAlongPath(path);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      upgradeTrackPath: (path) => {
        const result = upgradeTrack(state, path);
        if (result.ok) invalidateAlongPath(path);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      buildStation: (tile, type) => {
        const result = buildStation(state, tile, type);
        if (result.ok) refreshStationTiles();
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      buyTrain: (stationId, locoModelId, cars) => {
        const before = state.trains.length;
        const result = buyTrain(state, stationId, locoModelId, cars);
        if (!result.ok) return { ok: false, reason: result.reason };
        const created =
          state.trains.length > before ? state.trains[state.trains.length - 1] : undefined;
        return created ? { ok: true, trainId: created.id } : { ok: true };
      },
      setOrders: (trainId, orders) => {
        const result = setOrders(state, trainId, orders);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      sellTrain: (trainId) => {
        const result = sellTrain(state, trainId);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      getTrains: () =>
        state.trains.map((t) => {
          const tile = t.route[t.routeIndex] as number;
          return {
            id: t.id,
            name: t.name,
            locoModelId: t.locoModelId,
            status: t.status,
            tile,
            x: tile % state.map.width,
            y: Math.floor(tile / state.map.width),
            renderX: t.renderToX,
            renderY: t.renderToY,
            speed: t.speed,
            cars: t.cars.map((c) => c.cargoType),
            orders: t.orders.map((o) => ({ stationId: o.stationId, rule: o.rule })),
            currentOrderIndex: t.currentOrderIndex,
            waitingAtCrossing: t.crossingWait !== undefined && t.speed === 0,
          };
        }),
      getTrainCars: (trainId) =>
        (state.trains.find((t) => t.id === trainId)?.cars ?? []).map((c) => ({
          cargoType: c.cargoType,
          loadedUnits: c.loadedUnits,
          capacity: carCapacity(c),
        })),
      debugOpenStation: (stationId) => openStationById(stationId),
      debugPickStation: (stationId) => deliverStationPick(stationId),
      debugOpenTrain: (trainId) => openTrainPanel(ui, state, trainId),
      debugOpenCity: (cityId) => openCityPanel(ui, state, cityId, openStationById),
      getAudio: audioState,
      getMusic: musicState,
      debugToast: (message, kind) => showToast(ui, message, kind),
      debugBreakdown: (trainId, days) => {
        const t = state.trains.find((tr) => tr.id === trainId);
        if (t) startBreakdown(state, t, days);
      },
      debugPreviewBuild: (path) => {
        const plan = computeBuildPlan(state, path);
        ghost = {
          mode: "track",
          path,
          ok: plan.valid,
          ...(badSteps(plan).length > 0
            ? { badSegments: badSteps(plan).map((st) => [st.a, st.b] as [number, number]) }
            : {}),
        };
        const reason = planRuleReason(plan);
        if (reason) showToast(ui, reason, "warn");
      },
      getStationTransfer: (stationId) => state.stationTransfer.get(stationId) ?? [],
      getStationCargo: (stationId) => {
        const pile = state.stationCargo.get(stationId);
        if (!pile) return null;
        const result: Partial<Record<string, { amount: number; waitingDays: number }>> = {};
        for (const [cargo, entry] of Object.entries(pile)) {
          if (entry) result[cargo] = { amount: entry.amount, waitingDays: entry.waitingDays };
        }
        return result;
      },
      getFinance: () => state.finance,
      getStationFlow: (stationId) => getStationFlowOf(state, stationId),
      relayTrack: (path) => {
        const result = relayTrack(state, path);
        return result.ok ? { ok: true, cost: result.cost } : { ok: false, reason: result.reason };
      },
      overhaulLocomotive: (trainId) => {
        const result = overhaulLocomotive(state, trainId);
        return result.ok ? { ok: true, cost: result.cost } : { ok: false, reason: result.reason };
      },
      getOverhaulPlan: (trainId) => computeOverhaulCommandPlan(state, trainId),
      getCreditTerms: () => creditTerms(state, netWorth(state)),
      getLandPrice: (tile) => {
        const land = landPrices(state);
        return { price: land.priceAt(tile), multiplier: land.multiplierAt(tile) };
      },
      getWashouts: () => state.washouts,
      getRebuildPlan: (washoutId) => computeRebuildBridgePlan(state, washoutId),
      rebuildBridge: (washoutId, type) => {
        const result = rebuildBridge(state, washoutId, type);
        return result.ok ? { ok: true, cost: result.cost } : { ok: false, reason: result.reason };
      },
      debugWashOut: (a, b) => {
        const edge = state.trackGraph.getEdge(a, b);
        return edge && edge.bridge ? washOut(state, edge).id : null;
      },
      getWornTrack: () =>
        wornEdges(state, 0).map((w) => ({
          a: w.edge.a,
          b: w.edge.b,
          ratio: w.ratio,
          cost: w.cost,
        })),
      takeLoan: (amount) => {
        const result = takeLoan(state, amount);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      repayLoan: (amount) => {
        const result = repayLoan(state, amount);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      debugPlaceIndustry: (tile, type) => {
        const id =
          state.industries.length > 0 ? Math.max(...state.industries.map((i) => i.id)) + 1 : 0;
        state.map.industryId[tile] = id;
        state.industries.push({
          id,
          type,
          x: tile % state.map.width,
          y: Math.floor(tile / state.map.width),
        });
        const def = INDUSTRIES[type];
        const isRaw = Object.keys(def.consumes).length === 0;
        state.industryEconomy.set(id, {
          inputStock: {},
          monthlyOutput: isRaw ? { ...def.produces } : {},
        });
        refreshStationEconomy(state);
        state.mapContentVersion++; // this industry needs to be baked into the terrain chunk cache
        return id;
      },
      debugPlaceCity: (tiles, population) => {
        const id = state.cities.length;
        const anchor = tiles[0] as number;
        const city: City = {
          id,
          name: `Test City ${id}`,
          tier: "city",
          population,
          anchorX: anchor % state.map.width,
          anchorY: Math.floor(anchor / state.map.width),
          tiles: [...tiles],
          coastal: false,
        };
        for (const t of tiles) state.map.cityId[t] = id;
        state.cities.push(city);
        refreshStationEconomy(state);
        state.mapContentVersion++; // this city needs to be baked into the terrain chunk cache
        return id;
      },
      debugSetCash: (amount: number) => {
        state.cash = amount;
      },
      debugSetLastYearIncome: (amount: number) => {
        state.finance.lastYear = { ...emptyLedgerPeriod(), passengers: amount };
      },
      // Phase 12 stress-test scaffolding: builds a deterministic grid network directly on the
      // track graph (bypassing sim/commands.ts's cost/terrain/turn validation, same precedent as
      // debugPlaceIndustry/debugPlaceCity above) so the perf e2e spec gets an exact, stable edge
      // count regardless of the procedurally-generated terrain underneath — real terrain (water,
      // mountains, rivers) would make ~1,500 buildable edges non-deterministic across map seeds.
      debugBuildStressNetwork: (options) => {
        const width = state.map.width;
        const height = state.map.height;
        const lines = options.lines ?? 5;
        const doubleEvery = options.doubleEvery ?? 2;
        const stationSpacing = options.stationSpacing ?? 24;
        const tileAt = (x: number, y: number) => y * width + x;

        const xs = Array.from({ length: lines }, (_, i) =>
          Math.round(((i + 1) * width) / (lines + 1)),
        );
        const ys = Array.from({ length: lines }, (_, i) =>
          Math.round(((i + 1) * height) / (lines + 1)),
        );

        let edgesAdded = 0;
        const addEdge = (a: number, b: number, double: boolean) => {
          if (state.trackGraph.hasEdge(a, b)) return;
          const ax = a % width;
          const ay = Math.floor(a / width);
          const bx = b % width;
          const by = Math.floor(b / width);
          state.trackGraph.addEdge({
            a,
            b,
            direction: directionIndex(Math.sign(bx - ax), Math.sign(by - ay)),
            double,
            electrified: false,
            bridge: null,
            bridgeSpan: [],
            cost: 0,
          });
          edgesAdded++;
        };

        ys.forEach((y, i) => {
          const double = i % doubleEvery === 0;
          for (let x = 0; x < width - 1; x++) addEdge(tileAt(x, y), tileAt(x + 1, y), double);
        });
        xs.forEach((x, i) => {
          const double = i % doubleEvery === 0;
          for (let y = 0; y < height - 1; y++) addEdge(tileAt(x, y), tileAt(x, y + 1), double);
        });

        const stationIds: number[] = [];
        ys.forEach((y) => {
          for (let x = stationSpacing; x < width - stationSpacing; x += stationSpacing) {
            if (xs.some((vx) => Math.abs(vx - x) < 2)) continue; // keep off junction tiles
            const tile = tileAt(x, y);
            const id = state.nextStationId++;
            const station: Station = {
              id,
              tile,
              type: "station",
              name: `Stress ${id}`,
              hasEngineShed: true,
              hasWaterTower: false,
              improvements: [],
            };
            state.stations.push(station);
            stationIds.push(id);
          }
        });

        if (edgesAdded > 0 || stationIds.length > 0) state.trackVersion++;
        refreshStationEconomy(state);
        refreshStationTiles();
        return { edges: edgesAdded, stations: stationIds.length, stationIds };
      },
      debugSpawnStressTrains: (count) => {
        // Pairs of adjacent stress stations (built by debugBuildStressNetwork, in x order along
        // each line) become a train's looping 2-stop order — real buyTrain/setOrders commands, so
        // this exercises normal purchase/routing validation, just driven in bulk.
        const byLine = new Map<number, Station[]>();
        for (const s of state.stations) {
          const y = Math.floor(s.tile / state.map.width);
          const list = byLine.get(y) ?? [];
          list.push(s);
          byLine.set(y, list);
        }
        const pairs: Array<[Station, Station]> = [];
        for (const list of byLine.values()) {
          list.sort((a, b) => a.tile - b.tile);
          for (let i = 0; i < list.length - 1; i++) {
            pairs.push([list[i] as Station, list[i + 1] as Station]);
          }
        }
        let spawned = 0;
        let failed = 0;
        for (let i = 0; i < count; i++) {
          const pair = pairs[i % pairs.length];
          if (!pair) {
            failed++;
            continue;
          }
          const [from, to] = pair;
          const result = buyTrain(state, from.id, "grasshopper-0-4-0", ["passengers"]);
          if (!result.ok) {
            failed++;
            continue;
          }
          const train = state.trains[state.trains.length - 1] as (typeof state.trains)[number];
          const orderResult = setOrders(state, train.id, [
            { stationId: from.id, rule: "auto" },
            { stationId: to.id, rule: "auto" },
          ]);
          if (orderResult.ok) spawned++;
          else failed++;
        }
        return { spawned, failed };
      },
      debugQueueDeliveries: (stationId, cargoType, count, revenue) => {
        const now = performance.now();
        for (let i = 0; i < count; i++) {
          queueDeliveryLabel({ stationId, cargoType, revenue, units: 10 + i }, now + i * 60);
        }
      },
      getFloatingLabels: () =>
        floatingLabels.map((l) => ({ stationTile: l.stationTile, text: l.text, color: l.color })),
      buildImprovement: (stationId, type) => {
        const result = buildImprovement(state, stationId, type);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      civicInvestment: (cityId) => {
        const result = civicInvestment(state, cityId);
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      },
      getCityGrowth: (cityId) => {
        const growth = state.cityGrowth.get(cityId);
        return growth
          ? {
              points: growth.points,
              monthlyScore: growth.monthlyScore,
              lastServed: growth.lastServed ?? false,
              lastCivicInvestmentTick: growth.lastCivicInvestmentTick,
            }
          : null;
      },
      getOverlayState: () => overlayState,
      setOverlay: (key, enabled) => {
        overlayState = { ...overlayState, [key]: enabled };
      },
      setHeatmapCargo: (cargo) => {
        overlayState = { ...overlayState, heatmapCargo: cargo };
      },
      getMiniMapRect: () => miniMapRenderer.screenRect(window.innerHeight),
      tapMiniMap: (x, y) => handleTap(x, y),
      getChunkCacheStats: () => ({
        terrainChunks: terrainRenderer.cacheSize,
        trackChunks: trackRenderer.cacheSize,
      }),
      getFloatingLabelCount: () => floatingLabels.length,
      getNewsCount: () => state.news.length,
      getNetWorthHistoryCount: () => state.finance.netWorthHistory.length,
      debugThrow: (kind) => debugTriggerCrash(kind),
    };
  }
}

if (DEBUG && new URLSearchParams(window.location.search).has("gallery")) {
  // Rolling-stock art gallery (PLAN Phase 19); replaces the game entirely.
  document.getElementById("intro")?.remove();
  void import("./render/art/gallery").then((m) => m.mountGallery());
} else {
  main();
}
