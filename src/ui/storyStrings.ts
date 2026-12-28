/** Phase 114: the words of the named trains, the record book, the front pages and the Charter. */
import type { CharterClauseType } from "../sim/charter";
import type { RecordKind } from "../sim/records";
import { formatMoney } from "./format";
import { formatSpeed, type Units } from "./settings";

export const story = {
  records: {
    title: "Records",
    kinds: {
      bestEarner: "Best year",
      fastestRun: "Fastest run",
      biggestLoad: "Richest run",
      longest: "Longest serving",
    } satisfies Record<RecordKind, string>,
    none: "Open",
    news: (kind: RecordKind, name: string, figure: string, place?: string): string =>
      kind === "fastestRun"
        ? `Record: ${name}${place ? `, the ${place} run` : ""} at ${figure}`
        : `Record: ${name} earned ${figure} in a year`,
  },
  career: {
    title: "Career",
    since: "Since",
    run: "Distance",
    earned: "Earned",
    arrivals: "Arrivals",
    breakdowns: "Breakdowns",
    bestRun: "Best run",
  },
  name: {
    edit: "Name this train",
    ideas: "Ideas",
    save: "Name her",
    cancel: "Cancel",
    errors: { "no-train": "That train is gone", empty: "A name, please", "too-long": "Too long" },
  },
  star: "Holds a company record",
  front: {
    paper: "The Iron & Steam Gazette",
    extra: "Extra",
    close: "Carry on",
    firstArrival: (town?: string): string =>
      town ? `First train steams into ${town}!` : "Our first train is in!",
    city: (town: string): string => `The railway reaches ${town}!`,
    cityLine: (town: string, people: string): string =>
      `${people} souls in ${town} are on the line`,
    firstLine: (train: string, engine: string): string => `${train}, drawn by the ${engine}`,
    million: "A million dollars in a year!",
    millionLine: (money: string): string => `Operating profit of ${money} last year`,
    rival: (name: string): string => `${name} bows out`,
    rivalLine: "Its lines and trains now fly our flag",
    anniversary: (years: number): string =>
      years === 50 ? "Fifty years on the rails!" : "Twenty-five years on the rails!",
    anniversaryLine: (trains: number, stations: number): string =>
      `${trains} trains and ${stations} stations, and counting`,
    goal: (tier: string): string => `Goal reached! ${tier} is ours`,
    setting: "Front pages",
    settingDesc: "Big moments make the newspaper",
  },
  charter: {
    open: "Open game",
    charter: "Charter · 15 yr",
    best: (stars: string): string => `Best ${stars}`,
    cardTitle: (left: number): string =>
      left === 0 ? "Charter · last day" : `Charter · ${left} ${left === 1 ? "year" : "years"} left`,
    cardDone: (stars: string): string => `Charter closed ${stars}`,
    dateSuffix: (left: number): string => ` · ${left} y left`,
    clauses: {
      towns: "Towns linked",
      earned: "Earned in all",
      profit: "Profit in a year",
      beatRival: "Worth more than the rival",
    } satisfies Record<CharterClauseType, string>,
    yearly: (met: number, left: number): string =>
      `Charter: ${met} of 3 clauses met · ${left} ${left === 1 ? "year" : "years"} left`,
    endTitle: "The charter closes",
    verdicts: [
      "The bank is not amused",
      "A railway, of a sort",
      "A sound and solid company",
      "Triumph! The whole charter is met",
    ],
    met: "Met",
    missed: "Missed",
    of: (value: string, target: string): string => `${value} of ${target}`,
    against: (value: string, theirs: string): string => `${value} · rival ${theirs}`,
    playOn: "Play on",
    newGame: "New game",
  },
};

export function recordValue(kind: RecordKind, value: number, units: Units): string {
  switch (kind) {
    case "bestEarner":
    case "biggestLoad":
      return formatMoney(value);
    case "fastestRun":
      return formatSpeed(value, units);
    case "longest":
      return `${value.toFixed(value < 10 ? 1 : 0)} years`;
  }
}

export function clauseFigure(type: CharterClauseType, value: number): string {
  return type === "towns" ? String(Math.round(value)) : formatMoney(value);
}
