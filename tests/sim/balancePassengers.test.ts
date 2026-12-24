/** Phase 26A targets (PLAN): passengers and mail matter. Uses the same headless routes as the
 * balance report (docs/BALANCE.md), 1900 atlantic, Normal difficulty, 100 km. */
import { describe, expect, it } from "vitest";
import { CARGO } from "../../src/data/cargo";
import { buildRoute, measureMean, tickDays } from "./balanceRoutes";
import { ledgerRevenue } from "../../src/data/finance";
import { destinationCounts, destinationSupplyMult } from "../../src/sim/stations/destinations";

const measureRoute = measureMean;

/** The passenger fixture's towns. Phase 53: towns are demand-bound (a pair gets at most `PAIR_DEMAND.maxShare` of a
 * town's trips), and the line a player builds first joins the biggest towns around, not the smallest; 26,000 is the
 * upper end of the "town" tier. A 12,000 town would be a poorer line than the coal fixture's mine for no reason but
 * its size. */
const PAX_TOWN = 26_000;

const ERA = { year: 1900, loco: "atlantic-4-4-2" };

describe("Phase 26A passenger & mail balance", () => {
  // Phase 37: era-based bounds, measured on the same 100 km fixture (Normal, mean of 3 seeds, era loco). Passengers may
  // out-earn freight early (historically true); freight catches up through the Phase 36 industry growth.
  const paxVsCoal = (year: number, loco: string): number => {
    const coal = measureRoute({
      cargo: "coal",
      km: 100,
      year,
      loco,
      producer: "coalMine",
      acceptor: "steelMill",
    });
    const pax = measureRoute({
      cargo: "passengers",
      km: 100,
      year,
      loco,
      population: PAX_TOWN,
      tier: "town",
    });
    return pax.revenue / coal.revenue;
  };

  it("1840s: the Norris carries a Town↔Town line about level with coal (finding: the plan's 1.5-2.5x is not met, 0.93x)", () => {
    // Measured 0.93x (profit 0.86x) before Phase 54: the small Norris consist and slow fares cap passengers as hard as
    // coal. Phase 54 (owner OK): upper bound 1.3 -> 1.6, measured 1.48. A full coal train loses a trip's income at every
    // terminus turn (a steam engine turns in a day); a passenger train that runs part-loaded barely does.
    const ratio = paxVsCoal(1840, "norris-4-2-0");
    expect(ratio).toBeGreaterThan(0.7);
    expect(ratio).toBeLessThan(1.6);
  });

  it("1860s: with the American and 1840s-60s fares passengers earn 0.8-3.5x a coal train", () => {
    const ratio = paxVsCoal(1860, "american-4-4-0");
    // Phase 69 (owner OK 2026-10-24): was > 2, measured 1.78 with travellers at 0.8x (TRIPS_GAME_SCALE); coal is unchanged.
    // Phase 90 (owner OK 2026-11-08, freight rates x2, route demand): was > 1.6, measured 1.52.
    // Phase 96 (owner OK 2026-12-23, trips per head grow until 1880 instead of tripling by 1860): was > 1.2, measured 0.82.
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(3.5);
  });

  it("1900: Town↔Town passengers earn 1.1-3.0x a coal train (measured 2.81x with coal rates x1.4)", () => {
    const ratio = paxVsCoal(1900, "atlantic-4-4-2");
    // Phase 69 (owner OK 2026-10-24): was > 1.8, measured 1.61 with travellers at 0.8x (TRIPS_GAME_SCALE).
    // Phase 80 (owner OK 2026-11-02): was > 1.5, measured 1.477 with passenger fares x0.92; coal is unchanged.
    // Phase 90 (owner OK 2026-11-08, freight rates x2, route demand): was > 1.4, measured 1.39.
    expect(ratio).toBeGreaterThan(1.1);
    // Phase 99 (owner OK 2026-12-23, freight x1.4, no x0.8 and x0.92 on passengers): was < 2.6, measured 2.81.
    expect(ratio).toBeLessThan(3.0);
  });

  it("by 1880 a coal line whose mine grew with its served share earns >= 0.9x a comparable passenger line (simulated 1860-1880)", () => {
    // Same fixture, one Norris on each line from 1840 for forty years, the real industry-growth mechanism
    // (Phase 36): the mine reaches ~2.4x its output; measured coal/pax 1.45x (1860: 1.4x, 1840: 1.0x).
    const revenueIn1880 = (cargo: "coal" | "passengers"): { revenue: number; growth: number } => {
      // Phase 53: from 1860 with the American 4-4-0 (to 1880), not forty years of the 1840 Norris. Fares no longer fall
      // with a slow trip, so a Norris still running in 1880 stays a rich passenger line next to its coal twin for no
      // reason a player would keep it: the fixture follows the engines a company would own.
      const base = { km: 100, year: 1860, loco: "american-4-4-0" };
      const { state } = buildRoute(
        cargo === "coal"
          ? { ...base, cargo, producer: "coalMine", acceptor: "steelMill" }
          : { ...base, cargo, population: 12_000, tier: "town" },
      );
      const sizes = state.cities.map((c) => c.population);
      for (let y = 0; y < 20; y++) {
        tickDays(state, 360);
        // The question is what the mine's growth does to coal against passengers. Phase 53: towns are demand-bound, so a
        // town that tripled would triple its line's takings; hold the towns at their starting size to compare like with like.
        state.cities.forEach((c, i) => (c.population = sizes[i]!));
      }
      return {
        revenue: ledgerRevenue(state.finance.lastYear),
        growth: state.industryEconomy.get(0)?.growthMult ?? 1,
      };
    };
    const coal = revenueIn1880("coal");
    const pax = revenueIn1880("passengers");
    expect(coal.growth).toBeGreaterThan(2);
    expect(coal.revenue / pax.revenue).toBeGreaterThanOrEqual(0.9);
  });

  it("a mail car pays about 1.3× a passenger car per trip, and a mail train earns 0.03–0.35× a passenger train", () => {
    expect(CARGO.mail.baseRate / CARGO.passengers.baseRate).toBeGreaterThan(1.2);
    expect(CARGO.mail.baseRate / CARGO.passengers.baseRate).toBeLessThan(1.4);
    const pax = measureRoute({
      cargo: "passengers",
      km: 100,
      ...ERA,
      population: PAX_TOWN,
      tier: "town",
    });
    const mail = measureRoute({
      cargo: "mail",
      km: 100,
      ...ERA,
      population: PAX_TOWN,
      tier: "town",
    });
    // Measured 0.063 (a mail car is a small load next to a full passenger train); mail is a side line, not 15 % of one.
    // Phase 90 (owner OK 2026-11-08, route demand): was > 0.05, measured 0.043 (a town pair's passenger line earns more).
    expect(mail.revenue / pax.revenue).toBeGreaterThan(0.03);
    expect(mail.revenue / pax.revenue).toBeLessThan(0.35);
  });

  it("a longer line pays more per train-year than a short one with a fast enough engine", () => {
    const short = measureRoute({
      cargo: "coal",
      km: 50,
      ...ERA,
      producer: "coalMine",
      acceptor: "steelMill",
    });
    const long = measureRoute({
      cargo: "coal",
      km: 200,
      ...ERA,
      producer: "coalMine",
      acceptor: "steelMill",
    });
    expect(long.profit).toBeGreaterThan(short.profit * 1.5);
  });

  it("destination bonus: none for a shuttle, +10% per extra destination, capped at +50%", () => {
    expect(destinationSupplyMult(0)).toBe(1);
    expect(destinationSupplyMult(1)).toBe(1);
    expect(destinationSupplyMult(3)).toBeCloseTo(1.2);
    expect(destinationSupplyMult(20)).toBeCloseTo(1.5);
  });

  it("counts distinct destinations of passenger/mail trains only", () => {
    const mk = (cargo: "passengers" | "coal", ids: number[]) =>
      ({
        cars: [{ cargoType: cargo }],
        orders: ids.map((stationId) => ({ stationId, rule: "auto" })),
      }) as never;
    const counts = destinationCounts([
      mk("passengers", [1, 2, 3]),
      mk("passengers", [1, 2]),
      mk("coal", [1, 9]),
    ]);
    expect(counts.get(1)).toBe(2);
    expect(counts.get(2)).toBe(2);
    expect(counts.get(9)).toBeUndefined();
  });
});
