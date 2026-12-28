/** Phase 114: the pieces the finance panel and the yearly report share: one picture of money in, running costs and
 * building, as bars on one scale. */
import { CARGO } from "../data/cargo";
import type { DetailedPeriod } from "../data/finance";
import {
  buildItems,
  cargoOfItem,
  incomeItems,
  runningItems,
  totalsOf,
  type Item,
} from "../sim/finance/report";
import { financeStrings as F } from "./financeStrings";
import { formatMoney } from "./format";
import { h } from "./h";
import { cargoIcon, icon, type IconName } from "./icons";

export type Block = "income" | "running" | "build";
export type Tone = "go" | "signal" | "brass";
export const BLOCK_TONE: Record<Block, Tone> = { income: "go", running: "signal", build: "brass" };
export const BLOCK_TITLE: Record<Block, string> = {
  income: F.moneyIn,
  running: F.running,
  build: F.build,
};

const ICONS: Record<string, IconName> = {
  contracts: "contract",
  "i:bonus": "town",
  "i:dividend": "coin",
  fuel: "flame",
  crew: "crew",
  track: "track",
  stations: "station",
  repairs: "wrench",
  office: "news",
  taxes: "tags",
  interest: "finance",
  penalty: "warning",
  "b:track": "track",
  "b:tunnel": "track",
  "b:station": "station",
  "b:signal": "signals",
  "b:land": "map",
  "b:civic": "city",
  "b:shares": "coin",
  "b:subsidy": "town",
  "b:train": "trains",
  "b:sale": "trains",
  upkeep: "track",
  wear: "wrench",
  handling: "cargo",
  stationUpkeep: "station",
  propertyTax: "tags",
  incomeTax: "tags",
  upkeepShared: "track",
  sold: "trains",
  idle: "trains",
  shared: "track",
  freight: "cargo",
};

export function itemLabel(id: string): string {
  const cargo = cargoOfItem(id);
  return cargo ? CARGO[cargo].name : (F.items[id] ?? id);
}

export function itemIcon(id: string): Node {
  const cargo = cargoOfItem(id);
  return cargo ? cargoIcon(cargo, "fin-icon") : icon(ICONS[id] ?? "coin", "icon-sm fin-icon");
}

/** Signed the way the block reads: money in "+", costs "−", building plain (a sale or grant there is "−"). */
export function amount(v: number, tone: Tone): string {
  const text = formatMoney(Math.abs(v));
  if (text === "$0") return text;
  if (tone === "brass") return v < 0 ? `−${text}` : text;
  const plus = tone === "go" ? v >= 0 : v < 0;
  return `${plus ? "+" : "−"}${text}`;
}

export const signed = (v: number): string =>
  `${v < 0 && formatMoney(v) !== "-$0" ? "−" : "+"}${formatMoney(Math.abs(v))}`;

export interface BarRow {
  iconNode: Node;
  label: string;
  value: number;
  tone: Tone;
  note?: string | undefined;
  onClick?: (() => void) | undefined;
}

/** One named bar; `scale` is the value of a full bar, shared by everything on the screen. */
export function barRow(row: BarRow, scale: number): HTMLElement {
  const width = Math.min(100, (Math.abs(row.value) / Math.max(1, scale)) * 100);
  const content = [
    row.iconNode,
    h("span", { className: "fin-name" }, row.label),
    h("b", { className: "fin-amount" }, amount(row.value, row.tone)),
    h(
      "span",
      { className: "fin-track" },
      h("i", {
        className: `fin-fill tone-${row.tone}`,
        style: { width: `${width.toFixed(1)}%` },
      }),
    ),
    row.note ? h("span", { className: "fin-note" }, row.note) : null,
    row.onClick ? icon("chevronRight", "icon-xs fin-chevron") : null,
  ];
  return row.onClick
    ? h("button", { className: "fin-row", onClick: row.onClick }, ...content)
    : h("div", { className: "fin-row" }, ...content);
}

export const blockItems = (block: Block, p: DetailedPeriod): Item[] =>
  block === "income" ? incomeItems(p) : block === "running" ? runningItems(p) : buildItems(p);

export const blockTotal = (block: Block, p: DetailedPeriod): number =>
  totalsOf(p)[block === "income" ? "income" : block === "running" ? "running" : "build"];

/** Money in, running costs and building side by side, each with its biggest items on one common scale. */
export function threeBlocks(p: DetailedPeriod, onOpen?: (block: Block) => void): HTMLElement {
  const blocks = (["income", "running", "build"] as const).map((block) => ({
    block,
    items: blockItems(block, p),
  }));
  const shown = (items: Item[]): Item[] => items.slice(0, items.length > 3 ? 2 : 3);
  const scale = Math.max(1, ...blocks.flatMap((b) => shown(b.items).map((i) => Math.abs(i.value))));
  return h(
    "div",
    { className: "fin-blocks" },
    ...blocks.map(({ block, items }) => {
      const tone = BLOCK_TONE[block];
      const top = shown(items);
      const content = [
        h(
          "span",
          { className: "fin-block-head" },
          h("span", { className: "fin-block-title" }, BLOCK_TITLE[block]),
          h("b", { className: `fin-block-total tone-${tone}` }, amount(blockTotal(block, p), tone)),
        ),
        ...top.map((i) =>
          barRow({ iconNode: itemIcon(i.id), label: itemLabel(i.id), value: i.value, tone }, scale),
        ),
        items.length > top.length
          ? h("span", { className: "fin-more" }, F.more(items.length - top.length))
          : items.length === 0
            ? h("span", { className: "fin-more" }, F.none)
            : null,
      ];
      const props = { className: "fin-block", "data-testid": `fin-block-${block}` };
      return onOpen
        ? h("button", { ...props, onClick: () => onOpen(block) }, ...content)
        : h("div", props, ...content);
    }),
  );
}
