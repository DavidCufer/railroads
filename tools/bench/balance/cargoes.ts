/** Phase 98: what the good player's lines carry and earn. `npx tsx tools/bench/balance/cargoes.ts <region|random> <start> <seed> <years>`
 * prints, for the last year played, trains, revenue and net a train by cargo. */
import { booksProfit } from "../../../src/sim/trains/profit";
import { ledgerOperatingProfit } from "../../../src/data/finance";
import { playCompany } from "../difficulty/play";

const [, , region = "random", start = "1850", seed = "1", years = "8"] = process.argv;
let out: Record<string, { lines: number; trains: number; revenueK: number; netK: number }> = {};
let profit = 0;
playCompany(
  {
    kind: region === "random" ? "random" : "region",
    id: region,
    startYear: Number(start),
    difficulty: "normal",
  },
  "cautious",
  {
    seed: Number(seed),
    years: Number(years),
    quick: true,
    smartTrains: true,
    separateLines: true,
    readsDemand: true,
    onYear: (s, bot) => {
      out = {};
      profit = Math.round(ledgerOperatingProfit(s.finance.lastYear) / 1000);
      const byId = new Map(s.trains.map((t) => [t.id, t]));
      for (const l of bot.lines) {
        const o = (out[l.cargo] ??= { lines: 0, trains: 0, revenueK: 0, netK: 0 });
        o.lines++;
        for (const id of l.trains) {
          const t = byId.get(id);
          if (!t) continue;
          o.trains++;
          o.revenueK += Math.round(t.profit.lastYear.revenue / 1000);
          o.netK += Math.round(booksProfit(t.profit.lastYear) / 1000);
        }
      }
    },
  },
);
console.log(JSON.stringify({ region, start, seed, years, profitK: profit, cargo: out }));
