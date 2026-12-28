/** Starting conditions and difficulty multipliers (SPEC §9.1, §9.6). */

export type Difficulty = "easy" | "normal" | "hard";

export interface DifficultyDef {
  startingCash: number;
  revenueMult: number;
  buildCostMult: number;
  /** Land and way-leave price factor (Phase 30A): franchises in a hard game are scarce and landowners dig in. */
  landMult: number;
  breakdownMult: number;
  interestRate: number;
  /** Leverage premium (Phase 30A): the rate rises by `leveragePremium × (debt ÷ assets)²` — lenders price risk. */
  leveragePremium: number;
  bankruptcy: boolean;
  /** Phase 39: consecutive month-ends with cash below zero and no credit left before the company is bankrupt. */
  graceMonths: number;
  /** Phase 39: lenders' appetite — multiplies the credit limit (and the start-up floor). */
  creditMult: number;
  /** Multiplies the property and corporate income tax schedule (Hard = a heavier schedule, not lower revenue). */
  taxMult: number;
  /** Years the income tax schedule is ahead of the calendar (Hard = the state taxes railways a decade early). */
  taxYearShift: number;
  /** Phase 39 panics: chance each historical panic happens in this game, how much deeper and longer it is than the
   * base, and the credit limit left while it lasts (× the normal limit). */
  panicChance: number;
  panicDepthMult: number;
  panicDurationMult: number;
  panicCreditMult: number;
  /** Phase 44: lenders turn hard on risky leverage. Above this debt ÷ net worth (after start-up credit) they add up to
   * `riskPremiumMax` to the rate and call `RISK_CALL_MIN`..1 of the debt above the threshold each month. Infinity = off. */
  riskDebtRatio: number;
  riskPremiumMax: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyDef> = {
  easy: {
    startingCash: 1_500_000,
    revenueMult: 1.25,
    buildCostMult: 0.8,
    landMult: 0.7,
    breakdownMult: 0.5,
    interestRate: 0.04,
    leveragePremium: 0.08,
    bankruptcy: false,
    graceMonths: 4,
    creditMult: 1.5,
    taxMult: 0.6,
    taxYearShift: -10,
    panicChance: 0.5,
    panicDepthMult: 0.6,
    panicDurationMult: 0.7,
    panicCreditMult: 0.8,
    riskDebtRatio: Infinity,
    riskPremiumMax: 0,
  },
  normal: {
    startingCash: 1_000_000,
    revenueMult: 1.0,
    buildCostMult: 1.0,
    landMult: 1.0,
    breakdownMult: 1.0,
    interestRate: 0.06,
    leveragePremium: 0.12,
    bankruptcy: true,
    graceMonths: 3,
    creditMult: 1,
    taxMult: 1.0,
    taxYearShift: 0,
    panicChance: 0.8,
    panicDepthMult: 1,
    panicDurationMult: 1,
    panicCreditMult: 0.6,
    riskDebtRatio: Infinity,
    riskPremiumMax: 0,
  },
  hard: {
    startingCash: 600_000,
    revenueMult: 0.85, // 0.8 in Phase 87, 0.9 in Phase 99; Phase 106: between them, with more starting cash from 1840
    buildCostMult: 1.2,
    landMult: 1.5,
    breakdownMult: 1.5,
    interestRate: 0.08,
    leveragePremium: 0.2,
    bankruptcy: true,
    graceMonths: 2,
    creditMult: 0.6,
    taxMult: 1.6,
    taxYearShift: 10,
    panicChance: 1,
    panicDepthMult: 1.3,
    panicDurationMult: 1.25,
    panicCreditMult: 0.3,
    riskDebtRatio: 0.5,
    riskPremiumMax: 0.06,
  },
};

/** Phase 41 (PLAYTEST-4 BAL1): start cash follows the era's price level. A start before 1900 keeps the difficulty's
 * figure (1840 is unchanged, and 1900 was benched at it); later starts get a multiple, so the first line and its first
 * train cost the same share of the start cash as in 1900. Phase 109: 1950 has 3 (was 2): the first line paid quickly, but left nothing for a
 * second, and most random maps stayed at half the usual profit. Rows are [first start year, multiple], ascending. */
export const ERA_START_CASH_MULT: ReadonlyArray<readonly [number, number]> = [
  [1830, 1],
  [1930, 1.5],
  [1950, 3],
];

/** Starts in these years are called expert on the New Game screen: the Depression comes before a company has reserves. Phase 100: 1950
 * no longer is one, its mines and farms start grown (`STARTING_GROWTH_ANCHORS`) and good first lines are as common as in 1900. */
export const EXPERT_START_YEARS: readonly [number, number] = [1930, 1949];
/** Phase 99 (owner's OK): so are random maps up to this year: weak engines, and no big towns near each other as on the real maps. */
export const EXPERT_RANDOM_UNTIL = 1830;
export function isExpertStart(startYear: number, randomMap: boolean): boolean {
  const [from, to] = EXPERT_START_YEARS;
  return (startYear >= from && startYear <= to) || (randomMap && startYear <= EXPERT_RANDOM_UNTIL);
}

/** Phase 106: Hard's starting cash as a share of Normal's, by start year. Rows are [first start year, share], ascending. One figure
 * for all starts made Hard earn 66 % of Normal's on the rich maps of 1830 and 32 % in 1850, where $600k hardly pays for a first line
 * (target 40-60 %, docs/BALANCE_REPORT.md). From 1900 track and engines cost so much that Hard needs all of Normal's cash (Phase 99);
 * in 1950 the grown mines and farms make up for less (Phase 100). */
export const HARD_START_CASH_SHARE: ReadonlyArray<readonly [number, number]> = [
  [1830, 0.6],
  [1840, 0.8],
  [1900, 1],
  [1950, 0.6],
];

const rowFor = (rows: ReadonlyArray<readonly [number, number]>, year: number): number => {
  let value = rows[0]![1];
  for (const [y, v] of rows) if (year >= y) value = v;
  return value;
};

/** The cash a company starts with: the difficulty's figure (Hard: its share of Normal's) times the era's multiple. */
export function startingCashFor(difficulty: Difficulty, startYear: number): number {
  const own =
    difficulty === "hard"
      ? DIFFICULTY.normal.startingCash * rowFor(HARD_START_CASH_SHARE, startYear)
      : DIFFICULTY[difficulty].startingCash;
  return Math.round(own * rowFor(ERA_START_CASH_MULT, startYear));
}

export const DEFAULT_DIFFICULTY: Difficulty = "normal";

/** Era inflation (SPEC §9.5): all costs/revenues scale by this factor, ≈2.4× by 1950. */
export function eraInflation(year: number): number {
  return 1.0 + (year - 1830) * 0.012;
}

// --- Loans (SPEC §9.1) -------------------------------------------------------------------------

export const LOAN_INCREMENT = 100_000;
export const CREDIT_LIMIT_FRACTION = 0.5;
export const CREDIT_LIMIT_MIN = 500_000;
/** Phase 39: the `CREDIT_LIMIT_MIN` floor is start-up credit — it lasts this many months from the start of the game.
 * After that a company with no earnings and no assets has no credit, and a lender will not roll its debt over. */
export const CREDIT_STARTUP_MONTHS = 24;
/** Phase 39: lenders price weak earnings. Once the start-up credit is over, interest cover (earnings before interest ÷
 * interest at the base rate) below `INTEREST_COVER_FULL` adds up to `COVER_PREMIUM_MAX` to the rate, rising as cover falls. */
export const INTEREST_COVER_FULL = 3;
export const COVER_PREMIUM_MAX = 0.08;
/** Phase 41: the end of start-up credit is announced this many months ahead. */
export const CREDIT_STARTUP_WARNING_MONTHS = 3;
/** Phase 41: debt over the limit is announced at most once per this many days. */
export const CREDIT_OVER_LIMIT_NEWS_GAP_DAYS = 90;
/** Phase 67: loans are long-term bonds that lenders cannot call; the credit limit only limits NEW borrowing. Term in
 * years by the year of issue, rows [first year, years], ascending. Justification: 19th-century US railway first-mortgage
 * bonds ran about 20-30 years (Central Pacific 6 % of 1873 due 1892; Green Bay, Winona & St Paul 6 % firsts due 1906 and
 * 1911; Central Pacific's US-guaranteed bonds ~30 years); by the 1940s terms were "thirty and fewer years" (Cox Rail
 * bond glossary, secondary source). Weakly sourced: see PROGRESS Phase 67. Each $ is repaid in equal monthly principal
 * over the term (a sinking fund), not as one bullet, so the books need no per-bond list. */
export const LOAN_TERM_YEARS: ReadonlyArray<readonly [number, number]> = [
  [1830, 30],
  [1930, 25],
];

/** Months a bond issued in `year` runs. */
export function loanTermMonths(year: number): number {
  let years = 30;
  for (const [from, y] of LOAN_TERM_YEARS) if (year >= from) years = y;
  return years * 12;
}

/** Term given to loans in saves that predate bonds having their own schedule (Phase 67 default). */
export const LOAN_TERM_DEFAULT_MONTHS = 30 * 12;
/** Credit from earnings (Phase 30A): lenders lend against cash flow, not only against what the company owns. The
 * limit is the lower of `CREDIT_LIMIT_FRACTION` of net worth and `CREDIT_LIMIT_EARNINGS_MULT` × the last twelve
 * months' operating profit before interest (the interest cover a lender wants), but never below `CREDIT_LIMIT_MIN`. */
export const CREDIT_LIMIT_EARNINGS_MULT = 5;

// --- Bankruptcy (SPEC §9.4) ---------------------------------------------------------------------

// --- Net worth (SPEC §9.3) ----------------------------------------------------------------------

/** Fraction of cumulative track/station/improvement build cost counted toward net worth. */
export const NET_WORTH_CONSTRUCTION_FRACTION = 0.5;
export const LOCO_DEPRECIATION_PER_YEAR = 0.05;
export const LOCO_DEPRECIATION_MIN_FRACTION = 0.1;

// --- Ledger (SPEC §9.2) --------------------------------------------------------------------------

/** Revenue/expense totals tracked per month and rolled up per year. "freight" bundles every
 * non-passenger/mail cargo's revenue — the 800×360 finance panel doesn't have room for a per-cargo
 * breakdown, a deviation from SPEC §9.2's "(per cargo type)" note (see PROGRESS.md). */
export interface LedgerPeriod {
  passengers: number;
  mail: number;
  freight: number;
  /** Phase 47: contract rewards (delivery, service, rescue). Outside income tax and the credit limit, see `ledgerTradeProfit`. */
  contracts: number;
  /** Phase 47: contract failure penalties. */
  contractPenalty: number;
  /** Fuel, oil and servicing of the locomotives. */
  trainMaintenance: number;
  /** Wages of train crews (Economic model v2). */
  crewWages: number;
  trackMaintenance: number;
  /** Phase 59: the head office, charged as a share of the other running costs (`GENERAL_ADMIN_MARKUP`). */
  administration: number;
  /** Wear of the rails from the trains that ran on them (Economic model v2). */
  trackWear: number;
  stationMaintenance: number;
  /** Local property tax on track, stations and improvements (Economic model v2). */
  propertyTax: number;
  /** Corporate income tax, charged at the year's end (Economic model v2). */
  incomeTax: number;
  breakdownRepairs: number;
  interest: number;
  construction: number;
  rollingStock: number;
}

/** Phase 114: a period that also says what its lines are made of, and holds the cash moves outside them (keys:
 * src/sim/finance/books.ts). The game itself never reads `detail`; absent in older saves. */
export interface DetailedPeriod extends LedgerPeriod {
  detail?: Record<string, number>;
}

export function emptyLedgerPeriod(): LedgerPeriod {
  return {
    passengers: 0,
    mail: 0,
    freight: 0,
    contracts: 0,
    contractPenalty: 0,
    trainMaintenance: 0,
    crewWages: 0,
    trackMaintenance: 0,
    administration: 0,
    trackWear: 0,
    stationMaintenance: 0,
    propertyTax: 0,
    incomeTax: 0,
    breakdownRepairs: 0,
    interest: 0,
    construction: 0,
    rollingStock: 0,
  };
}

export function addLedgerPeriods(a: DetailedPeriod, b: DetailedPeriod): DetailedPeriod {
  const result: DetailedPeriod = { ...a };
  for (const key of Object.keys(emptyLedgerPeriod()) as Array<keyof LedgerPeriod>)
    result[key] += b[key];
  if (a.detail || b.detail) {
    const detail = { ...a.detail };
    for (const [k, v] of Object.entries(b.detail ?? {})) detail[k] = (detail[k] ?? 0) + v;
    result.detail = detail;
  }
  return result;
}

/** Income from hauling alone (what is taxed and what lenders look at). */
export function ledgerTradeRevenue(p: LedgerPeriod): number {
  return p.passengers + p.mail + p.freight;
}

/** All income: hauling plus contract rewards (Phase 47). */
export function ledgerRevenue(p: LedgerPeriod): number {
  return ledgerTradeRevenue(p) + p.contracts;
}

/** Recurring costs of running the railway (SPEC §9.2, Phase 24A "operating" view). */
export function ledgerOperatingCosts(p: LedgerPeriod): number {
  return (
    p.trainMaintenance +
    p.crewWages +
    p.trackMaintenance +
    p.administration +
    p.trackWear +
    p.stationMaintenance +
    p.propertyTax +
    p.breakdownRepairs +
    p.interest +
    p.contractPenalty
  );
}

/** One-off capital spending: track, stations, improvements and trains. */
export function ledgerInvestments(p: LedgerPeriod): number {
  return p.construction + p.rollingStock;
}

/** Revenue minus operating costs — what the railway earns before investing (Phase 24A). */
export function ledgerOperatingProfit(p: LedgerPeriod): number {
  return ledgerRevenue(p) - ledgerOperatingCosts(p);
}

/** Operating profit from hauling only: the base of income tax and of the credit limit. Contract rewards and penalties
 * are outside both (Phase 47: booking them did not change the economy). */
export function ledgerTradeProfit(p: LedgerPeriod): number {
  return ledgerOperatingProfit(p) - p.contracts + p.contractPenalty;
}

/** How many completed months the operating view averages over. */
export const OPERATING_HISTORY_MONTHS = 12;

export function ledgerExpenses(p: LedgerPeriod): number {
  return ledgerOperatingCosts(p) + p.incomeTax + ledgerInvestments(p);
}

export function ledgerNetProfit(p: LedgerPeriod): number {
  return ledgerRevenue(p) - ledgerExpenses(p);
}
