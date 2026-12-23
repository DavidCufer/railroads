/** Phase 94: what each payback lever does to a whole company, not to one train. Bench only: data tables are changed in this
 * process, nothing in src/data.
 *   npx tsx tools/bench/phase94.ts <region> <startYear> <seed> <years> [exp=0.5] [engine=1] [track=1] [variant=cautious] [smart=1] [separate=1]
 * exp: distance exponent of route demand; engine: locomotive price x; track: land-track price x (not bridges). Prints one JSON line. */
import {
  PASSENGER_REAL_FARE_ANCHORS,
  ROUTE_DEMAND,
  TRIPS_PER_HEAD_ANCHORS,
} from "../../src/data/economy";
import { TERRAIN_COST_MULTIPLIER } from "../../src/data/track";
import { LOCOMOTIVES } from "../../src/data/trains";
import { booksProfit } from "../../src/sim/trains/profit";
import type { GameState } from "../../src/sim/state";
import { playCompany, type Variant } from "./difficulty/play";

const [, , region = "central-eu", year = "1870", seed = "1", years = "10", ...rest] = process.argv;
const opt = (name: string, dflt: string): string =>
  rest.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) ?? dflt;
const exp = Number(opt("exp", "0.5"));
const engine = Number(opt("engine", "1"));
const track = Number(opt("track", "1"));
ROUTE_DEMAND.distExponent = exp;
/** Phase 96: `trips=1830:0.0113,1860:0.02,...` / `fare=...` replace a whole table. */
function anchors(name: string, table: ReadonlyArray<readonly [number, number]>): void {
  const text = opt(name, "");
  if (text === "") return;
  const rows = text.split(",").map((p) => p.split(":").map(Number) as [number, number]);
  (table as Array<readonly [number, number]>).splice(0, table.length, ...rows);
}
anchors("trips", TRIPS_PER_HEAD_ANCHORS);
anchors("fare", PASSENGER_REAL_FARE_ANCHORS);
for (const l of LOCOMOTIVES as Array<{ cost: number }>) l.cost *= engine;
for (const k of Object.keys(TERRAIN_COST_MULTIPLIER) as Array<keyof typeof TERRAIN_COST_MULTIPLIER>)
  TERRAIN_COST_MULTIPLIER[k] = (TERRAIN_COST_MULTIPLIER[k] ?? 1) * track;
/** `books=1`: a row per year with the ledger ($k), the fleet, the track and how the trains did. */
function books(s: GameState): void {
  const l = s.finance.lastYear;
  const k = (n: number): number => Math.round(n / 1000);
  const profits = s.trains.map((t) => booksProfit(t.profit.lastYear)).sort((a, b) => a - b);
  const load = s.trains.reduce((n, t) => n + (t.loadShare ?? 0), 0) / Math.max(1, s.trains.length);
  console.log(
    "BOOKS " +
      JSON.stringify({
        pax: k(l.passengers),
        mail: k(l.mail),
        frt: k(l.freight),
        contr: k(l.contracts),
        loco: k(l.trainMaintenance),
        crew: k(l.crewWages),
        trk: k(l.trackMaintenance),
        wear: k(l.trackWear),
        stn: k(l.stationMaintenance),
        admin: k(l.administration),
        ptax: k(l.propertyTax),
        itax: k(l.incomeTax),
        rep: k(l.breakdownRepairs),
        int: k(l.interest),
        build: k(l.construction),
        stock: k(l.rollingStock),
        cash: k(s.cash),
        debt: k(s.finance.loans),
        trains: s.trains.length,
        cars: s.trains.reduce((n, t) => n + t.cars.length, 0),
        edges: s.trackGraph.edgeCount,
        dbl: s.trackGraph.allEdges().filter((e) => e.double).length,
        stns: s.stations.length,
        losing: profits.filter((p) => p < 0).length,
        medTrain: k(profits[Math.floor(profits.length / 2)] ?? 0),
        load: Math.round(load * 100),
      }),
  );
}
const r = playCompany(
  {
    kind: region === "random" ? "random" : "region",
    id: region,
    startYear: Number(year),
    difficulty: opt("difficulty", "normal") as "normal",
  },
  opt("variant", "cautious") as Variant,
  {
    seed: Number(seed),
    years: Number(years),
    quick: true,
    smartTrains: opt("smart", "") !== "",
    separateLines: opt("separate", "") !== "",
    ...(opt("books", "") ? { onYear: books } : {}),
  },
);
console.log(
  JSON.stringify({
    region,
    year: Number(year),
    seed: Number(seed),
    label: opt("label", ""),
    difficulty: opt("difficulty", "normal"),
    trips: opt("trips", ""),
    fare: opt("fare", ""),
    exp,
    engine,
    track,
    variant:
      r.variant + (opt("smart", "") ? "+smart" : "") + (opt("separate", "") ? "+separate" : ""),
    profitK: r.profit.map((p) => Math.round(p / 1000)),
    netWorthK: Math.round(r.netWorth / 1000),
    bankrupt: r.bankruptYear,
    firstProfitMonth: r.firstProfitMonth,
    lineCapitalK: r.firstLineCapital === null ? null : Math.round(r.firstLineCapital / 1000),
    linePayback: r.paybackYears,
    idle: r.idleShare,
    lineTiles: r.medianLineTiles,
    seconds: Math.round(r.seconds),
  }),
);
