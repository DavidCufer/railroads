/**
 * Phase 113: whole games against the rival railway, by the balance report's two players.
 *   npx tsx tools/bench/rival.ts <seed> <years> [simple|good] [easy|normal|hard] [--plain: without the rival] [--save=<folder>: a save of every year]
 */
import { writeFileSync } from "node:fs";
import { exportSaveJson } from "../../src/save";
import { RIVAL_REGIONS } from "../../src/data/rival";
import {
  quarterPrice,
  forSale,
  playerValue,
  rivalValue,
  yearProfit,
} from "../../src/sim/rival/company";
import { playCompany } from "./difficulty/play";

const [seed = "1", years = "15", player = "good", difficulty = "normal"] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith("--"));
const rival = !process.argv.includes("--plain");
const good = player === "good";
const folder = process.argv.find((a) => a.startsWith("--save="))?.slice(7);
const M = (x: number): string => (x / 1e6).toFixed(2);
let seen = -1;
const t0 = Date.now();
playCompany(
  {
    kind: "region",
    id: RIVAL_REGIONS[0]!,
    startYear: 1860,
    difficulty: difficulty as "normal",
    rival,
  },
  "cautious",
  {
    seed: Number(seed),
    years: Number(years),
    quick: true,
    smartTrains: good,
    separateLines: good,
    heedsNeeds: true,
    readsDemand: true,
    throughLines: good,
    triesFirstLine: good,
    onYear: (s) => {
      if (folder)
        writeFileSync(
          `${folder}/${s.startYear + Math.round(s.ticks / 8640)}.json`,
          exportSaveJson(s),
        );
      const r = s.rival;
      const year = s.startYear + Math.round(s.ticks / 8640) - 1;
      const news = s.news.flatMap((n) => {
        if (n.kind !== "rival" || n.id <= seen) return [];
        return [`${n.event}${n.cityId !== undefined ? ` ${s.cities[n.cityId]!.name}` : ""}`];
      });
      seen = Math.max(seen, ...s.news.map((n) => n.id));
      console.log(
        `${year} you ${M(playerValue(s))}M cash ${M(s.cash)} trains ${s.trains.length}` +
          (r
            ? ` | rival ${M(rivalValue(s))}M cash ${M(r.cash)} profit ${M(yearProfit(r))} towns ${r.towns.length} trains ${r.lines.reduce((n, l) => n + l.trains, 0)}` +
              ` quarter ${forSale(s) ? M(quarterPrice(s)) : "-"} shares ${r.towns
                .filter((t) => t.playerShare !== undefined)
                .map((t) => `${s.cities[t.cityId]!.name.slice(0, 5)} ${t.playerShare!.toFixed(2)}`)
                .join(" ")} | ${news.join(", ")}`
            : ""),
      );
    },
  },
);
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
