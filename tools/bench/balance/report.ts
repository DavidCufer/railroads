/** Phase 98: turns the rows of the balance games into docs/BALANCE_REPORT.md. `npx tsx tools/bench/balance/report.ts` rewrites it from the rows. */
import { readFileSync, writeFileSync } from "node:fs";
import { priceIndex } from "../../../src/data/economy";
import {
  ERA_YEARS,
  JUDGED_STARTS,
  CLEARLY,
  RANDOM_GOAL_YEARS,
  chanceOfLuck,
  judgedGoals,
  REAL_MAPS,
  STARTS,
  TARGETS,
  isMoney,
  judged,
  type LineRow,
  type Player,
  type RealMap,
  type Row,
} from "./targets";

const NAMES: Record<RealMap, string> = {
  "central-eu": "Central Europe",
  gb: "Great Britain",
  "us-east": "US East",
  "us-west": "US West",
};
/** Every game a person can start: the real maps at their own year, then random maps by start year. */
const CASES: Array<{ name: string; map: Row["map"]; start: number }> = [
  ...(Object.entries(REAL_MAPS) as Array<[RealMap, number]>).map(([map, start]) => ({
    name: `${NAMES[map]} ${start}`,
    map,
    start,
  })),
  ...STARTS.map((start) => ({ name: `Random ${start}`, map: "random" as const, start })),
];
export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length === 0 ? NaN : s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
/** A year's money in 1830 dollars; a company that went bankrupt earns nothing afterwards. */
const real = (r: Row, y: number): number => (r.profit[y - 1] ?? 0) / priceIndex(r.start + y - 1);
export const mean = (r: Row, from: number, to: number): number => {
  let sum = 0;
  for (let y = from; y <= to; y++) sum += real(r, y);
  return sum / (to - from + 1);
};
/** The best completed year up to `byYear`. */
export const best = (r: Row, metric: "profit" | "revenue", byYear: number): number =>
  Math.max(0, ...r[metric].slice(0, byYear - r.start + 1));
const k = (n: number): string =>
  Number.isFinite(n) ? `$${Math.round(n / 1000).toLocaleString("en-US")}k` : "-";
const mark = (ok: boolean): string => (ok ? "ok" : "**off**");
const within = (x: number, [lo, hi]: readonly [number, number]): boolean => x >= lo && x <= hi;

/** The rate levels of the maps played, as a range. */
const ratesOf = (rs: readonly Row[]): string => {
  const [lo, hi] = [Math.min, Math.max].map((f) => f(...rs.map((r) => r.rateLevel)));
  return lo === hi ? `x${lo}` : `x${lo}-${hi}`;
};

export interface Verdict {
  target: string;
  ok: number;
  of: number;
}

export function buildReport(all: readonly (Row | LineRow)[]): {
  text: string;
  verdicts: Verdict[];
} {
  const rows = all.filter((r): r is Row => r.kind !== "line");
  const lineRows = all.filter((r): r is LineRow => r.kind === "line");
  const pick = (map: string, start: number, difficulty: string, player: Player): Row[] =>
    rows.filter(
      (r) =>
        r.kind === "era" &&
        r.map === map &&
        r.start === start &&
        r.difficulty === difficulty &&
        r.player === player,
    );
  const verdicts: Verdict[] = [];
  const out: string[] = [];
  const table = (head: string[], body: string[][]): void => {
    out.push(`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`);
    for (const b of body) out.push(`| ${b.join(" | ")} |`);
    out.push("");
  };
  const judge = (target: string, results: boolean[]): void => {
    verdicts.push({ target, ok: results.filter(Boolean).length, of: results.length });
  };

  // 1. one row per game a person can start
  {
    const payback: boolean[] = [];
    const share: boolean[] = [];
    out.push(
      "## 1. Every start",
      "",
      `Good player: grows lines to several stops and tries its first line out before it chooses. Rates: what the map's fares are multiplied by (a random map's own, the range over the maps). Best first line: every likely opening line is built on its own; the years the best one needs to earn back track, stations and trains at its second year's profit (Normal, median of the maps; target ${TARGETS.firstLinePayback.join("-")}), and how many of the lines tried do it within five years. Profit: median a year in 1830 dollars, Normal.`,
      `Hard: its profit of ${ERA_YEARS} years as a share of Normal's (target ${TARGETS.hardShare.map((x) => `${x * 100} %`).join("-")}). Starts the New Game screen calls expert are shown, not judged.`,
      "",
    );
    const body = CASES.flatMap(({ name, map, start }) => {
      const n = pick(map, start, "normal", "good");
      const h = pick(map, start, "hard", "good");
      if (!n.length) return [];
      const ls = lineRows.filter((r) => r.map === map && r.start === start);
      const pb = median(ls.map((r) => r.payback ?? Infinity));
      const pbOk = within(pb, TARGETS.firstLinePayback);
      const isJudged = judged(map, start);
      const verdict = (ok: boolean): string => (isJudged ? mark(ok) : "(expert)");
      if (ls.length && isJudged) payback.push(pbOk);
      const total = (rs: Row[]): number => median(rs.map((r) => mean(r, 1, ERA_YEARS)));
      const s = total(n) > 0 ? total(h) / total(n) : NaN;
      const sOk = within(s, TARGETS.hardShare);
      if (h.length && isJudged) share.push(sOk);
      const broke = (rs: Row[]): string =>
        `${rs.filter((r) => r.bankruptYear !== null).length} of ${rs.length}`;
      return [
        [
          name,
          ls.length ? `${Number.isFinite(pb) ? pb.toFixed(1) : "never"} ${verdict(pbOk)}` : "-",
          ls.length
            ? `${median(ls.map((r) => r.withinFive))} of ${median(ls.map((r) => r.tried))}`
            : "-",
          k(median(n.map((r) => mean(r, 4, 5)))),
          k(median(n.map((r) => mean(r, 9, 10)))),
          ratesOf(n),
          h.length
            ? `${Number.isFinite(s) ? `${Math.round(s * 100)} %` : "Normal loses money"} ${verdict(sOk)}`
            : "-",
          `${broke(n)} / ${broke(h)}`,
        ],
      ];
    });
    table(
      [
        "Game",
        "Best first line",
        "Within 5 years",
        "Profit, years 4-5",
        "Years 9-10",
        "Rates",
        "Hard / Normal",
        "Bankrupt, Normal / Hard",
      ],
      body,
    );
    judge(`Best first line pays back in ${TARGETS.firstLinePayback.join("-")} years`, payback);
    judge(`Hard earns ${TARGETS.hardShare.map((x) => x * 100).join("-")} % of Normal`, share);
  }

  // every single map
  {
    const level: boolean[] = [];
    const single: boolean[] = [];
    const { mapProfit, mapFactor, expertShare, mapsWithinTwo } = TARGETS;
    out.push(
      "## 2. Every single map",
      "",
      `Good player, Normal, operating profit a year over ${ERA_YEARS} years in 1830 dollars. Targets: the middle game within a factor of ${mapFactor} of ${k(mapProfit)} (expert starts: ${k(mapProfit * expertShare)}), whatever the map; and of a start's random maps at least ${mapsWithinTwo * 100} % within a factor of two of the middle one. A map that is off: \`npm run balance:map -- <map>\`.`,
      "",
    );
    const body = CASES.flatMap(({ name, map, start }) => {
      const v = pick(map, start, "normal", "good")
        .map((r) => mean(r, 1, ERA_YEARS))
        .sort((a, b) => a - b);
      if (!v.length) return [];
      const isJudged = judged(map, start);
      const middle = median(v);
      const target = mapProfit * (isJudged ? 1 : expertShare);
      const ok = within(middle, [target / mapFactor, target * mapFactor]);
      level.push(ok);
      const near = v.filter((x) => within(x, [middle / 2, middle * 2])).length;
      const nearOk = near / v.length >= mapsWithinTwo;
      if (map === "random" && isJudged) single.push(nearOk);
      return [
        [
          name,
          `${k(middle)} ${mark(ok)}`,
          `${near} of ${v.length}${map !== "random" ? "" : isJudged ? ` ${mark(nearOk)}` : " (expert)"}`,
          v.map((x) => Math.round(x / 1000)).join(", "),
        ],
      ];
    });
    table(["Game", "Middle", "Within a factor of two of it", "Each game, $k"], body);
    judge(`Every start offers about ${k(mapProfit)} a year`, level);
    judge("Single random maps within a factor of two of their start's middle", single);
  }

  // 3. start years against each other
  {
    const res: boolean[] = [];
    out.push(
      "## 3. Start years against each other",
      "",
      `Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most ${TARGETS.eraRatio}x the poorest. Starts the New Game screen calls expert are left out.`,
      "",
    );
    const body = (
      [
        [4, 5],
        [9, 10],
      ] as const
    ).map(([from, to]) => {
      const v = JUDGED_STARTS.map((s) =>
        median(pick("random", s, "normal", "good").map((r) => mean(r, from, to))),
      );
      if (!v.every(Number.isFinite)) return [`${from}-${to}`, ...v.map(k), "-"];
      const lo = Math.min(...v);
      const ratio = lo > 0 ? Math.max(...v) / lo : Infinity;
      res.push(ratio <= TARGETS.eraRatio);
      return [
        `${from}-${to}`,
        ...v.map(k),
        `${Number.isFinite(ratio) ? `${ratio.toFixed(1)}x` : "a start loses money"} ${mark(ratio <= TARGETS.eraRatio)}`,
      ];
    });
    table(["Years", ...JUDGED_STARTS.map(String), "Richest / poorest"], body);
    judge(`Start years within ${TARGETS.eraRatio}x of each other`, res);
  }

  // 4. goals
  {
    const res: boolean[] = [];
    out.push(
      "## 4. Goals",
      "",
      `Good player, Normal, whole games to the year the last money goal is due (random maps: ${RANDOM_GOAL_YEARS - 1} years). The goals were set on other games than these. Target: gold in a third to two thirds of the games. Only gold goals that ask for money are judged, and bronze and silver are shown: the bots earn, they do not aim for towns or deliveries. A random map asks for profit or for revenue; every random game is held against both. "Middle game": the best year of the middle game, as a share of the goal. Single maps have few games: "off, could be luck" is a count that a goal within the target gives by chance more than once in ${Math.round(1 / CLEARLY)} times.`,
      "",
    );
    const totals = { hits: 0, n: 0 };
    const body = CASES.flatMap(({ name, map, start }) => {
      const games = rows.filter((r) => r.kind === "free" && r.map === map && r.start === start);
      if (!games.length) return [];
      const cell = (tier: string): string => {
        const all = games.flatMap((r) =>
          judgedGoals(r).flatMap((g) => (g.tier === tier ? [{ ...g, row: r }] : [])),
        );
        return [...new Set(all.map((g) => g.type))]
          .map((type) => {
            const gs = all.filter((g) => g.type === type);
            const { amount, byYear } = gs[0]!;
            const years = gs.flatMap((g) => g.inTime ?? []);
            const text = `${type}${amount ? ` ${amount.toLocaleString("en-US")}` : ""} by ${byYear}: ${years.length} of ${gs.length}${years.length ? ` (median ${Math.round(median(years))})` : ""}`;
            if (!amount || !isMoney(type)) return tier === "gold" ? `${text}, not judged` : text;
            const metric = type === "annualProfit" ? "profit" : "revenue";
            const middle = median(gs.map((g) => best(g.row, metric, byYear))) / amount;
            return `${text}, middle game ${Math.round(100 * middle)} %`;
          })
          .join("; ");
      };
      const gold = games.flatMap((r) =>
        judgedGoals(r).filter((g) => g.tier === "gold" && isMoney(g.type)),
      );
      const hits = gold.filter((g) => g.inTime !== null).length;
      totals.hits += hits;
      totals.n += gold.length;
      const ok = within(hits / gold.length, TARGETS.goldShare);
      if (gold.length) res.push(ok);
      // profit and revenue of one game go together, so a random game counts once
      const luck = chanceOfLuck(
        Math.round((hits * games.length) / Math.max(1, gold.length)),
        games.length,
      );
      const judgement = !gold.length
        ? ""
        : ` ${ok ? "ok" : luck >= CLEARLY ? "**off**, could be luck" : "**off**"}`;
      return [
        [
          name,
          cell("bronze"),
          cell("silver"),
          cell("gold") + judgement,
          `${games.filter((r) => r.bankruptYear !== null).length} of ${games.length}`,
        ],
      ];
    });
    table(["Game", "Bronze", "Silver", "Gold", "Bankrupt"], body);
    if (totals.n) {
      const share = totals.hits / totals.n;
      const ok = within(share, TARGETS.goldShare);
      out.push(
        `All gold goals together: ${totals.hits} of ${totals.n} (${Math.round(100 * share)} %) ${mark(ok)}`,
        "",
      );
      judge("Gold reached in about half of games, all maps together", [ok]);
    }
    judge("Gold reached in about half of games, map by map", res);
  }

  // 5. simple player
  {
    out.push(
      "## 5. The simple player (no target yet)",
      "",
      "The same starts by a player who keeps to one network and at most 8 trains a line, and reads the passenger figures the game shows. Median yearly profit in 1830 dollars.",
      "",
    );
    const body = CASES.flatMap(({ name, map, start }) => {
      const n = pick(map, start, "normal", "simple");
      const h = pick(map, start, "hard", "simple");
      if (!n.length) return [];
      const broke = (rs: Row[]): string =>
        `${rs.filter((r) => r.bankruptYear !== null).length} of ${rs.length}`;
      const at = (rs: Row[], a: number, b: number): string =>
        k(median(rs.map((r) => mean(r, a, b))));
      return [
        [name, at(n, 4, 5), at(n, 9, 10), at(h, 4, 5), at(h, 9, 10), `${broke(n)} / ${broke(h)}`],
      ];
    });
    table(
      [
        "Game",
        "Normal, years 4-5",
        "Years 9-10",
        "Hard, years 4-5",
        "Years 9-10",
        "Bankrupt, Normal / Hard",
      ],
      body,
    );
  }

  const head = [
    "# Balance report",
    "",
    "Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set",
    "(`tools/bench/balance/targets.ts`). Do not edit by hand.",
    "",
    `Code ${rows[0]?.code ?? "-"}, ${rows.length} games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.`,
    "The players are bots: where they and a person's own games disagree, the person is right.",
    "",
    "| Target | Met |",
    "|---|---|",
    ...verdicts.map((v) => `| ${v.target} | ${v.ok} of ${v.of} |`),
    "",
  ];
  return { text: [...head, ...out].join("\n"), verdicts };
}

export function writeReport(rows: readonly (Row | LineRow)[]): void {
  writeFileSync("docs/BALANCE_REPORT.md", buildReport(rows).text);
}

if (process.argv[1]?.endsWith("balance/report.ts"))
  writeReport(
    readFileSync("docs/bench/balance.jsonl", "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as Row | LineRow),
  );
