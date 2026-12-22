/** Phase 95: a steel mill needs coal and ore. What a coal line alone, an ore line alone and both to the same mill earn, year by year.
 *   npx tsx tools/bench/phase95Coal.ts <savedCompany.json> (see phase95.ts) */
import { readFileSync } from "node:fs";
import { INDUSTRIES } from "../../src/data/industries";
import type { CargoType } from "../../src/data/cargo";
import { deserializeGameState } from "../../src/save/serialize";
import { advanceOneHour } from "../../src/sim/tick";
import { estimateNewTrain } from "../../src/sim/trains/estimate";
import { booksProfit } from "../../src/sim/trains/profit";
import { forkBot } from "./strategist/fork";
import { createStrongBot } from "./strongBot";

const saved = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const bot = createStrongBot(deserializeGameState(saved.state), saved.memory);
const s = bot.state;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y);
const mills = s.industries.filter((i) => i.type === "steelMill");
const near = (cargo: CargoType, mill: (typeof mills)[number]): typeof mills =>
  s.industries
    .filter((i) => (INDUSTRIES[i.type].produces[cargo] ?? 0) > 0 && dist(i, mill) >= 12)
    .sort((a, b) => dist(a, mill) - dist(b, mill));
// the sink's place in the bot's list (nearest first)
const sinkIndex = (
  from: (typeof mills)[number],
  cargo: CargoType,
  mill: (typeof mills)[number],
): number => {
  for (let i = 0; i < bot.sinkCount(from.id, cargo); i++)
    if (bot.sinkAt(from.id, cargo, i)?.industry === mill.id) return i;
  return -1;
};
for (const mill of mills.slice(0, 3)) {
  const pick = (cargo: CargoType) =>
    near(cargo, mill)
      .map((i) => ({
        kind: "freight" as const,
        industry: i.id,
        cargo,
        sink: sinkIndex(i, cargo, mill),
        d: dist(i, mill),
      }))
      .find((x) => x.sink >= 0);
  const coal = pick("coal");
  const ore = pick("ironOre");
  for (const [label, specs] of [
    ["coal", [coal]],
    ["ore", [ore]],
    ["both", [coal, ore]],
  ] as const) {
    if (specs.some((x) => !x)) continue;
    const b = forkBot(bot);
    b.state.cash += 2e7;
    const had = b.lines.length;
    const built = specs.every((x) => b.projectFor(x!)?.build());
    if (!built) {
      console.log(s.startYear, `mill ${mill.id}`, label, "can't be built");
      continue;
    }
    const lines = b.lines.slice(had);
    const est = lines.map((l) => {
      const t = b.state.trains.find((x) => x.id === l.trains[0])!;
      const others = { ...b.state, trains: b.state.trains.filter((x) => x !== t) };
      const e = estimateNewTrain(
        others,
        t.locoModelId,
        t.cars.map((c) => c.cargoType),
        t.orders,
      );
      return e ? Math.round(e.profit / 1000) : null;
    });
    const books: string[] = [];
    for (let y = 0; y < 3; y++) {
      for (let h = 0; h < 360 * 24; h++) advanceOneHour(b.state);
      books.push(
        lines
          .map((l) =>
            Math.round(
              b.state.trains
                .filter((t) => l.trains.includes(t.id))
                .reduce((n, t) => n + booksProfit(t.profit.lastYear), 0) / 1000,
            ),
          )
          .join("+"),
      );
    }
    console.log(
      s.startYear,
      `mill ${mill.id}`,
      label,
      `${specs.map((x) => Math.round(x!.d)).join("+")} tiles`,
      "wizard estimate",
      est.join("+"),
      "k | trains' profit by year",
      books.join(", "),
      "k | mill stock",
      JSON.stringify(b.state.industryEconomy.get(mill.id)!.inputStock),
    );
  }
}
