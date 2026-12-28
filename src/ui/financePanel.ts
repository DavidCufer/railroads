/**
 * Finance panel (Phase 114). Three tabs: **Money** (the headline and money in / running costs / building on one scale),
 * **Winners & losers** (lines, trains, stations, cargo) and **Statement** (table and chart over time). Every figure opens
 * what is behind it; the header's back button and Android back step out again. Borrow, Repay and the Yearly Report stay
 * in the footer.
 */
import { LOAN_INCREMENT, type DetailedPeriod } from "../data/finance";
import { creditLimit, repayLoan, takeLoan } from "../sim/commands";
import { creditTerms, currentLoanTermMonths, firstYearLoanCost } from "../sim/finance/credit";
import { netWorth } from "../sim/finance/ledger";
import {
  cargoOfItem,
  cashFlow,
  cashThisMonth,
  costSplit,
  incomeItems,
  incomeSplit,
  lineWinners,
  lossReason,
  monthColumns,
  spanData,
  stationEarnings,
  totalsOf,
  trainWinners,
  yearColumns,
  type Column,
  type Item,
  type Span,
} from "../sim/finance/report";
import type { GameState } from "../sim/state";
import { calendarFromTicks, HOURS_PER_DAY, MONTH_NAMES } from "../sim/time";
import { boardRow } from "./boardPanel";
import { footerButton } from "./components/footer";
import { meter } from "./components/meter";
import { statRow, statTile } from "./components/statTile";
import { lineChart } from "./financeCharts";
import { financeStrings as F, lossReasonText } from "./financeStrings";
import {
  amount,
  barRow,
  BLOCK_TITLE,
  BLOCK_TONE,
  blockItems,
  blockTotal,
  itemIcon,
  itemLabel,
  signed,
  threeBlocks,
  type BarRow,
  type Block,
  type Tone,
} from "./financeViews";
import { formatMoney, formatYearly } from "./format";
import { h } from "./h";
import { icon } from "./icons";
import { openPanel } from "./panel";
import { panelStrings } from "./panelStrings";
import { strings } from "./strings";
import { showToast } from "./toast";
import { yearReportBadge } from "./yearReportBadge";
import { openYearlyReport } from "./yearlyReport";

export interface FinanceHandlers {
  openTrain: (trainId: number) => void;
  openStation: (stationId: number) => void;
}

type Tab = "money" | "winners" | "statement";
type By = "lines" | "trains" | "stations" | "cargo";
type View =
  | { kind: "block"; block: Block }
  | { kind: "item"; block: Block; id: string }
  | { kind: "line"; key: string }
  | { kind: "cash" };

const SPANS: readonly Span[] = ["last12", "year", "lastYear"];

function segmented<T extends string>(
  options: ReadonlyArray<readonly [T, string]>,
  active: T,
  onPick: (id: T) => void,
  className = "",
): HTMLElement {
  return h(
    "div",
    { className: `segmented-row fin-seg ${className}`, role: "tablist" },
    ...options.map(([id, label]) =>
      h(
        "button",
        {
          className: `segmented-btn${id === active ? " active" : ""}`,
          role: "tab",
          "aria-selected": String(id === active),
          onClick: () => onPick(id),
        },
        label,
      ),
    ),
  );
}

const sectionTitle = (text: string): HTMLElement =>
  h("div", { className: "panel-section-title" }, text);

export function openFinancePanel(
  container: HTMLElement,
  state: GameState,
  handlers?: FinanceHandlers,
): void {
  let tab: Tab = "money";
  let span: Span = "last12";
  let by: By = "lines";
  let unit: "months" | "years" = "months";
  let shape: "table" | "chart" = "table";
  let series: "earnings" | "wealth" = "earnings";
  let picked: number | undefined;
  let tableScroll = 0;
  /** The screens above the tab, deepest last, each with the scroll to return to. */
  const stack: Array<{ view: View; scroll: number }> = [];
  let restore: number | undefined;

  const scrollNow = (): number => container.querySelector(".fin-panel .panel-body")?.scrollTop ?? 0;
  const push = (view: View): void => {
    stack.push({ view, scroll: scrollNow() });
    render();
  };
  const back = (): void => {
    restore = stack.pop()?.scroll;
    render();
  };

  const trainName = (id: number): string =>
    state.trains.find((t) => t.id === id)?.name ?? F.items["sold"]!;
  const stationName = (id: number): string =>
    state.stations.find((s) => s.id === id)?.name ?? strings.fallback.station;
  const lineName = (stationIds: readonly number[]): string =>
    stationIds.map(stationName).join(" – ");

  /** Name, icon and tap target of a split's row. */
  function splitRow(item: Item, tone: Tone, p: DetailedPeriod): BarRow {
    const base = { value: item.value, tone };
    const [kind, rest = ""] = [item.id.split(":")[0]!, item.id.slice(item.id.indexOf(":") + 1)];
    if (kind === "t")
      return {
        ...base,
        iconNode: icon("trains", "icon-sm fin-icon"),
        label: trainName(Number(rest)),
        onClick: handlers && (() => handlers.openTrain(Number(rest))),
      };
    if (kind === "st")
      return {
        ...base,
        iconNode: icon("station", "icon-sm fin-icon"),
        label: stationName(Number(rest)),
        onClick: handlers && (() => handlers.openStation(Number(rest))),
      };
    if (kind === "line") {
      const line = lineWinners(state, p).rows.find((r) => r.key === rest);
      return {
        ...base,
        iconNode: icon("track", "icon-sm fin-icon"),
        label: lineName(line?.stationIds ?? []),
        onClick: () => push({ kind: "line", key: rest }),
      };
    }
    return { ...base, iconNode: itemIcon(item.id), label: itemLabel(item.id) };
  }

  function barList(rows: BarRow[], scale?: number): HTMLElement {
    const max = scale ?? Math.max(1, ...rows.map((r) => Math.abs(r.value)));
    return h(
      "div",
      { className: "fin-list" },
      rows.length === 0 ? h("div", { className: "fin-more" }, F.none) : null,
      ...rows.map((r) => barRow(r, max)),
    );
  }

  /** The same figure over the three periods; tapping one switches the screen to it. */
  function compare(value: (p: DetailedPeriod) => number, tone: Tone): HTMLElement {
    return h(
      "div",
      { className: "fin-compare" },
      ...SPANS.map((s) =>
        h(
          "button",
          {
            className: `fin-compare-cell${s === span ? " active" : ""}`,
            "data-testid": `fin-compare-${s}`,
            onClick: () => {
              span = s;
              render();
            },
          },
          h("span", null, F.spans[s]),
          h("b", { className: `tone-${tone}` }, amount(value(spanData(state, s).period), tone)),
        ),
      ),
    );
  }

  // --- Money ---------------------------------------------------------------------------------------------------------

  function headline(): HTMLElement {
    const data = spanData(state, span);
    const t = totalsOf(data.period);
    const lose = t.profit < 0;
    const money = formatMoney(Math.abs(t.profit));
    const year = calendarFromTicks(state.startYear, state.ticks).year;
    const text =
      Math.abs(t.profit) < 0.5 && t.income < 0.5
        ? F.earn.nothing
        : span === "year"
          ? F.earn.year(money, lose)
          : span === "lastYear"
            ? F.earn.lastYear(year - 1, money, lose)
            : data.soFar
              ? F.earn.last12(money, lose)
              : F.earn.full(money, lose);
    return h(
      "div",
      { className: `operating fin-head ${lose ? "tone-signal" : "tone-go"}` },
      h(
        "span",
        { className: "operating-headline" },
        icon(lose ? "arrowDown" : "arrowUp", "icon-sm"),
        h("b", { className: "operating-value" }, text),
      ),
      h(
        "span",
        { className: "fin-head-note" },
        span === "last12" && data.soFar ? F.soFar(data.months) : F.afterBuilding(signed(t.left)),
      ),
    );
  }

  function moneyTab(): Node[] {
    const limit = creditLimit(state);
    const loans = state.finance.loans;
    const month = cashThisMonth(state);
    const rate = creditTerms(state, netWorth(state)).rate;
    const mapRates = Math.round(((state.rateLevel ?? 1) - 1) * 100);
    const board = boardRow(container, state);
    return [
      headline(),
      threeBlocks(spanData(state, span).period, (block) => push({ kind: "block", block })),
      h(
        "button",
        { className: "fin-cash", "data-testid": "fin-cash", onClick: () => push({ kind: "cash" }) },
        statRow(
          statTile({
            icon: "coin",
            value: formatMoney(state.cash),
            caption: strings.finance.cash,
            tone: state.cash < 0 ? "signal" : "brass",
          }),
          statTile({
            icon: "trendUp",
            value: formatMoney(netWorth(state)),
            caption: strings.finance.netWorth,
          }),
        ),
        h(
          "span",
          { className: "fin-cash-link" },
          F.cashThisMonth(signed(month ?? 0)),
          icon("chevronRight", "icon-xs"),
        ),
      ),
      h(
        "div",
        { className: "credit-row", title: strings.finance.creditNote },
        h(
          "span",
          { className: "panel-section-title", title: strings.finance.creditLimit },
          strings.finance.debt,
        ),
        meter(
          loans,
          limit,
          loans / Math.max(1, limit) > 0.8 ? "signal" : "brass",
          `${formatMoney(loans)} / ${formatMoney(limit)}`,
        ),
      ),
      h(
        "div",
        { className: "finance-borrow-terms", "data-testid": "borrow-terms" },
        strings.finance.borrowTerms(
          formatMoney(LOAN_INCREMENT),
          `${(rate * 100).toFixed(1)} %`,
          currentLoanTermMonths(state) / 12,
          formatYearly(firstYearLoanCost(LOAN_INCREMENT, rate, currentLoanTermMonths(state)) / 12),
        ),
      ),
      ...(state.finance.bankrupt
        ? [h("div", { className: "finance-bankrupt-warning" }, strings.finance.bankruptWarning)]
        : []),
      ...(mapRates === 0
        ? []
        : [h("div", { className: "finance-borrow-terms" }, strings.finance.mapRates(mapRates))]),
      ...(board ? [board] : []),
    ];
  }

  // --- Depth ---------------------------------------------------------------------------------------------------------

  function blockView(block: Block): Node[] {
    const p = spanData(state, span).period;
    const tone = BLOCK_TONE[block];
    const rows = blockItems(block, p).map((i) => ({
      iconNode: itemIcon(i.id),
      label: itemLabel(i.id),
      value: i.value,
      tone,
      // building is taken apart by year, on the statement; the others open
      onClick: block === "build" ? undefined : () => push({ kind: "item", block, id: i.id }),
    }));
    const body: Node[] = [compare((q) => blockTotal(block, q), tone), barList(rows)];
    if (block === "build") {
      const years = yearColumns(state);
      body.push(
        sectionTitle(F.byYear),
        barList(
          years.map((c) => ({
            iconNode: icon("calendar", "icon-sm fin-icon"),
            label: String(c.year),
            value: totalsOf(c.period).build,
            tone,
            note: blockItems("build", c.period)
              .slice(0, 3)
              .map((i) => `${itemLabel(i.id)} ${amount(i.value, tone)}`)
              .join(" · "),
          })),
        ),
      );
    }
    return body;
  }

  function itemView(block: Block, id: string): Node[] {
    const p = spanData(state, span).period;
    const tone = BLOCK_TONE[block];
    const value = (q: DetailedPeriod): number =>
      blockItems(block, q).find((i) => i.id === id)?.value ?? 0;
    const list = (items: Item[], scale?: number): HTMLElement =>
      barList(
        items.map((i) => splitRow(i, tone, p)),
        scale,
      );
    const body: Node[] = [compare(value, tone)];
    const scale = Math.max(1, Math.abs(value(p)));
    if (block === "income") {
      if (cargoOfItem(id)) {
        const split = incomeSplit(state, p, id);
        body.push(sectionTitle(F.byLine), list(split.lines, scale));
        body.push(sectionTitle(F.byStation), list(split.stations, scale));
      }
    } else {
      const split = costSplit(state, p, id);
      if (F.advice[id]) body.push(h("div", { className: "fin-advice" }, F.advice[id]!));
      if (split.parts.length > 0) body.push(sectionTitle(F.madeOf), list(split.parts, scale));
      if (split.trains.length > 0) body.push(sectionTitle(F.byTrain), list(split.trains, scale));
    }
    return body;
  }

  function lineView(key: string): Node[] {
    const p = spanData(state, span).period;
    const line = lineWinners(state, p).rows.find((r) => r.key === key);
    if (!line) return [h("div", { className: "fin-more" }, F.none)];
    const lose = line.profit < 0;
    const part = (prefix: string): number =>
      line.trainIds.reduce((a, id) => a + (p.detail?.[`${prefix}:${id}`] ?? 0), 0);
    const costs = (Object.keys(F.lineCosts) as Array<keyof typeof F.lineCosts>)
      .map((k) => ({ k, value: part(k) }))
      .filter((c) => c.value >= 0.5);
    // trains since sold are not listed by train: their part is what the lists above do not explain
    const reason = lose ? lossReason(state, p, line.trainIds) : undefined;
    const books = trainWinners(state, p).rows;
    const body: Node[] = [
      h(
        "div",
        { className: `fin-head ${lose ? "tone-signal" : "tone-go"}` },
        h(
          "b",
          { className: "operating-value" },
          F.lineEarns(formatMoney(Math.abs(line.profit)), lose),
        ),
        h("span", { className: "fin-head-note" }, F.lineOwn),
      ),
    ];
    if (reason)
      body.push(
        h(
          "div",
          { className: "fin-reason" },
          icon("warning", "icon-sm"),
          h("span", null, lossReasonText(reason)),
          handlers
            ? h(
                "button",
                {
                  className: "fbtn fbtn-primary",
                  "data-testid": "fin-fix",
                  onClick: () => handlers.openTrain(reason.trainId),
                },
                h("span", null, F.open(trainName(reason.trainId))),
              )
            : null,
        ),
      );
    const scale = Math.max(1, line.income, ...costs.map((c) => c.value));
    body.push(
      barList(
        [
          {
            iconNode: icon("coin", "icon-sm fin-icon"),
            label: F.fares,
            value: line.income,
            tone: "go",
          },
          ...costs.map((c): BarRow => ({
            iconNode: itemIcon(c.k === "rep" ? "repairs" : c.k === "h" ? "handling" : c.k),
            label: F.lineCosts[c.k],
            value: c.value,
            tone: "signal",
          })),
        ],
        scale,
      ),
    );
    if (line.trainIds.length > 0)
      body.push(
        sectionTitle(F.trains),
        barList(
          line.trainIds.map((id) => {
            const v = books.find((b) => b.trainId === id)?.profit ?? 0;
            return {
              ...splitRow({ id: `t:${id}`, value: v }, v < 0 ? "signal" : "go", p),
              value: v,
            };
          }),
        ),
      );
    if (handlers && line.stationIds.length > 0)
      body.push(
        sectionTitle(F.stops),
        h(
          "div",
          { className: "fin-list" },
          ...line.stationIds.map((id) =>
            h(
              "button",
              { className: "fin-row fin-row-plain", onClick: () => handlers.openStation(id) },
              icon("station", "icon-sm fin-icon"),
              h("span", { className: "fin-name" }, stationName(id)),
              icon("chevronRight", "icon-xs fin-chevron"),
            ),
          ),
        ),
      );
    return body;
  }

  function cashView(): Node[] {
    const flow = cashFlow(state, span);
    const C = F.cash;
    const rows: Array<[string, number | undefined, Tone | "plain", Block?]> = [
      [C.start, flow.start, "plain"],
      [C.income, flow.income, "go", "income"],
      [C.running, -flow.running, "signal", "running"],
      [C.build, -flow.build, "brass", "build"],
      [C.borrowed, flow.borrowed, "brass"],
      [C.repaid, -flow.repaid, "brass"],
      [C.refunds, flow.refunds, "brass"],
      [C.other, flow.other, "plain"],
      // outside the 12 months the figures above count, as on the Money tab
      [
        panelStrings.thisMonthSoFar,
        flow.thisMonth ?? 0,
        (flow.thisMonth ?? 0) < 0 ? "signal" : "go",
      ],
      [span === "lastYear" ? C.end : C.now, flow.end, "plain"],
    ];
    const scale = Math.max(1, flow.income, flow.running, Math.abs(flow.build), flow.borrowed);
    const months = Math.min(12, state.finance.monthHistory.length);
    const from = monthColumns(state)[months];
    const list = rows.flatMap(([label, value, tone, block], i) => {
      const edge = i === 0 || i === rows.length - 1;
      if (value === undefined || (!edge && Math.abs(value) < 0.5)) return [];
      const content = [
        h("span", { className: "fin-name" }, label),
        h(
          "b",
          { className: `fin-amount${tone === "plain" ? "" : ` tone-${tone}`}` },
          edge ? formatMoney(value) : signed(value),
        ),
        edge
          ? null
          : h(
              "span",
              { className: "fin-track" },
              h("i", {
                className: `fin-fill tone-${tone}`,
                style: { width: `${Math.min(100, (Math.abs(value) / scale) * 100).toFixed(1)}%` },
              }),
            ),
        block ? icon("chevronRight", "icon-xs fin-chevron") : null,
      ];
      const className = `fin-row fin-cash-row${edge ? " fin-row-total" : ""}`;
      return [
        block
          ? h("button", { className, onClick: () => push({ kind: "block", block }) }, ...content)
          : h("div", { className }, ...content),
      ];
    });
    return [
      ...(span === "last12" && from
        ? [
            h(
              "div",
              { className: "fin-head-note" },
              F.since(`${monthName(from.month!)} ${from.year}`),
            ),
          ]
        : []),
      ...(span === "lastYear" && flow.end === undefined
        ? [h("div", { className: "fin-head-note" }, C.lastUnknown)]
        : []),
      h("div", { className: "fin-list", "data-testid": "fin-cashflow" }, ...list),
    ];
  }

  // --- Winners and losers --------------------------------------------------------------------------------------------

  function winnersTab(): Node[] {
    const p = spanData(state, span).period;
    const picker = segmented(
      (["lines", "trains", "stations", "cargo"] as const).map((k) => [k, F.winners[k]] as const),
      by,
      (k) => {
        by = k;
        render();
      },
      "fin-by",
    );
    interface Win {
      name: string;
      value: number;
      note?: string | undefined;
      onClick?: (() => void) | undefined;
      testId?: string;
    }
    let rows: Win[] = [];
    let extras: Item[] = [];
    let empty = "";
    if (by === "lines") {
      const w = lineWinners(state, p);
      empty = F.noLines;
      extras = w.extras;
      rows = w.rows.map((r) => {
        const real = r.key !== "sold" && r.key !== "idle";
        const reason = real && r.profit < 0 ? lossReason(state, p, r.trainIds) : undefined;
        return {
          name: real ? lineName(r.stationIds) : F.items[r.key]!,
          value: r.profit,
          note: reason && lossReasonText(reason),
          onClick: real ? () => push({ kind: "line", key: r.key }) : undefined,
          testId: "fin-line",
        };
      });
    } else if (by === "trains") {
      const w = trainWinners(state, p);
      empty = F.noTrains;
      extras = w.extras;
      rows = w.rows.map((r) => {
        const id = r.trainId;
        const reason = id !== undefined && r.profit < 0 ? lossReason(state, p, [id]) : undefined;
        return {
          name: id === undefined ? F.items["sold"]! : trainName(id),
          value: r.profit,
          note: reason && lossReasonText(reason),
          onClick: id !== undefined && handlers ? () => handlers.openTrain(id) : undefined,
        };
      });
    } else if (by === "stations") {
      empty = F.noStations;
      rows = stationEarnings(p).map((i) => {
        const id = i.id.startsWith("st:") ? Number(i.id.slice(3)) : undefined;
        return {
          name: id === undefined ? F.items["other"]! : stationName(id),
          value: i.value,
          onClick: id !== undefined && handlers ? () => handlers.openStation(id) : undefined,
        };
      });
    } else {
      empty = F.none;
      rows = incomeItems(p).map((i) => ({
        name: itemLabel(i.id),
        value: i.value,
        onClick: () => push({ kind: "item", block: "income", id: i.id }),
      }));
    }
    // the shared bills would dwarf every line: the scale is the rows' own, the rows under them are figures only
    const all = rows.map((r) => r.value);
    const low = Math.max(0, ...all.map((v) => -v));
    const high = Math.max(0, ...all.map((v) => v));
    const range = Math.max(1, low + high);
    const zero = (low / range) * 100;
    const row = (w: Win, bar = true): HTMLElement => {
      const width = (Math.abs(w.value) / range) * 100;
      const lose = w.value < 0;
      const content = [
        h("span", { className: "fin-name", title: w.name }, w.name),
        h(
          "span",
          { className: "fin-diverge", hidden: !bar },
          h("i", {
            className: `fin-fill tone-${lose ? "signal" : "go"}`,
            style: {
              left: `${(lose ? zero - width : zero).toFixed(1)}%`,
              width: `${width.toFixed(1)}%`,
            },
          }),
          h("span", { className: "fin-zero", style: { left: `${zero.toFixed(1)}%` } }),
        ),
        h("b", { className: `fin-amount tone-${lose ? "signal" : "go"}` }, signed(w.value)),
        w.note ? h("span", { className: "fin-note" }, w.note) : null,
        w.onClick ? icon("chevronRight", "icon-xs fin-chevron") : null,
      ];
      const props = { className: "fin-win", "data-testid": w.testId ?? "fin-win" };
      return w.onClick
        ? h("button", { ...props, onClick: w.onClick }, ...content)
        : h("div", props, ...content);
    };
    return [
      picker,
      h(
        "div",
        { className: "fin-list" },
        rows.length === 0 ? h("div", { className: "fin-more" }, empty) : null,
        ...rows.map((r) => row(r)),
        ...extras.map((e) =>
          row({ name: itemLabel(e.id), value: e.value, testId: "fin-extra" }, false),
        ),
      ),
      ...(by === "lines" || by === "trains"
        ? [h("div", { className: "fin-head-note" }, F.lineOwn)]
        : []),
    ];
  }

  // --- Statement -----------------------------------------------------------------------------------------------------

  const monthName = (month: number): string => MONTH_NAMES[month - 1]!.slice(0, 3);
  const columnName = (c: Column): string =>
    c.month === undefined ? String(c.year) : `${monthName(c.month)} ${String(c.year).slice(2)}`;
  const exact = (v: number | undefined): string =>
    v === undefined
      ? "–"
      : `${Math.round(v) < 0 ? "−" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;

  function table(columns: Column[]): HTMLElement {
    const S = F.statement;
    type Get = (c: Column) => number | undefined;
    const p =
      (get: (p: DetailedPeriod) => number): Get =>
      (c) =>
        get(c.period);
    const rows: Array<[string, Get, "head" | "" | "keep"]> = [
      [F.items["passengers"]!, p((q) => q.passengers), ""],
      [F.items["mail"]!, p((q) => q.mail), ""],
      ["Freight", p((q) => q.freight), ""],
      [F.items["contracts"]!, p((q) => q.contracts), ""],
      [S.income, p((q) => totalsOf(q).income), "head"],
      [F.items["fuel"]!, p((q) => q.trainMaintenance), ""],
      [F.items["crew"]!, p((q) => q.crewWages), ""],
      [F.items["upkeep"]!, p((q) => q.trackMaintenance), ""],
      [F.items["wear"]!, p((q) => q.trackWear), ""],
      [F.items["stations"]!, p((q) => q.stationMaintenance), ""],
      [F.items["repairs"]!, p((q) => q.breakdownRepairs), ""],
      [F.items["office"]!, p((q) => q.administration), ""],
      [F.items["propertyTax"]!, p((q) => q.propertyTax), ""],
      [F.items["incomeTax"]!, p((q) => q.incomeTax), ""],
      [F.items["interest"]!, p((q) => q.interest), ""],
      [F.items["penalty"]!, p((q) => q.contractPenalty), ""],
      [S.running, p((q) => totalsOf(q).running), "head"],
      [S.earned, p((q) => totalsOf(q).profit), "head"],
      [F.items["construction"]!, p((q) => q.construction), ""],
      [F.items["rollingStock"]!, p((q) => q.rollingStock), ""],
      [S.build, p((q) => totalsOf(q).build), "head"],
      [S.borrowed, p((q) => q.detail?.["borrowed"] ?? 0), ""],
      [S.repaid, p((q) => q.detail?.["repaid"] ?? 0), ""],
      [S.cash, (c) => c.cash, "keep"],
      [S.debt, (c) => c.loans, "keep"],
      [S.netWorth, (c) => c.netWorth, "keep"],
    ];
    const shown = rows.filter(
      ([, get, kind]) => kind !== "" || columns.some((c) => Math.abs(get(c) ?? 0) >= 0.5),
    );
    const scroller = h(
      "div",
      { className: "fin-table-wrap" },
      h(
        "table",
        { className: "fin-table" },
        h(
          "tr",
          null,
          h("th", null, ""),
          ...columns.map((c, i) =>
            h("th", null, i === 0 ? `${columnName(c)} ${S.soFar}` : columnName(c)),
          ),
        ),
        ...shown.map(([label, get, kind]) =>
          h(
            "tr",
            { className: kind === "" ? "" : "fin-row-total" },
            h("th", null, label),
            ...columns.map((c) => h("td", null, exact(get(c)))),
          ),
        ),
      ),
    );
    scroller.addEventListener("scroll", () => (tableScroll = scroller.scrollLeft));
    return scroller;
  }

  function chart(): HTMLElement {
    const S = F.statement;
    let labels: string[];
    let lines: Parameters<typeof lineChart>[1];
    if (series === "earnings") {
      // whole periods only: the running month has fares but no running costs yet
      const columns = (unit === "months" ? monthColumns(state) : yearColumns(state))
        .slice(1)
        .reverse();
      labels = columns.map(columnName);
      const values = (get: (t: ReturnType<typeof totalsOf>) => number): number[] =>
        columns.map((c) => get(totalsOf(c.period)));
      lines = [
        { name: S.income, cls: "fin-s-in", values: values((t) => t.income) },
        { name: S.running, cls: "fin-s-out", values: values((t) => t.running) },
        { name: S.earned, cls: "fin-s-net", values: values((t) => t.profit) },
      ];
    } else {
      let points: Array<{ label: string; cash?: number; loans?: number; netWorth?: number }>;
      if (unit === "months") {
        points = state.finance.netWorthHistory.slice(-36).map((s) => {
          const c = calendarFromTicks(state.startYear, Math.max(0, s.tick - 1));
          return { ...s, label: `${monthName(c.month)} ${String(c.year).slice(2)}` };
        });
      } else {
        points = yearColumns(state)
          .slice()
          .reverse()
          .map((c) => ({
            label: String(c.year),
            ...(c.cash === undefined ? {} : { cash: c.cash }),
            ...(c.loans === undefined ? {} : { loans: c.loans }),
            netWorth: c.netWorth ?? netWorth(state),
          }));
      }
      labels = points.map((q) => q.label);
      lines = [
        { name: S.cash, cls: "fin-s-in", values: points.map((q) => q.cash) },
        { name: S.debt, cls: "fin-s-out", values: points.map((q) => q.loans) },
        { name: S.netWorth, cls: "fin-s-net", values: points.map((q) => q.netWorth) },
      ];
    }
    if (labels.length < 2) return h("div", { className: "fin-more" }, S.noChart);
    return lineChart(labels, lines, picked, (i) => {
      picked = i;
      render();
    });
  }

  function statementTab(): Node[] {
    const S = F.statement;
    const pick = <T extends string>(set: (v: T) => void) => {
      return (v: T): void => {
        set(v);
        picked = undefined;
        render();
      };
    };
    const controls = h(
      "div",
      { className: "fin-controls" },
      segmented(
        [
          ["months", S.months],
          ["years", S.years],
        ],
        unit,
        pick((v) => (unit = v)),
      ),
      segmented(
        [
          ["table", S.table],
          ["chart", S.chart],
        ],
        shape,
        pick((v) => (shape = v)),
      ),
      shape === "chart"
        ? segmented(
            [
              ["earnings", S.earnings],
              ["wealth", S.wealth],
            ],
            series,
            pick((v) => (series = v)),
          )
        : null,
    );
    return [
      controls,
      shape === "table"
        ? table(unit === "months" ? monthColumns(state) : yearColumns(state))
        : chart(),
    ];
  }

  // --- The panel -----------------------------------------------------------------------------------------------------

  function titleOf(view: View): string {
    if (view.kind === "cash") return F.cashTitle;
    if (view.kind === "block") return BLOCK_TITLE[view.block];
    if (view.kind === "item") return itemLabel(view.id);
    const line = lineWinners(state, spanData(state, span).period).rows.find(
      (r) => r.key === view.key,
    );
    return line ? lineName(line.stationIds) : F.winners.lines;
  }

  const stamp = (): string =>
    `${Math.floor(state.ticks / HOURS_PER_DAY)}|${state.cash}|${state.finance.loans}|${state.trains.length}|${yearReportBadge()}`;
  let shown = "";

  function render(): void {
    shown = stamp();
    const view = stack[stack.length - 1]?.view;
    const body: Node[] = !view
      ? tab === "money"
        ? moneyTab()
        : tab === "winners"
          ? winnersTab()
          : statementTab()
      : view.kind === "block"
        ? blockView(view.block)
        : view.kind === "item"
          ? itemView(view.block, view.id)
          : view.kind === "line"
            ? lineView(view.key)
            : cashView();

    const spanSwitch = segmented(
      SPANS.map((s) => [s, F.spans[s]] as const),
      span,
      (s) => {
        span = s;
        render();
      },
      "fin-spans",
    );
    const nav = h(
      "div",
      { className: "fin-nav" },
      view
        ? h(
            "span",
            { className: "fin-crumbs" },
            [strings.finance.title, ...stack.slice(0, -1).map((e) => titleOf(e.view))].join(" › "),
          )
        : segmented(
            (["money", "winners", "statement"] as const).map((t) => [t, F.tabs[t]] as const),
            tab,
            (t) => {
              tab = t;
              render();
            },
          ),
      // the statement has columns of its own
      view || tab !== "statement" ? spanSwitch : null,
    );

    const loans = state.finance.loans;
    const loanButton = (
      label: string,
      title: string,
      iconName: "arrowUp" | "arrowDown",
      disabled: boolean,
      act: typeof takeLoan,
      kind?: "primary",
    ): HTMLElement =>
      footerButton({
        ...(kind ? { kind } : {}),
        icon: iconName,
        label,
        title,
        className: "finance-loan-btn",
        disabled,
        onClick: () => {
          const result = act(state, LOAN_INCREMENT);
          if (!result.ok) showToast(container, strings.build.reasons[result.reason], "warn");
          render();
        },
      });
    const footer = [
      loanButton(
        strings.finance.borrow,
        strings.finance.borrowTip,
        "arrowUp",
        loans + LOAN_INCREMENT > creditLimit(state),
        takeLoan,
        "primary",
      ),
      loanButton(
        strings.finance.repay,
        strings.finance.repayTip,
        "arrowDown",
        loans <= 0,
        repayLoan,
      ),
      footerButton({
        icon: "news",
        label: strings.finance.yearlyReport,
        className: `fbtn-wide${yearReportBadge() !== null ? " has-badge" : ""}`,
        onClick: () => openYearlyReport(container, state),
      }),
    ];

    openPanel(container, {
      title: view ? titleOf(view) : strings.finance.title,
      thumb: icon("finance"),
      ...(view ? { onBack: back } : {}),
      tabs: nav,
      body,
      footer,
      className: "fin-panel",
      key: `finance:${tab}:${stack.length}:${view ? JSON.stringify(view) : ""}`,
      live: () => {
        // nothing on these screens moves within a day unless money does
        const now = stamp();
        if (now !== shown) render();
      },
    });
    const panelBody = container.querySelector(".fin-panel.panel-open .panel-body");
    if (restore !== undefined && panelBody) panelBody.scrollTop = restore;
    restore = undefined;
    const wrap = container.querySelector(".fin-panel .fin-table-wrap");
    if (wrap && wrap.scrollLeft !== tableScroll) wrap.scrollLeft = tableScroll;
  }

  render();
}
