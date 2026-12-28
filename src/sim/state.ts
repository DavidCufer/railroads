/** GameState: the map plus the game's single seeded RNG stream (SPEC §1, §12). */
import { createRng, type RngState } from "./rng";
import { generateMap, type MapGenOptions } from "./map/generate";
import type { GameMap } from "./map/types";
import type { City, CityGrowthState, Industry, IndustryEconomyState } from "./economy/types";
import { initIndustryEconomy } from "./economy/processing";
import { addLongHaulChain } from "./economy/longHaulChain";
import { randomMapRate, regionRate } from "../data/mapRates";
import { travelValue } from "./economy/mapRating";
import { DEFAULT_START_YEAR } from "../data/mapGen";
import { DEFAULT_DIFFICULTY, startingCashFor, type Difficulty } from "../data/finance";
import type { CargoType } from "../data/cargo";
import { TrackGraph } from "./track/graph";
import type { Station } from "./stations/types";
import type { StationEconomy } from "./stations/economy";
import type { StationFlow } from "./stations/flow";
import type { Washout } from "./track/washout";
import type { Train } from "./trains/types";
import { createFinanceState, type FinanceState } from "./finance/types";
import type { NewsItem } from "./news";
import { createRival } from "./rival/create";
import { createWorks } from "./works/works";
import type { Interlocking, WorksState } from "./works/types";
import type { RivalState } from "./rival/types";
import type { RivalId } from "../data/rival";
import { getRegion, loadRegion, type PendingCityFounding, type RegionId } from "./regions";
import { createGoalsForNewGame } from "./goals/generate";
import type { Goal } from "./goals/types";
import { createBoard, type BoardState } from "./board";
import { createContractsState, type ContractsState } from "./contracts/types";
import { createTownEvents, type TownEventsState } from "./townEvents";
import { applyScenarioStart, type ScenarioRun } from "./scenario";
import { createHistory, startHistory, type HistoryState } from "./history";
import { createCharter, type CharterState } from "./charter";
import type { Moment } from "./moments";
import type { RecordBook } from "./records";
import { scenarioById } from "../data/scenarios";

/** A station's waiting pile for one cargo type (SPEC §6.3). */
/** Phase 48/54: passengers aboard a car bound for a destination *station*. They keep where the journey began
 * (`originTile`) and when (`tick`, set at boarding), so the one fare for the whole trip is paid on arrival. */
export interface PassengerLot {
  dest: number;
  amount: number;
  originTile: number;
  tick?: number;
}

/** Phase 53C: when a passenger train last left a station towards a next stop (key `serviceKey(station, next)`), and the
 * observed average days between such departures (smoothed). People bound that way have been piling up since `last`. */
export interface DepartureStamp {
  last: number;
  gapDays?: number;
}

export interface StationCargoPile {
  amount: number;
  /** Consecutive in-game days this pile has gone without any of it being picked up — the decay
   * clock proxy for "cargo older than N days" (there's no per-unit FIFO aging; resets to 0 the
   * moment a train loads any amount, in src/sim/trains/loading.ts). */
  waitingDays: number;
}

/** A delivery just paid out (SPEC §8.1's floating `+$` label) — pushed by
 * src/sim/trains/loading.ts, drained once per rendered frame by the UI so the label's own
 * animation timing (real time, not sim ticks) stays out of src/sim. */
export interface DeliveryEvent {
  stationId: number;
  cargoType: CargoType;
  revenue: number;
  /** Real units delivered (PLAN Phase 16's "+$1.2k · 28 passengers" label) — optional so an older
   * save's already-drained (and therefore always-empty in practice) `pendingDeliveries` array still
   * type-checks through src/save/migrate.ts without a dedicated migration step. */
  units?: number;
  /** Cargo handed to a Warehouse hub instead of being sold (PLAN Phase 18 C): `revenue` is 0 and the
   * floating label reads "Transferred". */
  transferred?: boolean;
  /** The train and sim tick of the unload, so all cars of one cargo type unloaded in one arrival
   * fold into a single event (PLAN Phase 25A: one label per cargo type per train arrival). */
  trainId?: number;
  tick?: number;
}

/** Cargo dropped at a Warehouse station for another train to pick up (PLAN Phase 18 C, "transfer
 * hub"). Keeps where and when it was first loaded, so the eventual delivery is paid for the whole
 * origin → destination trip (SPEC §8.1) and the feeder train earns nothing. */
export interface TransferLot {
  cargoType: CargoType;
  units: number;
  /** Tile (and tick) of the original pickup, as on `TrainCar.loadedTile`/`loadedTick`. */
  originTile: number;
  loadedTick: number;
  /** Chain cargo only (Phase 40): the ore's origin, as on `TrainCar.oreOriginTile`. */
  oreOriginTile?: number;
  /** Station at `originTile`, for "40 t coal from Idrija" — absent if it no longer exists. */
  originStationId?: number;
  /** The feeder train, which never reloads its own drop. */
  depositedByTrainId: number;
}

export interface GameState {
  seed: number;
  rng: RngState;
  map: GameMap;
  cities: City[];
  industries: Industry[];
  /** Scenario start year (SPEC §3: 1830–1950). Fixed for now — Phase 10 adds a new-game picker. */
  startYear: number;
  /** Elapsed sim ticks (1 tick = 1 in-game hour) since `startYear` began. */
  ticks: number;
  difficulty: Difficulty;
  /** Phase 109: what every fare and freight rate on this map is multiplied by, so that a rich map and a poor one offer about the same game
   * (src/data/mapRates.ts). Fixed when the game starts; games from before it and scenarios have none (1). */
  rateLevel?: number;
  /** Running cash balance (SPEC §9.1). A full ledger by category (§9.2) is Phase 7's job — this
   * phase only needs a single deducted/credited balance for build costs and refunds. */
  cash: number;
  trackGraph: TrackGraph;
  stations: Station[];
  /** Monotonic counter for `Station.id` — not `stations.length`, so ids stay stable if a station
   * is ever removed in a later phase. */
  nextStationId: number;
  /** Per-station supply/acceptance (SPEC §6.3), cached and refreshed by src/sim/commands.ts
   * whenever a station is built or upgraded (see `refreshStationEconomy`). */
  stationEconomy: Map<number, StationEconomy>;
  trains: Train[];
  /** Monotonic counter for `Train.id`. */
  nextTrainId: number;
  /** Bumped by every track command (build/upgrade/bulldoze) — src/sim/trains reroutes and
   * recomputes blocks whenever it sees this change (SPEC §7.3/§7.5's "simplest correct approach"). */
  trackVersion: number;
  /** Per-station waiting cargo (SPEC §6.3), accrued daily by src/sim/economy/cargoFlow.ts and
   * drained by src/sim/trains/loading.ts. */
  stationCargo: Map<number, Partial<Record<CargoType, StationCargoPile>>>;
  /** Per-station revenue and turned-away passengers / mail (Phase 30A) — see src/sim/stations/flow.ts. */
  stationFlow: Map<number, StationFlow>;
  /** Phase 53C: the last passenger departure per (station, next stop); see `DepartureStamp`. Absent = "now" on first sight. */
  departures: Map<string, DepartureStamp>;
  /** Phase 90: people carried per route (station, next stop) over about the last month, for the panels' "carried X of Y". */
  routeCarried: Map<string, { value: number; tick: number }>;
  /** Phase 54: per (station, next stop), the tick since which the people bound that way have been waiting: a train
   * that takes them all sets it to now, one that leaves some behind (full) sets it back so they stay counted for the next
   * one. Absent = a full `MAX_WAIT_DAYS` of them. */
  waitingSince: Map<string, number>;
  /** Bridges the river took and nobody has rebuilt yet (Phase 30A) — the persistent gaps in the line. */
  washouts: Washout[];
  nextWashoutId: number;
  /** Transfer stock per Warehouse station (PLAN Phase 18 C), oldest lot first. */
  stationTransfer: Map<number, TransferLot[]>;
  /** Per-industry processing state (SPEC §8.2), keyed by `Industry.id`. */
  industryEconomy: Map<number, IndustryEconomyState>;
  /** Ledger, loans, net worth history (SPEC §9). */
  finance: FinanceState;
  /** Deliveries paid out since the last frame drained this — see `DeliveryEvent`. */
  pendingDeliveries: DeliveryEvent[];
  /** News history (SPEC §10.1), capped at `NEWS_HISTORY_MAX` — see src/sim/news.ts. */
  news: NewsItem[];
  /** Monotonic counter for `NewsItem.id`. */
  nextNewsId: number;
  /** News items pushed since the last frame drained this — see `DeliveryEvent`'s same pattern. */
  pendingNews: NewsItem[];
  /** Highest `NewsItem.id` the player has seen (News panel opened) — items with a higher id are
   * "unread" (SPEC §10.1's unread badge). */
  newsReadUpTo: number;
  /** Per-city growth accumulator (SPEC §8.3, Phase 9), keyed by `City.id` — see
   * src/sim/economy/cityGrowth.ts. */
  cityGrowth: Map<number, CityGrowthState>;
  /** Bumped whenever a city's footprint grows or a new industry spawns — the terrain chunk cache
   * (src/render/terrain.ts) is only ever invalidated per-tile, not polled every frame, so the UI
   * layer diffs this against its own last-seen value to know when to invalidate. */
  mapContentVersion: number;
  /** Set only for a real-world region (SPEC §4.3) — which region this game started from, for the
   * Goals panel's per-region goal set and for display. Undefined on a random map. */
  regionId?: RegionId;
  /** Real-world region cities not yet founded (SPEC §4.3) — drained by
   * src/sim/economy/founding.ts as the in-game year reaches each one. Always empty on a random map. */
  pendingCityFoundings: PendingCityFounding[];
  /** This game's goal set (SPEC §11) — a region's hand-authored set, or a generated one for a
   * random map. Fixed for the game's lifetime; see src/sim/goals/generate.ts. */
  goals: Goal[];
  /** Goal ids whose completion has already been announced (news + celebration dialog) — so
   * src/sim/economy/goalTracking.ts's daily re-check doesn't re-fire one that's already complete. */
  goalsCompleted: Set<string>;
  /** Newly-completed goals not yet shown as a celebration dialog — drained by the UI layer once no
   * other panel is in the way, same one-shot-queue pattern as `pendingDeliveries`/`pendingNews`. */
  pendingGoalCelebrations: Goal[];
  /** Units of each cargo type delivered so far *this* calendar year (SPEC §11's `delivered` goal) —
   * reset to empty at every year boundary, after `cargoDeliveredBestYear` below has taken its max. */
  cargoDeliveredThisYear: Partial<Record<CargoType, number>>;
  /** The most units of each cargo type ever delivered within a single calendar year — a `delivered`
   * goal checks against `max(cargoDeliveredThisYear, cargoDeliveredBestYear)` so it can complete
   * either mid-year or from a past year, without needing per-year history. */
  cargoDeliveredBestYear: Partial<Record<CargoType, number>>;
  /** Contract offers, accepted contracts and their stats (Phase 45, src/sim/contracts). */
  contracts: ContractsState;
  /** Board meetings and the course chosen (Phase 111, src/sim/board.ts). Absent in a save from before: starts at the next New Year. */
  board?: BoardState;
  /** The fair, boom or harvest announced or going on (Phase 111, src/sim/townEvents.ts). */
  townEvents?: TownEventsState;
  /** Phase 114: the works department and the record of where trains wait. Absent: nothing is counted or built. */
  works?: WorksState;
  /** Phase 114: signal boxes and flyovers. */
  interlockings?: Interlocking[];
  /** The rival railway, if this game has one (Phase 113, src/sim/rival). */
  rival?: RivalState;
  /** Tiles that carry another company's track, in the rival's own copy of the world only (src/sim/rival/network.ts). */
  foreignTrack?: ReadonlySet<number>;
  /** Yearly snapshots, key events and achievements (Phase 46, src/sim/history). */
  history: HistoryState;
  /** The scenario this game was started from (Phase 46), if any. */
  scenario?: ScenarioRun;
  /** Phase 114: the 15-year Charter (src/sim/charter.ts), the record book and the front pages had (src/sim/moments.ts). */
  charter?: CharterState;
  records?: RecordBook;
  moments?: string[];
  /** The year whose one front page is taken. */
  frontPageYear?: number;
  /** Pages waiting to be shown; drained by the UI, not saved. */
  pendingMoments?: Moment[];
}

interface BaseNewGameOptions {
  seed: number;
  startYear?: number;
  difficulty?: Difficulty;
  /** Phase 46: start from this scenario (src/data/scenarios.ts) - cash, opening debt and the goal come from it. */
  scenarioId?: string;
  /** Phase 114: the works department builds by itself (the New Game screen's games). */
  works?: boolean;
  /** Phase 114: play for the Charter. */
  charter?: boolean;
}

/** A freshly-generated random map (SPEC §4.2). */
export interface RandomNewGameOptions extends BaseNewGameOptions, MapGenOptions {
  region?: undefined;
  /** Phase 113: another railway builds on the same map; `true` is Silas Crane's. */
  rival?: boolean | RivalId;
}

/** A shipped real-world region (SPEC §4.3) — `region` selects the committed JSON; random-map-only
 * options (size/waterLevel/...) don't apply. */
export interface RegionNewGameOptions extends BaseNewGameOptions {
  region: RegionId;
  /** As for a random map. */
  rival?: boolean | RivalId;
}

export type NewGameOptions = RandomNewGameOptions | RegionNewGameOptions;

/**
 * Creates a fresh game state. Map generation consumes from the same RNG stream stored in the
 * returned state, so later phases (industry dynamics, ...) continue it deterministically.
 */
export function createGameState(options: NewGameOptions): GameState {
  const rng = createRng(options.seed);
  const difficulty = options.difficulty ?? DEFAULT_DIFFICULTY;

  let map: GameMap;
  let cities: City[];
  let industries: Industry[];
  let startYear: number;
  let regionId: RegionId | undefined;
  let pendingCityFoundings: PendingCityFounding[];

  if (options.region) {
    const region = getRegion(options.region);
    const loaded = loadRegion(region);
    map = loaded.map;
    cities = loaded.cities;
    industries = loaded.industries;
    startYear = options.startYear ?? loaded.startYear;
    regionId = options.region;
    pendingCityFoundings = loaded.pendingCityFoundings;
  } else {
    startYear = options.startYear ?? DEFAULT_START_YEAR;
    const generated = generateMap(rng, options, startYear);
    map = generated.map;
    cities = generated.cities;
    industries = generated.industries;
    pendingCityFoundings = [];
  }

  // Phase 40: the one long-haul chain of the map. Placed on a copy of the stream so no other map changes.
  industries = addLongHaulChain(map, { ...rng }, cities, industries, startYear);

  const state: GameState = {
    seed: options.seed,
    rng,
    map,
    cities,
    industries,
    startYear,
    ticks: 0,
    difficulty,
    cash: startingCashFor(difficulty, startYear),
    trackGraph: new TrackGraph(),
    stations: [],
    nextStationId: 0,
    stationEconomy: new Map(),
    trains: [],
    nextTrainId: 0,
    trackVersion: 0,
    stationCargo: new Map(),
    stationTransfer: new Map(),
    stationFlow: new Map(),
    departures: new Map(),
    routeCarried: new Map(),
    waitingSince: new Map(),
    washouts: [],
    nextWashoutId: 0,
    industryEconomy: initIndustryEconomy(industries, startYear),
    finance: createFinanceState(),
    pendingDeliveries: [],
    news: [],
    nextNewsId: 0,
    pendingNews: [],
    newsReadUpTo: -1,
    cityGrowth: new Map(),
    mapContentVersion: 0,
    ...(regionId !== undefined ? { regionId } : {}),
    pendingCityFoundings,
    goals: [],
    goalsCompleted: new Set(),
    pendingGoalCelebrations: [],
    cargoDeliveredThisYear: {},
    cargoDeliveredBestYear: {},
    contracts: createContractsState(options.seed),
    board: createBoard(startYear),
    townEvents: createTownEvents(options.seed),
    history: createHistory(),
  };
  if (options.rival)
    state.rival = createRival(options.seed, options.rival === true ? undefined : options.rival);
  startHistory(state);
  if (options.works) state.works = createWorks(true);
  state.goals = createGoalsForNewGame(state, regionId);
  const scenario = options.scenarioId ? scenarioById(options.scenarioId) : undefined;
  // A scenario's stars were measured at the usual rates.
  if (!scenario)
    state.rateLevel = regionId
      ? regionRate(regionId, difficulty)
      : randomMapRate(travelValue(cities, startYear), startYear);
  if (scenario) applyScenarioStart(state, scenario);
  else if (options.charter) state.charter = createCharter(state);
  return state;
}
