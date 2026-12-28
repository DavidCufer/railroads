/**
 * Phase 114: the small print of the ledger. Each `LedgerPeriod` may carry `detail`, a flat table of amounts that says
 * what its lines are made of, filled where the money moves. Nothing in the game reads it: only the finance screens.
 *
 * Keys: `c:<cargo>` freight income · `r:<train>:<cargo>` fares by train · `s:<station>:<cargo>` fares by the station
 * that paid · `fuel: crew: wear: rep: h:<train>` a train's costs (h = loading fees) · `relay` track relaid by hand ·
 * `b:track|tunnel|station|signal|land|civic|shares|subsidy|train|sale` building and buying · `i:bonus|dividend` contract-line income ·
 * `borrowed repaid sold taxback` cash moves outside the income and cost lines.
 */
import { emptyLedgerPeriod, type DetailedPeriod, type LedgerPeriod } from "../../data/finance";
import type { GameState } from "../state";
import { YEAR_BOOKS_MAX } from "./types";

function add(period: DetailedPeriod, key: string, amount: number): void {
  const detail = (period.detail ??= {});
  detail[key] = (detail[key] ?? 0) + amount;
}

/** Books `amount` under `key` in the running month and year. */
export function note(state: GameState, key: string, amount: number): void {
  if (amount === 0) return;
  add(state.finance.thisMonth, key, amount);
  add(state.finance.thisYear, key, amount);
}

export function noteMonth(state: GameState, key: string, amount: number): void {
  add(state.finance.thisMonth, key, amount);
}

/** Moves part of what was just booked under `from` to `to` (the land inside a building bill). */
export function noteShare(state: GameState, from: string, to: string, amount: number): void {
  note(state, from, -amount);
  note(state, to, amount);
}

/** Cents are enough for a closed month, and much shorter in a save file. */
export function closeMonthDetail(period: DetailedPeriod): void {
  const detail = period.detail;
  if (!detail) return;
  for (const k of Object.keys(detail)) detail[k] = Math.round(detail[k]! * 100) / 100;
}

/** Keys that name a single train or station: too many to keep for every year. */
const PER_THING = /^(r|s|fuel|crew|wear|rep|h):/;

export function closeYearBook(state: GameState, year: number, netWorth: number): void {
  const closed = state.finance.thisYear;
  const period: DetailedPeriod = { ...emptyLedgerPeriod(), ...closed };
  for (const k of Object.keys(emptyLedgerPeriod()) as Array<keyof LedgerPeriod>)
    period[k] = Math.round(period[k]);
  delete period.detail;
  for (const [k, v] of Object.entries(closed.detail ?? {}))
    if (!PER_THING.test(k)) add(period, k, Math.round(v));
  const books = (state.finance.yearBooks ??= []);
  books.push({
    year,
    period,
    cash: Math.round(state.cash),
    loans: Math.round(state.finance.loans),
    netWorth: Math.round(netWorth),
  });
  if (books.length > YEAR_BOOKS_MAX) books.splice(0, books.length - YEAR_BOOKS_MAX);
}
