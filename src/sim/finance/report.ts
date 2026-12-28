/**
 * Phase 114: what the finance screens show, worked out from the ledger and its `detail` (books.ts). Pure reading.
 * Every split adds up to the figure it splits: what cannot be attributed is a row of its own.
 */
import {
  addLedgerPeriods,
  emptyLedgerPeriod,
  ledgerInvestments,
  ledgerOperatingCosts,
  ledgerRevenue,
  ledgerTradeRevenue,
  type DetailedPeriod,
} from "../../data/finance";
import type { CargoType } from "../../data/cargo";
import type { GameState } from "../state";
import { DAYS_PER_MONTH, DAYS_PER_YEAR, HOURS_PER_DAY } from "../time";
import { booksStartTick } from "../trains/profit";
import type { Train } from "../trains/types";
import { lineKey, LINE_TARGET_LOAD, trainsNeeded } from "./lines";

export type Span = "last12" | "year" | "lastYear";

export interface Item {
  id: string;
  value: number;
}

const MONTH_TICKS = HOURS_PER_DAY * DAYS_PER_MONTH;
const det = (p: DetailedPeriod, key: string): number => p.detail?.[key] ?? 0;
const sum = (items: readonly { value: number }[]): number => items.reduce((a, i) => a + i.value, 0);
/** `addLedgerPeriods` over many, adding into one table (a copy per step costs too much with a hundred trains). */
function total(periods: readonly DetailedPeriod[]): DetailedPeriod {
  const detail: Record<string, number> = {};
  let sums: DetailedPeriod = emptyLedgerPeriod();
  for (const { detail: d, ...lines } of periods) {
    sums = addLedgerPeriods(sums, lines);
    for (const k in d) detail[k] = (detail[k] ?? 0) + d[k]!;
  }
  return { ...sums, detail };
}

/** Closed months only change at a month end (or an undo, which moves the construction figure). */
const last12 = new WeakMap<DetailedPeriod, { build: number; period: DetailedPeriod }>();
function lastTwelve(months: readonly DetailedPeriod[]): DetailedPeriod {
  const newest = months[months.length - 1]!;
  const build = months.reduce((a, m) => a + ledgerInvestments(m), 0);
  const hit = last12.get(newest);
  if (hit && hit.build === build) return hit.period;
  const period = total(months);
  last12.set(newest, { build, period });
  return period;
}
/** Largest first, nothing that would read as $0. */
const tidy = (items: Item[]): Item[] =>
  items.filter((i) => Math.abs(i.value) >= 0.5).sort((a, b) => b.value - a.value);
/** `items` plus a row for whatever of `whole` they do not explain. */
function withRest(items: Item[], whole: number, restId: string): Item[] {
  const rest = whole - sum(items);
  return tidy(Math.abs(rest) >= 0.5 ? [...items, { id: restId, value: rest }] : items);
}

// --- Periods ---------------------------------------------------------------------------------------------------------

export interface SpanData {
  period: DetailedPeriod;
  /** Months of figures behind it. */
  months: number;
  /** A "last 12 months" that has fewer. */
  soFar: boolean;
}

/** The earnings window: the last 12 completed months (the month so far while none has closed: running costs are only
 * charged at month end, so a part month beside full ones would flatter the result). */
export function spanData(state: GameState, span: Span): SpanData {
  const f = state.finance;
  if (span === "lastYear") return { period: f.lastYear, months: 12, soFar: false };
  if (span === "year") {
    const inYear = state.ticks % (HOURS_PER_DAY * DAYS_PER_YEAR);
    return { period: f.thisYear, months: Math.ceil(inYear / MONTH_TICKS), soFar: true };
  }
  const n = f.monthHistory.length;
  if (n === 0) return { period: f.thisMonth, months: 0, soFar: true };
  return { period: lastTwelve(f.monthHistory), months: n, soFar: n < 12 };
}

export interface Totals {
  income: number;
  running: number;
  build: number;
  /** income − running: what the railway earns (loading fees, tax and interest paid). */
  profit: number;
  left: number;
}

export function totalsOf(p: DetailedPeriod): Totals {
  const income = ledgerRevenue(p);
  const running = ledgerOperatingCosts(p) + p.incomeTax;
  const build = ledgerInvestments(p);
  return { income, running, build, profit: income - running, left: income - running - build };
}

/** Average earnings a month over the last three completed months; undefined before the first, and for a company that does
 * nothing yet. */
export function monthlyTrend(state: GameState): number | undefined {
  const last = state.finance.monthHistory.slice(-3);
  if (last.length === 0) return undefined;
  const mean = last.reduce((a, p) => a + totalsOf(p).profit, 0) / last.length;
  return Math.abs(mean) < 1 ? undefined : mean;
}

// --- The three blocks ------------------------------------------------------------------------------------------------

export function incomeItems(p: DetailedPeriod): Item[] {
  const freight: Item[] = Object.entries(p.detail ?? {})
    .filter(([k]) => k.startsWith("c:"))
    .map(([id, value]) => ({ id, value }));
  const extra: Item[] = ["i:bonus", "i:dividend"].map((id) => ({ id, value: det(p, id) }));
  return tidy([
    { id: "passengers", value: p.passengers },
    { id: "mail", value: p.mail },
    ...withRest(freight, p.freight, "freight"),
    ...withRest(tidy(extra), p.contracts, "contracts"),
  ]);
}

export function runningItems(p: DetailedPeriod): Item[] {
  return tidy([
    { id: "fuel", value: p.trainMaintenance },
    { id: "crew", value: p.crewWages },
    { id: "track", value: p.trackMaintenance + p.trackWear },
    { id: "stations", value: p.stationMaintenance },
    { id: "repairs", value: p.breakdownRepairs },
    { id: "office", value: p.administration },
    { id: "taxes", value: p.propertyTax + p.incomeTax },
    { id: "interest", value: p.interest },
    { id: "penalty", value: p.contractPenalty },
  ]);
}

export const BUILD_KEYS = [
  "b:track",
  "b:tunnel",
  "b:station",
  "b:signal",
  "b:land",
  "b:civic",
  "b:shares",
  "b:subsidy",
  "b:train",
  "b:sale",
] as const;

export function buildItems(p: DetailedPeriod): Item[] {
  return withRest(
    BUILD_KEYS.map((id) => ({ id, value: det(p, id) })),
    ledgerInvestments(p),
    "b:other",
  );
}

// --- Behind a figure -------------------------------------------------------------------------------------------------

/** Values of the `detail` keys `prefix<id>...`, added up per id. */
function byId(p: DetailedPeriod, prefix: string, cargo?: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const [k, v] of Object.entries(p.detail ?? {})) {
    if (!k.startsWith(prefix)) continue;
    const [id, c] = k.slice(prefix.length).split(":");
    if (cargo !== undefined && c !== cargo) continue;
    out.set(Number(id), (out.get(Number(id)) ?? 0) + v);
  }
  return out;
}

const stopsOf = (t: Train): number[] => [...new Set(t.orders.map((o) => o.stationId))];

/** The line a train runs, or undefined with fewer than two stops. */
function lineOf(t: Train): string | undefined {
  const stops = stopsOf(t);
  return stops.length < 2 ? undefined : lineKey(stops);
}

/** Splits a cargo's fares (`passengers`, `mail`, `c:coal`) by the line whose trains earned them (`line:<key>`, `idle`,
 * `sold`) and by the station that paid (`st:<id>`). */
export function incomeSplit(
  state: GameState,
  p: DetailedPeriod,
  id: string,
): { lines: Item[]; stations: Item[] } {
  const cargo = id.startsWith("c:") ? id.slice(2) : id;
  const whole = incomeItems(p).find((i) => i.id === id)?.value ?? 0;
  const trains = new Map(state.trains.map((t) => [t.id, t]));
  const lines = new Map<string, number>();
  for (const [trainId, v] of byId(p, "r:", cargo)) {
    const t = trains.get(trainId);
    const line = t && lineOf(t);
    const key = !t ? "sold" : line === undefined ? "idle" : `line:${line}`;
    lines.set(key, (lines.get(key) ?? 0) + v);
  }
  const stations = [...byId(p, "s:", cargo)].map(([st, value]) => ({ id: `st:${st}`, value }));
  return {
    lines: withRest(
      [...lines].map(([key, value]) => ({ id: key, value })),
      whole,
      "other",
    ),
    stations: withRest(stations, whole, "other"),
  };
}

/** Splits a running cost by its parts and by the train that caused it (`t:<id>`, `sold`); either may be empty. */
export function costSplit(
  state: GameState,
  p: DetailedPeriod,
  id: string,
): { parts: Item[]; trains: Item[] } {
  const whole = runningItems(p).find((i) => i.id === id)?.value ?? 0;
  const prefix = { fuel: "fuel:", crew: "crew:", track: "wear:", repairs: "rep:" }[id];
  let trains: Item[] = [];
  if (prefix) {
    const alive = new Set(state.trains.map((t) => t.id));
    let sold = 0;
    for (const [trainId, value] of byId(p, prefix)) {
      if (alive.has(trainId)) trains.push({ id: `t:${trainId}`, value });
      else sold += value;
    }
    if (sold) trains.push({ id: "sold", value: sold });
    trains = withRest(trains, whole, id === "track" ? "upkeepShared" : "other");
  }
  let parts: Item[] = [];
  if (id === "track")
    parts = tidy([
      { id: "upkeep", value: p.trackMaintenance },
      { id: "wear", value: p.trackWear },
    ]);
  else if (id === "stations") {
    const handling = sum([...byId(p, "h:")].map(([, value]) => ({ value })));
    parts = withRest(tidy([{ id: "handling", value: handling }]), whole, "stationUpkeep");
  } else if (id === "taxes")
    parts = tidy([
      { id: "propertyTax", value: p.propertyTax },
      { id: "incomeTax", value: p.incomeTax },
    ]);
  return { parts, trains };
}

export interface Books {
  income: number;
  costs: number;
  profit: number;
}

export interface LineRow extends Books {
  key: string;
  stationIds: number[];
  trainIds: number[];
}

/** A train's own fares and costs (fuel, crew, wear, repairs, loading fees), for every train with figures. */
function trainBooksOf(p: DetailedPeriod): Map<number, Books> {
  // the running month and year change under us, so the key is the period and what it totals
  const mark = ledgerRevenue(p) + ledgerOperatingCosts(p);
  const hit = booksCache.get(p);
  if (hit && hit.mark === mark) return new Map(hit.books);
  const out = new Map<number, Books>();
  const add = (id: number, income: number, costs: number): void => {
    const b = out.get(id) ?? { income: 0, costs: 0, profit: 0 };
    out.set(id, {
      income: b.income + income,
      costs: b.costs + costs,
      profit: b.profit + income - costs,
    });
  };
  for (const [id, v] of byId(p, "r:")) add(id, v, 0);
  for (const prefix of ["fuel:", "crew:", "wear:", "rep:", "h:"])
    for (const [id, v] of byId(p, prefix)) add(id, 0, v);
  booksCache.set(p, { mark, books: out });
  return new Map(out);
}
const booksCache = new WeakMap<DetailedPeriod, { mark: number; books: Map<number, Books> }>();

export interface Winners {
  rows: LineRow[];
  /** Rows that belong to no line or train, so that rows + extras = `totalsOf(p).profit`. */
  extras: Item[];
}

function extrasOf(p: DetailedPeriod, rows: readonly Books[]): Item[] {
  const t = totalsOf(p);
  const income = rows.reduce((a, r) => a + r.income, 0);
  const costs = rows.reduce((a, r) => a + r.costs, 0);
  return tidy([
    { id: "contracts", value: p.contracts },
    { id: "untied", value: ledgerTradeRevenue(p) - income },
    { id: "shared", value: -(t.running - costs) },
  ]);
}

/** Lines, worst first. Trains off any line and trains since sold get rows of their own (`idle`, `sold`). */
export function lineWinners(state: GameState, p: DetailedPeriod): Winners {
  const books = trainBooksOf(p);
  const rows = new Map<string, LineRow>();
  const row = (key: string, stationIds: number[]): LineRow => {
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { key, stationIds, trainIds: [], income: 0, costs: 0, profit: 0 }));
    return r;
  };
  const put = (r: LineRow, b: Books | undefined): void => {
    r.income += b?.income ?? 0;
    r.costs += b?.costs ?? 0;
    r.profit += b?.profit ?? 0;
  };
  for (const t of state.trains) {
    const key = lineOf(t);
    const b = books.get(t.id);
    books.delete(t.id);
    if (key === undefined && !b) continue;
    const r = row(key ?? "idle", key === undefined ? [] : stopsOf(t));
    r.trainIds.push(t.id);
    put(r, b);
  }
  for (const b of books.values()) put(row("sold", []), b);
  const list = [...rows.values()].sort((a, b) => a.profit - b.profit);
  return { rows: list, extras: extrasOf(p, list) };
}

export interface TrainRow extends Books {
  /** Undefined: trains since sold, added together. */
  trainId: number | undefined;
}

export function trainWinners(
  state: GameState,
  p: DetailedPeriod,
): { rows: TrainRow[]; extras: Item[] } {
  const books = trainBooksOf(p);
  const rows: TrainRow[] = state.trains.map((t) => {
    const b = books.get(t.id) ?? { income: 0, costs: 0, profit: 0 };
    books.delete(t.id);
    return { trainId: t.id, ...b };
  });
  if (books.size > 0) {
    const sold = { trainId: undefined, income: 0, costs: 0, profit: 0 };
    for (const b of books.values()) {
      sold.income += b.income;
      sold.costs += b.costs;
      sold.profit += b.profit;
    }
    rows.push(sold);
  }
  rows.sort((a, b) => a.profit - b.profit);
  return { rows, extras: extrasOf(p, rows) };
}

/** Fares paid at each station, with a row for what is tied to none; adds up to the hauling income. */
export function stationEarnings(p: DetailedPeriod): Item[] {
  const rows = [...byId(p, "s:")].map(([st, value]) => ({ id: `st:${st}`, value }));
  return withRest(rows, ledgerTradeRevenue(p), "other");
}

// --- Why a line loses ------------------------------------------------------------------------------------------------

export type LossReason =
  | { kind: "noCars" | "stuck" | "noDelivery" | "repairs" | "wages" | "fuel"; trainId: number }
  | { kind: "new"; months: number; trainId: number }
  | { kind: "tooMany"; needed: number; trainId: number }
  | { kind: "empty"; percent: number; trainId: number };

/** One plain reason for a losing line, from its trains and figures, and the train to open to do something about it. */
export function lossReason(
  state: GameState,
  p: DetailedPeriod,
  trainIds: readonly number[],
): LossReason | undefined {
  const trains = state.trains.filter((t) => trainIds.includes(t.id));
  const first = trains[0];
  if (!first) return undefined;
  const trainId = first.id;
  const bare = trains.find((t) => t.cars.length === 0);
  if (bare) return { kind: "noCars", trainId: bare.id };
  const age = Math.max(...trains.map((t) => state.ticks - booksStartTick(t)));
  if (age < 3 * MONTH_TICKS)
    return { kind: "new", months: Math.max(1, Math.round(age / MONTH_TICKS)), trainId };
  const stuck = trains.find((t) => t.status === "stuck");
  if (stuck) return { kind: "stuck", trainId: stuck.id };
  const books = trainBooksOf(p);
  const part = (prefix: string): number =>
    trains.reduce((a, t) => a + det(p, `${prefix}${t.id}`), 0);
  const income = trains.reduce((a, t) => a + (books.get(t.id)?.income ?? 0), 0);
  const costs = trains.reduce((a, t) => a + (books.get(t.id)?.costs ?? 0), 0);
  if (income < 0.5) return { kind: "noDelivery", trainId };
  const needed = trainsNeeded(state, trainIds);
  if (needed !== undefined && needed < trains.length) return { kind: "tooMany", needed, trainId };
  const loads = trains.flatMap((t) => (t.loadShare === undefined ? [] : [t.loadShare]));
  const load = loads.length ? loads.reduce((a, b) => a + b, 0) / loads.length : undefined;
  if (load !== undefined && load < LINE_TARGET_LOAD * 0.66)
    return { kind: "empty", percent: Math.round((1 - load) * 100), trainId };
  if (part("rep:") > costs * 0.3) return { kind: "repairs", trainId };
  return { kind: part("crew:") >= part("fuel:") ? "wages" : "fuel", trainId };
}

// --- Cash ------------------------------------------------------------------------------------------------------------

export interface CashFlow {
  /** Undefined where no record of it was kept. */
  start: number | undefined;
  end: number | undefined;
  income: number;
  running: number;
  build: number;
  borrowed: number;
  repaid: number;
  /** Refunds for what was pulled down or sold off, and tax paid back. */
  refunds: number;
  /** Whatever the records do not explain (saves from before the records). */
  other: number;
  /** "Last 12 months" only: cash moved since the last month closed (not in the figures above). */
  thisMonth?: number;
}

/** Start + in − out − building + borrowed − repaid (+ this month) = end. "Last 12 months" is the same window as
 * `spanData`; what has moved since is `thisMonth`. */
export function cashFlow(state: GameState, span: Span): CashFlow {
  const f = state.finance;
  const years = f.yearBooks ?? [];
  const samples = f.netWorthHistory;
  let p: DetailedPeriod;
  let start: number | undefined;
  let end: number | undefined = state.cash;
  let closed: number | undefined; // cash when the last month closed
  if (span === "last12") {
    const n = f.monthHistory.length;
    p = spanData(state, span).period;
    closed = n > 0 ? samples[samples.length - 1]?.cash : undefined;
    start = closed === undefined ? undefined : samples[samples.length - 1 - n]?.cash;
  } else if (span === "year") {
    p = f.thisYear;
    start = years[years.length - 1]?.cash;
  } else {
    p = f.lastYear;
    end = years[years.length - 1]?.cash;
    start = years[years.length - 2]?.cash;
  }
  const t = totalsOf(p);
  const borrowed = det(p, "borrowed");
  const repaid = det(p, "repaid");
  const refunds = det(p, "sold") + det(p, "taxback");
  const flow = t.left + borrowed - repaid + refunds;
  const upTo = closed ?? end;
  if (start === undefined && upTo !== undefined) start = upTo - flow;
  const other = start === undefined || upTo === undefined ? 0 : upTo - start - flow;
  return {
    start,
    end,
    income: t.income,
    running: t.running,
    build: t.build,
    borrowed,
    repaid,
    refunds,
    other,
    ...(closed === undefined ? {} : { thisMonth: state.cash - closed }),
  };
}

/** Cash moved since this month began. */
export function cashThisMonth(state: GameState): number | undefined {
  const last = state.finance.netWorthHistory[state.finance.netWorthHistory.length - 1];
  return last ? state.cash - last.cash : undefined;
}

// --- The statement ---------------------------------------------------------------------------------------------------

export interface Column {
  year: number;
  /** 1–12, or undefined for a whole year. */
  month: number | undefined;
  period: DetailedPeriod;
  cash: number | undefined;
  loans: number | undefined;
  netWorth: number | undefined;
}

/** The last twelve months and this one, newest first. */
export function monthColumns(state: GameState): Column[] {
  const f = state.finance;
  const now = Math.floor(state.ticks / MONTH_TICKS);
  const perYear = DAYS_PER_YEAR / DAYS_PER_MONTH;
  const at = (i: number): { year: number; month: number } => ({
    year: state.startYear + Math.floor(i / perYear),
    month: (i % perYear) + 1,
  });
  const done = f.monthHistory.map((period, i): Column => {
    const back = f.monthHistory.length - i;
    const s = f.netWorthHistory[f.netWorthHistory.length - back];
    return { ...at(now - back), period, cash: s?.cash, loans: s?.loans, netWorth: s?.netWorth };
  });
  done.push({
    ...at(now),
    period: f.thisMonth,
    cash: state.cash,
    loans: f.loans,
    netWorth: undefined,
  });
  return done.reverse();
}

/** Closed years and this one, newest first. An older save knows only last year. */
export function yearColumns(state: GameState): Column[] {
  const f = state.finance;
  const year = state.startYear + Math.floor(state.ticks / (HOURS_PER_DAY * DAYS_PER_YEAR));
  const closed = (f.yearBooks ?? []).map((b): Column => ({
    year: b.year,
    month: undefined,
    period: b.period,
    cash: b.cash,
    loans: b.loans,
    netWorth: b.netWorth,
  }));
  if (closed.length === 0 && ledgerRevenue(f.lastYear) + ledgerOperatingCosts(f.lastYear) > 0)
    closed.push({
      year: year - 1,
      month: undefined,
      period: f.lastYear,
      cash: undefined,
      loans: undefined,
      netWorth: undefined,
    });
  closed.push({
    year,
    month: undefined,
    period: f.thisYear,
    cash: state.cash,
    loans: f.loans,
    netWorth: undefined,
  });
  return closed.reverse();
}

export function cargoOfItem(id: string): CargoType | undefined {
  if (id === "passengers" || id === "mail") return id;
  return id.startsWith("c:") ? (id.slice(2) as CargoType) : undefined;
}
