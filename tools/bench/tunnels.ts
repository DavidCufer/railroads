/** Phase 114: over the hill or through it? Five mountain crossings on two real maps, built both ways and run.
 * `npx tsx tools/bench/tunnels.ts [us-west|central-eu] [year=1870] [years=3] [CityA-CityB]` */
import * as commands from "../../src/sim/commands";
import { landPrices } from "../../src/sim/economy/land";
import { createGameState, type GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { findBuildPath } from "../../src/sim/track/pathfind";
import { tunnelOption, type TunnelOption } from "../../src/sim/track/tunnelPlan";
import { buyableLocomotivesIn } from "../../src/data/trains";
import type { RegionId } from "../../src/sim/regions/types";
import type { CargoType } from "../../src/data/cargo";

const region = (process.argv[2] ?? "central-eu") as RegionId;
const year = Number(process.argv[3] ?? 1870);
const years = Number(process.argv[4] ?? 3);
/** `Trieste-Graz`: just that pair, however small the gain. */
const only = process.argv[5];
const fresh = (): GameState => {
  const s = createGameState({ seed: 5, region, startYear: year });
  s.cash = 1e9;
  return s;
};

interface Crossing {
  a: number;
  b: number;
  names: string;
  drawn: number[];
  option: TunnelOption;
}

function crossings(count: number): Crossing[] {
  const s = fresh();
  const out: Crossing[] = [];
  const cities = s.cities.filter((c) => !c.foundingYear || c.foundingYear <= year);
  const w = s.map.width;
  const pairs = cities.flatMap((a, i) =>
    cities
      .slice(i + 1)
      .map((b) => ({ a, b, d: Math.hypot(a.anchorX - b.anchorX, a.anchorY - b.anchorY) })),
  );
  pairs.sort((x, y) => x.d - y.d);
  const used = new Map<number, number>();
  for (const { a, b, d } of pairs) {
    if (only ? only !== `${a.name}-${b.name}` : d < 12 || d > 60) continue;
    if ((used.get(a.id) ?? 0) > 0 || (used.get(b.id) ?? 0) > 0) continue;
    const from = a.anchorY * w + a.anchorX;
    const to = b.anchorY * w + b.anchorX;
    const drawn = findBuildPath(s.map, from, to, year, {
      respectTurns: { graph: s.trackGraph, stationTiles: new Set() },
      land: landPrices(s),
    });
    if (!drawn) continue;
    const option = tunnelOption(s, drawn, year);
    if (!option || (!only && option.quicker < 0.04)) continue;
    out.push({ a: from, b: to, names: `${a.name}-${b.name}`, drawn, option });
    used.set(a.id, 1);
    used.set(b.id, 1);
    if (out.length === count) break;
  }
  return out;
}

/** Builds the line one way, puts `trains` on it and returns price and yearly cash from running it. */
function play(c: Crossing, through: boolean, trains: number, kind: "busy" | "quiet") {
  const s = fresh();
  // a busy line is one between big cities: the two ends grow sixfold
  if (kind === "busy")
    for (const city of s.cities)
      if ([c.a, c.b].includes(city.anchorY * s.map.width + city.anchorX))
        city.population = Math.max(city.population * 6, 300_000);
  const path = through ? c.option.path : c.drawn;
  const plan = commands.computeBuildPlan(s, path, undefined, through);
  const ok = (r: commands.CommandResult, what: string): void => {
    if (!r.ok) throw new Error(`${what}: ${r.reason}`);
  };
  ok(commands.buildTrack(s, path, undefined, through), "track");
  for (const tile of [c.a, c.b]) ok(commands.buildStation(s, tile, "terminal"), "station");
  const [x, y] = s.stations.map((st) => st.id) as [number, number];
  for (const st of s.stations) {
    st.hasEngineShed = true;
    st.hasWaterTower = true;
  }
  // a double line, so that the trains only meet the hill and not each other
  if (trains > 1) ok(commands.upgradeTrack(s, path), "double");
  const locos = buyableLocomotivesIn(year).filter((l) => !l.passengerMailOnly);
  const loco = locos.reduce((best, l) => (l.power > best.power ? l : best), locos[0]!);
  const cars: CargoType[] = Array.from({ length: loco.maxCars }, (_, i) =>
    i % 4 !== 3 ? "passengers" : "mail",
  );
  for (let i = 0; i < trains; i++) {
    ok(commands.buyTrain(s, x, loco.id, cars), "train");
    const t = s.trains[s.trains.length - 1]!;
    ok(
      commands.setOrders(
        s,
        t.id,
        [x, y].map((stationId) => ({ stationId, rule: "auto" as const })),
      ),
      "orders",
    );
    for (let h = 0; h < 24 * 4; h++) advanceOneHour(s);
  }
  const before = s.cash;
  for (let h = 0; h < 24 * 360 * years; h++) advanceOneHour(s);
  return { price: plan.cost, profit: (s.cash - before) / years, loco: loco.id };
}

const k = (n: number): string => `${(n / 1000).toFixed(0)}k`;
for (const c of crossings(5)) {
  const spans = c.option.plan.tunnels;
  console.log(
    `${c.names}: line ${c.drawn.length}/${c.option.path.length} tiles, tunnels ${spans.map((t) => `${t.to - t.from}t d${t.depth.toFixed(1)}`).join("+")} = ${k(c.option.tunnelCost)}, ${(c.option.quicker * 100).toFixed(0)}% quicker`,
  );
  for (const [trains, label] of [
    [1, "quiet"],
    [5, "busy"],
  ] as const) {
    const over = play(c, false, trains, label);
    const through = play(c, true, trains, label);
    const gain = through.profit - over.profit;
    const extra = through.price - over.price;
    console.log(
      `  ${label} (${trains} x ${over.loco}): over ${k(over.price)} earns ${k(over.profit)}/y, through ${k(through.price)} earns ${k(through.profit)}/y; extra ${k(extra)}, gain ${k(gain)}/y, payback ${gain > 0 ? (extra / gain).toFixed(1) + " y" : "never"}`,
    );
  }
}
