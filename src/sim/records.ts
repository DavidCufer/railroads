/**
 * Phase 114: each train's career and the company's record book. Written only: nothing in the economy reads it, so a game plays
 * the same with or without it.
 */
import { TICKS_PER_TILE_DIVISOR } from "../data/trains";
import { pushNews } from "./news";
import type { GameState } from "./state";
import type { Station } from "./stations/types";
import { booksStartTick } from "./trains/profit";
import type { Train } from "./trains/types";
import { calendarFromTicks, DAYS_PER_YEAR, HOURS_PER_DAY } from "./time";
import { noteArrival, noteDeparture } from "./moments";

/** A run counts for the speed record only over this many tiles or more. */
export const FAST_RUN_MIN_TILES = 20;
/** A record makes the news only when it beats the old one by this much, and at most this often a year. */
const NEWS_BETTER = 1.03;
const NEWS_PER_YEAR = 2;
export const TRAIN_NAME_MAX = 24;

export interface TrainCareer {
  arrivals: number;
  breakdowns: number;
  bestRunKmh?: number;
  /** The best completed year's earnings. */
  bestYear?: number;
  /** Set when the train leaves a stop, cleared on arrival. */
  leg?: { tick: number; distance: number; revenue: number };
}

export type RecordKind = "bestEarner" | "fastestRun" | "biggestLoad" | "longest";

export interface RecordEntry {
  value: number;
  trainId: number;
  /** Kept here, so a sold or scrapped train stays in the book. */
  trainName: string;
  year: number;
  place?: string;
}

export interface RecordBook {
  bestEarner?: RecordEntry;
  fastestRun?: RecordEntry;
  biggestLoad?: RecordEntry;
  longest?: RecordEntry;
  news?: { year: number; count: number };
}

export function careerOf(train: Train): TrainCareer {
  return (train.career ??= { arrivals: 0, breakdowns: 0 });
}

function yearNow(state: GameState): number {
  return calendarFromTicks(state.startYear, state.ticks).year;
}

/** Enters `value` for `train` if it beats the book; `announce` puts a clearly better one in the news. */
function enter(
  state: GameState,
  kind: RecordKind,
  train: Train,
  value: number,
  announce: boolean,
  place?: string,
): void {
  const book = (state.records ??= {});
  const old = book[kind];
  if (value <= (old?.value ?? 0)) return;
  const year = yearNow(state);
  book[kind] = {
    value,
    trainId: train.id,
    trainName: train.name,
    year,
    ...(place !== undefined ? { place } : {}),
  };
  if (!announce || !old || year <= state.startYear || value < old.value * NEWS_BETTER) return;
  const news = book.news?.year === year ? book.news : { year, count: 0 };
  if (news.count >= NEWS_PER_YEAR) return;
  book.news = { year, count: news.count + 1 };
  pushNews(state, {
    kind: "record",
    record: kind,
    trainId: train.id,
    trainName: train.name,
    value,
    ...(place !== undefined ? { place } : {}),
  });
}

/** The train has loaded and leaves `station`. */
export function recordDeparture(state: GameState, train: Train, station: Station): void {
  const career = careerOf(train);
  // What this stop paid is the earnings since the train arrived.
  if (career.leg) {
    const paid = train.lifetimeRevenue - career.leg.revenue;
    if (paid > 0) enter(state, "biggestLoad", train, paid, false, station.name);
  }
  career.leg = {
    tick: state.ticks,
    distance: train.distanceTraveled,
    revenue: train.lifetimeRevenue,
  };
  noteDeparture(state, station);
}

export function recordArrival(state: GameState, train: Train, station: Station): void {
  const career = careerOf(train);
  career.arrivals++;
  const leg = career.leg;
  if (leg) {
    const tiles = train.distanceTraveled - leg.distance;
    const ticks = state.ticks - leg.tick;
    if (tiles >= FAST_RUN_MIN_TILES && ticks > 0) {
      const kmh = (tiles / ticks) * TICKS_PER_TILE_DIVISOR;
      career.bestRunKmh = Math.max(career.bestRunKmh ?? 0, kmh);
      enter(state, "fastestRun", train, kmh, true, station.name);
    }
  }
  noteArrival(state, train, station);
}

export function recordBreakdown(train: Train): void {
  careerOf(train).breakdowns++;
}

/** Years (to a tenth) since the train went into service. */
export function yearsInService(state: GameState, train: Train): number {
  const days = (state.ticks - booksStartTick(train)) / HOURS_PER_DAY;
  return Math.round((days / DAYS_PER_YEAR) * 10) / 10;
}

/** At the year boundary, after the trains' books have rolled over. */
export function yearlyRecords(state: GameState): void {
  for (const train of state.trains) {
    const earned = train.profit.lastYear.revenue;
    if (earned <= 0) continue;
    const career = careerOf(train);
    career.bestYear = Math.max(career.bestYear ?? 0, earned);
    enter(state, "bestEarner", train, earned, true);
    // The book's year is the one that earned it.
    const entry = state.records?.bestEarner;
    if (entry && entry.trainId === train.id && entry.value === earned)
      entry.year = yearNow(state) - 1;
  }
  for (const train of state.trains)
    enter(state, "longest", train, yearsInService(state, train), false);
}

export type RenameResult = { ok: true } | { ok: false; reason: "no-train" | "empty" | "too-long" };

export function renameTrain(state: GameState, trainId: number, name: string): RenameResult {
  const train = state.trains.find((t) => t.id === trainId);
  if (!train) return { ok: false, reason: "no-train" };
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length === 0) return { ok: false, reason: "empty" };
  if ([...clean].length > TRAIN_NAME_MAX) return { ok: false, reason: "too-long" };
  train.name = clean;
  for (const kind of ["bestEarner", "fastestRun", "biggestLoad", "longest"] as const) {
    const entry = state.records?.[kind];
    if (entry?.trainId === trainId) entry.trainName = clean;
  }
  return { ok: true };
}

/** The records a train holds. */
export function recordsHeld(state: GameState, trainId: number): RecordKind[] {
  return (["bestEarner", "fastestRun", "biggestLoad", "longest"] as const).filter(
    (kind) => state.records?.[kind]?.trainId === trainId,
  );
}
