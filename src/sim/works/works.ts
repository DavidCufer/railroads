/**
 * The works department (Phase 114): the sim notes where trains stand waiting, and once a month the department (when
 * switched on) builds the cheapest fix that pays for itself. Counting never changes how trains run. Pure.
 */
import {
  INTERLOCKING_DEFS,
  LOOP_MIN_SPACING_TILES,
  WORKS_BUDGET,
  WORKS_CASH_RESERVE,
  WORKS_JAM_HOURS,
  WORKS_MAX_PLACES,
  WORKS_MIN_HOURS,
  WORKS_PAYBACK_YEARS,
  WORKS_SAVED_SHARE,
  WORKS_WATCH_MONTHS,
  type WorksBudget,
} from "../../data/works";
import { eraInflation } from "../../data/finance";
import { PASSING_LOOP_UPKEEP_MONTHLY } from "../../data/stations";
import { GRADE_EFFORT_FACTOR } from "../../data/trains";
import { priceIndex } from "../../data/economy";
import { buildPassingLoop, computePassingLoopPlan } from "../commands";
import { pushNews } from "../news";
import type { GameState } from "../state";
import { calendarFromTicks, HOURS_PER_DAY } from "../time";
import { edgeLengthTiles } from "../trains/geometry";
import { edgeClimb } from "../track/tunnels";
import type { Train } from "../trains/types";
import { booksStartTick } from "../trains/profit";
import { buildInterlocking, computeInterlockingPlan, interlockingAt } from "./interlocking";
import type { WaitPlace, WorksState } from "./types";

export function createWorks(auto: boolean, budget: WorksBudget = "normal"): WorksState {
  return { auto, budget, spent: 0, year: 0, places: [], vetoed: [], told: {} };
}

/** Player command: the works department's switch and budget. Also starts the counting of waits. */
export function setWorks(state: GameState, change: { auto?: boolean; budget?: WorksBudget }): void {
  const works = (state.works ??= createWorks(false));
  if (change.auto !== undefined) works.auto = change.auto;
  if (change.budget !== undefined) works.budget = change.budget;
}

/** A train counts as standing at a junction below this speed. */
const STANDING_KMH = 5;
/** Train ids kept per place. */
const TRAINS_KEPT = 6;

function note(works: WorksState, place: WaitPlace, train: Train): void {
  place.now++;
  if (!place.trains.includes(train.id)) {
    place.trains.push(train.id);
    if (place.trains.length > TRAINS_KEPT) place.trains.shift();
  }
  if (works.places.length > 2 * WORKS_MAX_PLACES) trim(works);
}

function trim(works: WorksState): void {
  works.places.sort((a, b) => b.avg + b.now - (a.avg + a.now));
  works.places.length = Math.min(works.places.length, WORKS_MAX_PLACES);
}

/** Once an hour: notes every train standing for the line or at a junction. */
export function recordWaits(state: GameState): void {
  const works = state.works;
  if (!works) return;
  for (const train of state.trains) {
    const wait = train.waitingOn;
    if (wait?.kind === "line" && (train.status === "waitingForBlock" || train.status === "stuck")) {
      const from = train.route[train.routeIndex];
      const to = state.stations.find((s) => s.id === wait.stationId)?.tile;
      if (from === undefined || to === undefined) continue;
      const key = `l:${Math.min(from, to)}:${Math.max(from, to)}`;
      let place = works.places.find((p) => p.key === key);
      if (!place) {
        const end = train.route.indexOf(to, train.routeIndex + 1);
        if (end < 0) continue;
        const path = train.route.slice(train.routeIndex, end + 1);
        place = { key, kind: "line", tile: from, path, now: 0, avg: 0, months: 0, trains: [] };
        works.places.push(place);
      }
      note(works, place, train);
    } else if (train.crossingWait && train.status === "moving" && train.speed < STANDING_KMH) {
      const node = train.crossingWait.node;
      // (A mid-tile crossing of two diagonals has no node to build on.)
      if (node >= state.map.width * state.map.height) continue;
      const key = `j:${node}`;
      let place = works.places.find((p) => p.key === key);
      if (!place) {
        place = { key, kind: "junction", tile: node, now: 0, avg: 0, months: 0, trains: [] };
        works.places.push(place);
      }
      note(works, place, train);
    }
  }
}

/** A stretch is forgotten once its track or stations have changed. */
function stillThere(state: GameState, place: WaitPlace): boolean {
  const path = place.path;
  if (!path) return state.trackGraph.neighborsOf(place.tile).length >= 3;
  for (let i = 0; i + 1 < path.length; i++)
    if (!state.trackGraph.hasEdge(path[i] as number, path[i + 1] as number)) return false;
  return path.slice(1, -1).every((t) => !state.stations.some((s) => s.tile === t));
}

function rollMonth(state: GameState, works: WorksState): void {
  for (const p of works.places) {
    p.avg = p.months === 0 ? p.now : p.avg * 0.6 + p.now * 0.4;
    p.months++;
    p.now = 0;
  }
  works.places = works.places.filter((p) => p.avg >= 2 && stillThere(state, p));
  trim(works);
}

export type Work = "loop" | "box" | "flyover";
/** Why nothing can be built at a place. */
export type WorksNeed = "double" | "spot" | "cash" | "budget";

export interface Spot {
  what: Work;
  tile: number;
  cost: number;
}

/** Where a passing loop helps a stretch most: the legal tile nearest the middle of its single track by running time,
 * so that trains from both ends reach it about together, and well clear of the stations at either end. */
export function loopSpot(state: GameState, path: readonly number[]): Spot | WorksNeed {
  const at: number[] = [0]; // tiles from the start
  const time: number[] = [0]; // running time over single track from the start
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i] as number;
    const b = path[i + 1] as number;
    const edge = state.trackGraph.getEdge(a, b);
    const len = edge ? edgeLengthTiles(edge) : 1;
    const climb = edgeClimb(state.map, edge, a, b) + edgeClimb(state.map, edge, b, a);
    at.push((at[i] as number) + len);
    time.push(
      (time[i] as number) + (edge?.double ? 0 : len * (1 + (GRADE_EFFORT_FACTOR * climb) / 2)),
    );
  }
  const length = at[at.length - 1] as number;
  const total = time[time.length - 1] as number;
  if (total === 0) return "double";
  if (length < 2 * LOOP_MIN_SPACING_TILES) return "double";
  let best: Spot | undefined;
  let bestOff = Infinity;
  for (let i = 1; i + 1 < path.length; i++) {
    const d = at[i] as number;
    if (d < LOOP_MIN_SPACING_TILES || length - d < LOOP_MIN_SPACING_TILES) continue;
    const off = Math.abs((time[i] as number) - total / 2);
    if (off >= bestOff) continue;
    const tile = path[i] as number;
    if (state.works?.vetoed.includes(tile)) continue;
    if (state.trackGraph.edgesAt(tile).some((e) => e.double)) continue;
    const plan = computePassingLoopPlan(state, tile);
    if (!plan.valid) continue;
    best = { what: "loop", tile, cost: plan.cost };
    bestOff = off;
  }
  return best ?? "spot";
}

function junctionSpot(state: GameState, node: number): Spot | WorksNeed {
  if (state.works?.vetoed.includes(node)) return "double";
  const what: Work = interlockingAt(state, node) ? "flyover" : "box";
  const plan = computeInterlockingPlan(state, node, what);
  return plan.valid ? { what, tile: node, cost: plan.cost } : "double";
}

export function spotFor(state: GameState, place: WaitPlace): Spot | WorksNeed {
  return place.path ? loopSpot(state, place.path) : junctionSpot(state, place.tile);
}

export interface Bottleneck {
  place: WaitPlace;
  /** Train-hours lost a month. */
  hours: number;
  spot: Spot | WorksNeed;
}

/** The places where trains lose time, worst first (for the Signals tool and the map). */
export function bottlenecks(state: GameState): Bottleneck[] {
  const list: Bottleneck[] = [];
  for (const place of state.works?.places ?? []) {
    const hours = place.months > 0 ? place.avg : place.now;
    if (hours < WORKS_MIN_HOURS) continue;
    list.push({ place, hours, spot: spotFor(state, place) });
  }
  return list.sort((a, b) => b.hours - a.hours);
}

/** Hours a month trains wait at `tile` (on a stretch through it, or at that junction). */
export function waitHoursAt(state: GameState, tile: number): number {
  let worst = 0;
  for (const p of state.works?.places ?? []) {
    const here = p.path ? p.path.includes(tile) : p.tile === tile;
    if (here) worst = Math.max(worst, p.months > 0 ? p.avg : p.now);
  }
  return worst;
}

/** What an hour of a train's time is worth: its takings over the hours it has been in service. */
function hourlyTakings(state: GameState, ids: readonly number[]): number {
  const rate = (t: Train): number =>
    t.profit.lifetime.revenue / Math.max(90 * HOURS_PER_DAY, state.ticks - booksStartTick(t));
  let some = state.trains.filter((t) => ids.includes(t.id));
  if (some.length === 0) some = state.trains;
  return some.length === 0 ? 0 : some.reduce((s, t) => s + rate(t), 0) / some.length;
}

function upkeepPerYear(what: Work, year: number): number {
  const monthly =
    what === "loop" ? PASSING_LOOP_UPKEEP_MONTHLY : INTERLOCKING_DEFS[what].upkeepMonthly;
  return 12 * monthly * priceIndex(year);
}

/** Once a month: ages the counts and, with the department on, builds at most one work. */
export function monthlyWorksStep(state: GameState): void {
  const works = state.works;
  if (!works) return;
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (works.year !== year) {
    works.year = year;
    works.spent = 0;
  }
  rollMonth(state, works);
  if (!works.auto) return;

  const reserve = WORKS_CASH_RESERVE * eraInflation(year);
  const budget = WORKS_BUDGET[works.budget] * eraInflation(year);
  const wanted: Array<{ place: WaitPlace; spot: Spot; gain: number }> = [];
  const missing: Array<{ place: WaitPlace; need: WorksNeed }> = [];
  for (const { place, hours, spot } of bottlenecks(state)) {
    if (place.months < WORKS_WATCH_MONTHS) continue;
    if (typeof spot === "string") {
      missing.push({ place, need: spot });
      continue;
    }
    const saved =
      hours * 12 * WORKS_SAVED_SHARE[spot.what] * hourlyTakings(state, place.trains) -
      upkeepPerYear(spot.what, year);
    const gain = (saved * WORKS_PAYBACK_YEARS) / spot.cost;
    if (gain >= 1) wanted.push({ place, spot, gain });
  }
  wanted.sort((a, b) => b.gain - a.gain);
  for (const { place, spot } of wanted) {
    if (works.spent + spot.cost > budget) missing.push({ place, need: "budget" });
    else if (state.cash - spot.cost < reserve) missing.push({ place, need: "cash" });
    else {
      const result =
        spot.what === "loop"
          ? buildPassingLoop(state, spot.tile)
          : buildInterlocking(state, spot.tile, spot.what);
      if (!result.ok) continue;
      works.spent += result.cost;
      works.places = works.places.filter((p) => p !== place);
      pushNews(state, { kind: "works", what: spot.what, tile: spot.tile, cost: result.cost });
      break;
    }
  }
  // One calm line per place and year about what is missing, only where trains are badly held up.
  for (const { place, need } of missing) {
    if (place.avg < WORKS_JAM_HOURS || works.told[place.key] === year) continue;
    works.told[place.key] = year;
    const tile = place.path ? (place.path[place.path.length >> 1] as number) : place.tile;
    pushNews(state, { kind: "worksNeed", need, tile });
  }
  for (const [key, told] of Object.entries(works.told)) if (told !== year) delete works.told[key];
}
