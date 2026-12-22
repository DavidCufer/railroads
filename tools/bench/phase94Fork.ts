/** Phase 94: is a stalled company at the game's limit, or does the bench player just stop? Plays the cautious player for `years`,
 * then lets copies of that company run on with no player for two years: as it is, with longer trains, and with more trains on its
 * passenger lines (on credit, so that cash is not the question). Prints the second year's operating profit and what the change cost.
 *   npx tsx tools/bench/phase94Fork.ts <region> <startYear> <seed> <years> */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import { ledgerOperatingProfit } from "../../src/data/finance";
import { locomotiveById } from "../../src/data/trains";
import type { CargoType } from "../../src/data/cargo";
import * as commands from "../../src/sim/commands";
import type { GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { estimateNewTrain } from "../../src/sim/trains/estimate";
import { booksProfit } from "../../src/sim/trains/profit";
import type { Train } from "../../src/sim/trains/types";
import { playCompany } from "./difficulty/play";
import { forkState } from "./strategist/fork";

const [, , region = "central-eu", year = "1870", seed = "1", years = "5"] = process.argv;
// `P94_STATE=<dir>`: keep the played company there, so that a rerun starts from it.
const kept =
  process.env["P94_STATE"] && `${process.env["P94_STATE"]}/${region}-${year}-${seed}-${years}.json`;
let last: GameState | undefined;
if (kept && existsSync(kept)) last = deserializeGameState(JSON.parse(readFileSync(kept, "utf8")));
else {
  playCompany(
    { kind: "region", id: region, startYear: Number(year), difficulty: "normal" },
    "cautious",
    { seed: Number(seed), years: Number(years), quick: true, onYear: (s) => (last = forkState(s)) },
  );
  if (kept) writeFileSync(kept, JSON.stringify(serializeGameState(last!)));
}
const base = last!;
const pax = (n: number): CargoType[] => Array<CargoType>(n).fill("passengers");
const isPax = (t: Train): boolean => t.cars.some((c) => c.cargoType === "passengers");
const key = (t: Train): string => t.orders.map((o) => o.stationId).join("-");
const name = (s: GameState, t: Train): string =>
  t.orders.map((o) => s.stations.find((x) => x.id === o.stationId)?.name ?? "?").join(" > ");

for (const g of Map.groupBy(base.trains, key).values()) {
  const t = g[0]!;
  const e = estimateNewTrain(base, t.locoModelId, pax(4), t.orders);
  console.log(
    `LINE ${name(base, t)} | trains ${g.length} cars ${g.map((x) => x.cars.length).join("/")} ${t.locoModelId} | last year ${g.map((x) => Math.round(booksProfit(x.profit.lastYear) / 1000)).join("/")}k | one more 4-car passenger train, estimate ${e ? Math.round(e.profit / 1000) : "-"}k, company gain ${e ? Math.round(e.gain / 1000) : "-"}k`,
  );
}

function run(label: string, change: (s: GameState) => void): void {
  const s = forkState(base);
  s.cash += 5e6;
  const cash = s.cash;
  change(s);
  const cost = cash - s.cash;
  const profits: number[] = [];
  let blocked = 0;
  let total = 0;
  for (let y = 0; y < 2; y++) {
    for (let h = 0; h < 360 * 24; h++) {
      advanceOneHour(s);
      for (const t of s.trains) {
        total++;
        if (t.status === "waitingForBlock") blocked++;
      }
    }
    profits.push(Math.round(ledgerOperatingProfit(s.finance.lastYear) / 1000));
  }
  console.log(
    `FORK ${region} ${year} s${seed} ${label}: cost ${Math.round(cost / 1000)}k, operating profit ${profits.join(" then ")}k, trains ${s.trains.length}, waiting for track ${Math.round((100 * blocked) / total)}% of the time`,
  );
}
const longer =
  (n: number) =>
  (s: GameState): void => {
    for (const t of s.trains)
      if (isPax(t) && t.cars.length < n)
        commands.editConsist(s, t.id, pax(Math.min(n, locomotiveById(t.locoModelId)!.maxCars)));
  };
const more =
  (n: number, cars: number) =>
  (s: GameState): void => {
    for (const g of Map.groupBy(s.trains.filter(isPax), key).values()) {
      const t = g[0]!;
      const shed = t.orders.find(
        (o) => s.stations.find((x) => x.id === o.stationId)?.hasEngineShed,
      );
      if (!shed) continue;
      for (let i = 0; i < n; i++) {
        if (!commands.buyTrain(s, shed.stationId, t.locoModelId, pax(cars)).ok) continue;
        commands.setOrders(s, s.trains[s.trains.length - 1]!.id, t.orders);
      }
    }
  };
const double = (s: GameState): void => {
  for (const e of s.trackGraph.allEdges()) if (!e.double) commands.upgradeTrack(s, [e.a, e.b]);
};
const both =
  (...fs: Array<(s: GameState) => void>) =>
  (s: GameState): void => {
    for (const f of fs) f(s);
  };
const ALL: Array<[string, (s: GameState) => void]> = [
  ["as it is", () => {}],
  ["4 cars", longer(4)],
  ["+1 train a line, 4 cars", more(1, 4)],
  ["+2 trains a line, 4 cars", more(2, 4)],
  ["double track", double],
  ["double track, 4 cars", both(double, longer(4))],
  ["double track, +1 train a line", both(double, more(1, 4))],
  ["double track, 4 cars, +2 trains a line", both(double, longer(4), more(2, 4))],
];
/** One train more on each line by itself: what the estimate's company gain is checked against. */
const one =
  (k: string, cars: number) =>
  (s: GameState): void => {
    const t = s.trains.find((x) => key(x) === k)!;
    const shed = t.orders.find((o) => s.stations.find((x) => x.id === o.stationId)?.hasEngineShed);
    if (!shed || !commands.buyTrain(s, shed.stationId, t.locoModelId, pax(cars)).ok) return;
    commands.setOrders(s, s.trains[s.trains.length - 1]!.id, t.orders);
  };
if (process.argv[6] === "one") {
  run("as it is", () => {});
  for (const k of Map.groupBy(base.trains.filter(isPax), key).keys()) run(`+1 on ${k}`, one(k, 4));
} else for (const [label, change] of ALL) run(label, change);
