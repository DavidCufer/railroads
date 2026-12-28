/** Runtime finance state (SPEC §9) living in `GameState.finance` — balance numbers/ledger shape
 * are in src/data/finance.ts, this is just the mutable state built from them. */
import { emptyLedgerPeriod, type DetailedPeriod } from "../../data/finance";

export interface NetWorthSample {
  tick: number;
  cash: number;
  netWorth: number;
  /** Phase 114: debt at that month's end; absent in older saves. */
  loans?: number;
}

/** Phase 114: one closed year, for the statement and "where did my cash go". Cash, loans and net worth are the
 * year's closing figures. */
export interface YearBook {
  year: number;
  period: DetailedPeriod;
  cash: number;
  loans: number;
  netWorth: number;
}

export const YEAR_BOOKS_MAX = 40;

export interface FinanceState {
  loans: number;
  /** Phase 39: monthly principal due on the bonds (each loan repays over `LOAN_TERM_MONTHS`). Absent in older saves
   * and in states whose `loans` were set directly: then it is `loans ÷ LOAN_TERM_MONTHS`. */
  amortMonthly?: number;
  /** Running total of currently-standing track/station/improvement build cost (SPEC §9.3's "50% of
   * (track + station + improvement build cost)") — added to on build/upgrade, subtracted from on
   * bulldoze, in src/sim/commands.ts. */
  capitalInvested: number;
  /** Phase 30A: land and way-leave bought so far (part of `capitalInvested`). Absent in older saves = 0. */
  landSpent?: number;
  /** Phase 30A: land credit from completed goals still to be used against land bills, and the total ever granted. */
  landCredit?: number;
  landCreditGranted?: number;
  thisMonth: DetailedPeriod;
  thisYear: DetailedPeriod;
  lastYear: DetailedPeriod;
  /** The last `OPERATING_HISTORY_MONTHS` completed months, oldest first (Phase 24A operating view). */
  monthHistory: DetailedPeriod[];
  /** Monthly cash/net-worth samples for the finance panel's line chart (SPEC §10.2). Capped so a
   * very long game doesn't grow this unboundedly. */
  netWorthHistory: NetWorthSample[];
  /** Phase 114: the last `YEAR_BOOKS_MAX` closed years, oldest first; absent in older saves. */
  yearBooks?: YearBook[];
  /** Operating losses from earlier years not yet set against profit for income tax (Economic model v2); absent
   * in older saves. */
  taxLossCarry?: number;
  /** Provisional income tax already set aside this year (Phase 30B); absent in older saves (= 0). */
  taxPaidThisYear?: number;
  /** Consecutive month-ends closed with cash < 0 and no credit left (SPEC §9.4). */
  negativeCashMonths: number;
  bankrupt: boolean;
}

export const NET_WORTH_HISTORY_MAX_SAMPLES = 480; // 40 years of monthly samples

export function createFinanceState(): FinanceState {
  return {
    loans: 0,
    capitalInvested: 0,
    thisMonth: emptyLedgerPeriod(),
    thisYear: emptyLedgerPeriod(),
    lastYear: emptyLedgerPeriod(),
    monthHistory: [],
    netWorthHistory: [],
    negativeCashMonths: 0,
    bankrupt: false,
  };
}
