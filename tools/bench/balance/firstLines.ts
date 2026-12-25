/** Phase 98: how good is the best first line? On day one builds every promising line, one per copy of the new company (money no object),
 * lets the copy run two years without a player and reads the second year: operating profit against everything the line cost.
 *   npx tsx tools/bench/balance/firstLines.ts <region|random> <startYear> <seed>
 * One JSON line: the best lines the company could have paid for, and the line the test player picks itself.
 * With a job id and a code as 4th and 5th arguments (run.ts): only the report's row, `ROW {json}`; 6th its stamp, 7th a rate level to use instead of the map's own. */
import { buildImprovement, creditLimit } from "../../../src/sim/commands";
import { CARGO, type CargoType } from "../../../src/data/cargo";
import { ledgerOperatingProfit } from "../../../src/data/finance";
import { INDUSTRIES } from "../../../src/data/industries";
import { routeDemandPerMonth } from "../../../src/sim/stations/passengerFlows";
import { createGameState, type GameState } from "../../../src/sim/state";
import { advanceOneHour } from "../../../src/sim/tick";
import { newGameOptionsFor, playCompany } from "../difficulty/play";
import { createStrongBot, type StrongBot } from "../strongBot";
import { forkBot } from "../strategist/fork";
import type { LineRow } from "./targets";

const [, , region = "random", start = "1830", seedArg = "1", rowId, code, stamp, rate] =
  process.argv;
const seed = Number(seedArg);
const year = Number(start);
const spec0 = {
  kind: region === "random" ? "random" : "region",
  id: region,
  startYear: year,
  difficulty: "normal",
} as const;
const bot = createStrongBot(createGameState(newGameOptionsFor(spec0, seed)));
bot.setReadsDemand(true);
const s = bot.state;
if (rate) s.rateLevel = Number(rate);
const affordable = s.cash + creditLimit(s);
type LineSpec = Parameters<StrongBot["projectFor"]>[0];

// --- candidates: the pairs of towns with the most passenger-tiles, the best producers, the
const towns = s.cities.filter((c) => c.tiles.length > 0 && c.population >= 3_000);
const pairs: Array<{ spec: LineSpec; score: number }> = [];
for (const a of towns)
  for (const b of towns) {
    if (a.id >= b.id) continue;
    const d = Math.hypot(a.anchorX - b.anchorX, a.anchorY - b.anchorY);
    if (d < 8 || d > 70) continue;
    const people = 2 * routeDemandPerMonth(a.population, b.population, d, year);
    pairs.push({ spec: { kind: "pair", a: a.id, b: b.id }, score: (people * d) / (d + 20) });
  }
pairs.sort((p, q) => q.score - p.score);
const freight: Array<{ spec: LineSpec; score: number }> = [];
for (const i of s.industries)
  for (const cargo of Object.keys(INDUSTRIES[i.type].produces) as CargoType[]) {
    if (CARGO[cargo].era > year || CARGO[cargo].chainLeg) continue;
    const loads = (s.industryEconomy.get(i.id)?.monthlyOutput[cargo] ?? 0) / CARGO[cargo].capacity;
    const n = bot.sinkCount(i.id, cargo);
    // the farther buyers pay more: the middle and the last of those in range
    for (const sink of new Set([Math.floor(n / 2), n - 1]))
      if (sink >= 0)
        freight.push({
          spec: { kind: "freight", industry: i.id, cargo, sink },
          score: loads * CARGO[cargo].baseRate,
        });
  }
freight.sort((p, q) => q.score - p.score);
function groups<T>(items: readonly T[], keyOf: (item: T) => string): T[][] {
  const by = new Map<string, T[]>();
  for (const item of items) {
    const group = by.get(keyOf(item));
    if (group) group.push(item);
    else by.set(keyOf(item), [item]);
  }
  return [...by.values()];
}
/** The best three routes of each cargo, so that one cargo does not fill the list. */
const freightPicks = groups(freight, (f) => (f.spec as { cargo: CargoType }).cargo).flatMap((g) =>
  g.slice(0, 3),
);
const specs = [...pairs.slice(0, 16).map((p) => p.spec), ...freightPicks.map((p) => p.spec)];

function runYears(st: GameState): void {
  for (let h = 0; h < 2 * 360 * 24; h++) advanceOneHour(st);
}
const name = (id: number): string => s.cities.find((c) => c.id === id)!.name;
interface Tried {
  what: string;
  tiles: number;
  trains: number;
  costK: number;
  netK: number;
  payback: number | null;
  /** What the test player expected of it. */
  botPayback: number | null;
}
const tried: Tried[] = [];
for (const spec of specs)
  for (const trains of spec.kind === "pair" ? [1, 2, 4] : [1, 3]) {
    const b = forkBot(bot);
    b.setReadsDemand(true);
    b.state.cash += 2e7;
    const cash = b.state.cash;
    const p = b.projectFor(spec);
    if (!p || !p.build()) break;
    const line = b.lines[0]!;
    while (line.trains.length < trains) if (!b.addTrain(line)) break;
    // livestock only loads where there are pens; a player reads that on the station
    if (spec.kind === "freight" && spec.cargo === "livestock")
      buildImprovement(b.state, line.stops[0]!.id, "livestockPens");
    const cost = cash - b.state.cash;
    if (cost > affordable) break;
    runYears(b.state);
    const net = ledgerOperatingProfit(b.state.finance.lastYear);
    tried.push({
      what:
        spec.kind === "pair"
          ? `${name(spec.a)}-${name(spec.b)}`
          : spec.kind === "freight"
            ? `${spec.cargo} ${spec.industry}/${spec.sink}`
            : spec.kind,
      tiles: b.state.trackGraph.edgeCount,
      trains: line.trains.length,
      costK: Math.round(cost / 1000),
      netK: Math.round(net / 1000),
      payback: net > 0 ? Math.round((10 * cost) / net) / 10 : null,
      botPayback: Number.isFinite(p.payback) ? Math.round(p.payback * 10) / 10 : null,
    });
  }
tried.sort((a, b) => (a.payback ?? 999) - (b.payback ?? 999));
if (rowId) {
  /** Each line once, at its best number of trains. */
  const lines = groups(tried, (t) => t.what).map((g) => g[0]!);
  const row: LineRow = {
    kind: "line",
    id: rowId,
    code: code ?? "",
    stamp: stamp ?? "",
    map: region as LineRow["map"],
    start: year,
    seed,
    ...(rate ? { rate: Number(rate) } : {}),
    payback: lines[0]?.payback ?? null,
    withinFive: lines.filter((t) => t.payback !== null && t.payback <= 5).length,
    tried: lines.length,
    best: lines
      .slice(0, 3)
      .map(({ what, trains, costK, netK, payback }) => ({ what, trains, costK, netK, payback })),
  };
  console.log("ROW " + JSON.stringify(row));
  process.exit(0);
}
let own: string[] = [];
const played = playCompany(spec0, "cautious", {
  seed,
  years: 2,
  quick: true,
  smartTrains: true,
  separateLines: true,
  readsDemand: true,
  onYear: (_s, b) => (own = b.lines.map((l) => l.cities.map((c) => c.name).join("-") || l.cargo)),
});
console.log(
  JSON.stringify({
    region,
    start: year,
    seed,
    tried: tried.length,
    paying: tried.filter((t) => t.payback !== null && t.payback <= 3).length,
    best: tried.slice(0, 4),
    forecasts: tried.map((t) => [t.what, t.trains, t.payback, t.botPayback]),
    own,
    ownPayback: played.paybackYears,
    ownCapitalK: Math.round((played.firstLineCapital ?? 0) / 1000),
    ownProfitK: played.profit.map((p) => Math.round(p / 1000)),
  }),
);
