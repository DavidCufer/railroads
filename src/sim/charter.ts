/**
 * Phase 114: the Charter. Three clauses judged once, on the last day of the fifteenth year; one star each. It only reads the game.
 * Numbers and where they come from: src/data/charter.ts.
 */
import {
  CHARTER_MONEY,
  CHARTER_MONEY_FACTOR,
  CHARTER_RANDOM_MONEY,
  CHARTER_RANDOM_TOWNS,
  CHARTER_TOWNS,
  CHARTER_YEARS,
  type CharterTargets,
} from "../data/charter";
import { ledgerOperatingProfit } from "../data/finance";
import { stationCoversCity } from "./contracts/places";
import { playerValue, rivalValue } from "./rival/company";
import type { GameState } from "./state";
import { calendarFromTicks } from "./time";

export type CharterClauseType = "towns" | "earned" | "profit" | "beatRival";

export interface CharterClause {
  type: CharterClauseType;
  /** `beatRival` has none: the target is the rival's worth on the day. */
  target: number;
}

export interface CharterResult {
  stars: number;
  year: number;
  met: boolean[];
  /** The figures on the day, for the end screen. */
  figures: number[];
  targets: number[];
  /** The player has read it and plays on. */
  seen?: boolean;
}

export interface CharterState {
  endYear: number;
  clauses: CharterClause[];
  /** Operating profit of the completed years. */
  earned: number;
  result?: CharterResult;
}

export function charterTargets(state: GameState): CharterTargets {
  const factor = CHARTER_MONEY_FACTOR[state.difficulty];
  const money = state.regionId
    ? CHARTER_MONEY[state.regionId]
    : CHARTER_RANDOM_MONEY[
        nearest(Object.keys(CHARTER_RANDOM_MONEY).map(Number), state.startYear)
      ]!;
  const round = (n: number): number => {
    const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
    return Math.round(n / step) * step;
  };
  const towns = state.regionId
    ? CHARTER_TOWNS[state.regionId]
    : Math.min(CHARTER_RANDOM_TOWNS, Math.max(3, Math.round(state.cities.length / 2)));
  return { towns, earned: round(money.earned * factor), yearly: round(money.yearly * factor) };
}

function nearest(years: number[], year: number): number {
  return years.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a));
}

export function createCharter(state: GameState): CharterState {
  const t = charterTargets(state);
  return {
    endYear: state.startYear + CHARTER_YEARS,
    clauses: [
      { type: "towns", target: t.towns },
      { type: "earned", target: t.earned },
      state.rival ? { type: "beatRival", target: 0 } : { type: "profit", target: t.yearly },
    ],
    earned: 0,
  };
}

/** Towns with a station on the route of a train (two stops or more). */
export function townsLinked(state: GameState): number {
  const stops = new Set(
    state.trains
      .filter((t) => t.orders.length >= 2)
      .flatMap((t) => t.orders.map((o) => o.stationId)),
  );
  const stations = state.stations.filter((s) => stops.has(s.id));
  return state.cities.filter(
    (c) => c.tiles.length > 0 && stations.some((s) => stationCoversCity(state, s, c)),
  ).length;
}

export interface ClauseStanding {
  type: CharterClauseType;
  value: number;
  target: number;
  met: boolean;
}

/** How the company stands today. */
export function charterStanding(state: GameState): ClauseStanding[] {
  const charter = state.charter;
  if (!charter) return [];
  return charter.clauses.map(({ type, target }) => {
    if (type === "beatRival") {
      const value = playerValue(state);
      const theirs = rivalValue(state);
      // A rival bought or gone is beaten.
      const met = state.rival?.status !== "running" || value > theirs;
      return { type, value, target: theirs, met };
    }
    const value =
      type === "towns"
        ? townsLinked(state)
        : type === "earned"
          ? charter.earned + ledgerOperatingProfit(state.finance.thisYear)
          : // the last completed year; in the first one, what has come in so far
            ledgerOperatingProfit(
              calendarFromTicks(state.startYear, state.ticks).year > state.startYear
                ? state.finance.lastYear
                : state.finance.thisYear,
            );
    return { type, value, target, met: value >= target };
  });
}

export function charterYearsLeft(state: GameState): number | null {
  const charter = state.charter;
  if (!charter || charter.result) return null;
  return Math.max(0, charter.endYear - calendarFromTicks(state.startYear, state.ticks).year);
}

/** At the year boundary, after the finance rollover. */
export function yearlyCharterStep(state: GameState): void {
  const charter = state.charter;
  if (!charter || charter.result || state.finance.bankrupt) return;
  charter.earned += ledgerOperatingProfit(state.finance.lastYear);
  const year = calendarFromTicks(state.startYear, state.ticks).year;
  if (year < charter.endYear) return;
  const standing = charterStanding(state);
  charter.result = {
    stars: standing.filter((c) => c.met).length,
    year: year - 1,
    met: standing.map((c) => c.met),
    figures: standing.map((c) => Math.round(c.value)),
    targets: standing.map((c) => Math.round(c.target)),
  };
}

/** "Play on": the result has been read. */
export function closeCharter(state: GameState): { ok: true } | { ok: false; reason: "no-result" } {
  const result = state.charter?.result;
  if (!result) return { ok: false, reason: "no-result" };
  result.seen = true;
  return { ok: true };
}
