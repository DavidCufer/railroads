/** Phase 95: are there good second lines? Plays the `smart` cautious player to the end of year `years`, then builds every promising
 * further line, one per copy of that company (money no object), lets the copy run on for two years without a player, and reads the new
 * line's own second-year result: its trains' books less the upkeep of its track and stations, over everything it cost. Lines that
 * extend an existing one are read from the whole company against a copy that builds nothing.
 *   npx tsx tools/bench/phase95.ts <region> <startYear> <years> <shard>/<of> [cacheDir]
 * One JSON line per candidate and train count. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { buildImprovement } from "../../src/sim/commands";
import { CARGO, type CargoType } from "../../src/data/cargo";
import { ledgerOperatingProfit } from "../../src/data/finance";
import { INDUSTRIES } from "../../src/data/industries";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import { routeDemandPerMonth } from "../../src/sim/stations/passengerFlows";
import type { GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { booksProfit } from "../../src/sim/trains/profit";
import { calendarFromTicks } from "../../src/sim/time";
import { playCompany } from "./difficulty/play";
import { createStrongBot, type StrongBot } from "./strongBot";
import { forkBot } from "./strategist/fork";

const [, , region = "central-eu", start = "1870", years = "3", shard = "0/1", dir] = process.argv;
const [k, of] = shard.split("/").map(Number) as [number, number];
const file = dir ? `${dir}/p95-${region}-${start}-${years}.json` : undefined;
let base: StrongBot | undefined;
if (file && existsSync(file)) {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  base = createStrongBot(deserializeGameState(saved.state), saved.memory);
} else {
  playCompany(
    { kind: "region", id: region, startYear: Number(start), difficulty: "normal" },
    "cautious",
    {
      seed: 1,
      years: Number(years),
      quick: true,
      smartTrains: true,
      onYear: (_s, bot) => (base = forkBot(bot)),
    },
  );
  if (file)
    writeFileSync(
      file,
      JSON.stringify({ state: serializeGameState(base!.state), memory: base!.exportMemory() }),
    );
}
if (of === 0) process.exit(0); // only play and keep the company
const bot = base!;
bot.setExtendReach(70);
const s = bot.state;
const year = calendarFromTicks(s.startYear, s.ticks).year;
type LineSpec = Parameters<StrongBot["projectFor"]>[0];

// --- candidates: the pairs of towns with the most passenger-tiles, the best producers, the towns nearest a line's end
const towns = s.cities.filter((c) => c.tiles.length > 0 && c.population >= 3_000);
const served = new Set(bot.lines.flatMap((l) => l.cities.map((c) => c.id)));
const direct = new Set(
  bot.lines.flatMap((l) => l.cities.flatMap((a) => l.cities.map((b) => `${a.id}-${b.id}`))),
);
const pairs: Array<{ spec: LineSpec; score: number }> = [];
for (const a of towns)
  for (const b of towns) {
    if (a.id >= b.id || direct.has(`${a.id}-${b.id}`)) continue;
    const d = Math.hypot(a.anchorX - b.anchorX, a.anchorY - b.anchorY);
    if (d < 10 || d > 70) continue;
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
/** The best three routes of each cargo, so that one cargo does not fill the list. */
const freightPicks = [
  ...Map.groupBy(freight, (f) => (f.spec as { cargo: CargoType }).cargo).values(),
].flatMap((g) => g.slice(0, 3));
const extend = towns
  .filter((c) => !served.has(c.id))
  .sort((p, q) => q.population - p.population)
  .slice(0, 6)
  .map((c): LineSpec => ({ kind: "extend", city: c.id }));
const specs = [
  ...pairs.slice(0, 14).map((p) => p.spec),
  ...freightPicks.map((p) => p.spec),
  ...extend,
];

function runYears(st: GameState): void {
  for (let h = 0; h < 2 * 360 * 24; h++) advanceOneHour(st);
}
const kUsd = (n: number): number => Math.round(n / 1000);
const nothing = forkBot(bot).state;
nothing.cash += 2e7;
runYears(nothing);
const without = ledgerOperatingProfit(nothing.finance.lastYear);
const name = (id: number): string => s.cities.find((c) => c.id === id)!.name;

specs.forEach((spec, i) => {
  if (i % of !== k) return;
  for (const trains of spec.kind === "extend" ? [0, 2] : spec.kind === "pair" ? [2, 4] : [1, 3]) {
    const b = forkBot(bot);
    b.setExtendReach(70);
    b.state.cash += 2e7;
    const cash = b.state.cash;
    const before = new Set(b.lines);
    const stationsBefore = b.state.stations.length;
    const edgesBefore = b.state.trackGraph.edgeCount;
    const p = b.projectFor(spec);
    if (!p || !p.build()) {
      console.log(JSON.stringify({ region, start, spec, trains, failed: true }));
      return;
    }
    const line = b.lines.find((l) => !before.has(l)) ?? b.lines[0]!;
    if (spec.kind === "extend") for (let n = 0; n < trains; n++) b.addTrain(line);
    else while (line.trains.length < trains) if (!b.addTrain(line)) break;
    // livestock only loads where there are pens; a player reads that on the station
    if (spec.kind === "freight" && spec.cargo === "livestock")
      buildImprovement(b.state, line.stops[0]!.id, "livestockPens");
    const cost = cash - b.state.cash;
    const upkeep = b.lineUpkeepPerYear(
      b.state.trackGraph.edgeCount - edgesBefore,
      b.state.stations.slice(stationsBefore).map((x) => x.type),
      0,
    );
    runYears(b.state);
    const own = b.state.trains
      .filter((t) => line.trains.includes(t.id))
      .reduce((n, t) => n + booksProfit(t.profit.lastYear), 0);
    const company = ledgerOperatingProfit(b.state.finance.lastYear) - without;
    const net = spec.kind === "extend" ? company : own - upkeep;
    console.log(
      JSON.stringify({
        region,
        start: Number(start),
        what:
          spec.kind === "pair"
            ? `${name(spec.a)}-${name(spec.b)}`
            : spec.kind === "extend"
              ? `extend to ${name(spec.city)}`
              : `${spec.cargo} ${spec.industry}/${spec.sink}`,
        kind: spec.kind,
        touches:
          spec.kind === "pair" ? [spec.a, spec.b].filter((x) => served.has(x)).length : undefined,
        tiles: b.state.trackGraph.edgeCount - edgesBefore,
        trains,
        costK: kUsd(cost),
        trainsK: spec.kind === "extend" ? undefined : kUsd(own),
        upkeepK: kUsd(upkeep),
        netK: kUsd(net),
        companyK: kUsd(company),
        payback: net > 0 ? Math.round((10 * cost) / net) / 10 : null,
        botPayback: Number.isFinite(p.payback) ? Math.round(p.payback * 10) / 10 : null,
      }),
    );
  }
});
