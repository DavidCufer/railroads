/**
 * Yearly report dialog (SPEC §10.2, PLAN Phase 7): summarizes the year that just ended. Opened
 * automatically at the year boundary (src/main.ts, when no other panel is in the way) and from the
 * Finance panel's own button.
 */
import { ledgerRevenue } from "../data/finance";
import { totalsOf } from "../sim/finance/report";
import type { GameState } from "../sim/state";
import { calendarFromTicks } from "../sim/time";
import { newlyAvailableLocomotives } from "../sim/tick";
import { financeStrings as F } from "./financeStrings";
import { signed, threeBlocks } from "./financeViews";
import { h } from "./h";
import { icon } from "./icons";
import { openPanel } from "./panel";
import { strings } from "./strings";
import { formatMoney } from "./format";
import { clearYearReportBadge } from "./yearReportBadge";
import { formatSpeed, loadSettings } from "./settings";

/** " +12 %" against the year before (Phase 110); nothing in the first year, or when the change is too big for a percentage to say much. */
export function revenueChange(state: GameState, year: number, revenue: number): string {
  // a snapshot holds the revenue of the year before its own
  const before = state.history.snapshots.find((s) => s.year === year)?.revenue ?? 0;
  if (before <= 0) return "";
  const pct = Math.round((revenue / before - 1) * 100);
  return Math.abs(pct) > 300 ? "" : ` ${pct < 0 ? "\u2212" : "+"}${Math.abs(pct)}\u00a0%`;
}

export function openYearlyReport(container: HTMLElement, state: GameState): void {
  // The report opens right after the year-boundary rollover (src/sim/tick.ts), so `lastYear` is
  // the year that just finished and the current calendar year is the new one already underway.
  const year = calendarFromTicks(state.startYear, state.ticks).year - 1;
  const period = state.finance.lastYear;
  const totals = totalsOf(period);
  const lose = totals.profit < 0;
  clearYearReportBadge();

  const change = revenueChange(state, year, ledgerRevenue(period));
  const body: Node[] = [
    h(
      "div",
      { className: `yearly-report-headline ${lose ? "bad" : "good"}` },
      icon(lose ? "arrowDown" : "arrowUp"),
      F.earn.lastYear(year, formatMoney(Math.abs(totals.profit)), lose),
    ),
    threeBlocks(period),
    h(
      "div",
      { className: "yearly-report-investments" },
      `${F.afterBuilding(signed(totals.left))} · ${strings.finance.cash} ${formatMoney(state.cash)}` +
        (change ? ` · ${F.moneyIn}${change}` : ""),
    ),
  ];

  // Tech announcements key off the year that just *started* (src/sim/tick.ts pushes their news at
  // the same boundary, the moment a model actually becomes purchasable), not the reported `year`
  // above (the one whose ledger this report is summarizing) — these are one apart.
  const newLocos = newlyAvailableLocomotives(state, year + 1);
  if (newLocos.length > 0) {
    body.push(h("div", { className: "panel-section-title" }, strings.yearlyReport.newTechnology));
    for (const loco of newLocos) {
      body.push(
        h(
          "div",
          { className: "yearly-report-tech-card" },
          h("span", { className: "train-loco-new-badge" }, strings.trains.newBadge),
          h(
            "span",
            null,
            `${loco.name} (${strings.trains.locoTypes[loco.type]}) — ${formatSpeed(loco.maxSpeedKmh, loadSettings().units)} · ${loco.maxCars} cars · ${formatMoney(loco.cost)}`,
          ),
        ),
      );
    }
  }

  openPanel(container, {
    title: strings.yearlyReport.title(year),
    thumb: icon("news"),
    body,
    className: "fin-panel",
  });
}
