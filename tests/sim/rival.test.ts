/** Phase 113: the rival railway – it is founded, builds, shares towns, sells, and leaves games without it alone. */
import { describe, expect, it } from "vitest";
import {
  BID_MONTHS,
  QUARTERS,
  RIVAL_REGIONS,
  SHARE_MAX,
  SHARE_MIN,
  SHARE_START,
  SURVEY_MONTHS,
} from "../../src/data/rival";
import { deserializeGameState, serializeGameState } from "../../src/save/serialize";
import {
  buildStation,
  buildTrack,
  buyRivalQuarter,
  buyTrain,
  refreshStationEconomy,
  setOrders,
} from "../../src/sim/commands";
import { cityTile, tileDistance } from "../../src/sim/contracts/places";
import {
  forSale,
  monthlyRivalStep,
  MONTH_TICKS,
  openLines,
  quarterPrice,
  rivalEngine,
  rivalValue,
} from "../../src/sim/rival/company";
import { stationSite } from "../../src/sim/rival/network";
import { applyRivalShare, deservedShare } from "../../src/sim/rival/share";
import { createGameState, type GameState } from "../../src/sim/state";
import { advanceOneHour } from "../../src/sim/tick";
import { suggestLegalConnection } from "../../src/sim/trackSuggest";

const game = (difficulty: "easy" | "normal" | "hard" = "normal", rival = true): GameState =>
  createGameState({ seed: 1, region: "us-west", difficulty, ...(rival ? { rival: true } : {}) });
/** The game after a save and a load. */
const reload = (s: GameState): GameState =>
  deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(s))));
const months = (s: GameState, n: number): void => {
  for (let i = 0; i < n * MONTH_TICKS; i++) advanceOneHour(s);
};
const city = (s: GameState, name: string) => s.cities.find((c) => c.name === name)!;

/** A line of the player with a train between two towns. */
function playerLine(s: GameState, from: string, to: string): void {
  const [a, b] = [city(s, from), city(s, to)];
  const start = stationSite(s, a, cityTile(s, b))!;
  const goal = stationSite(s, b, start)!;
  s.cash = 1e8;
  const way = suggestLegalConnection(s, start, goal, s.startYear)!;
  expect(buildTrack(s, way.path).ok).toBe(true);
  for (const tile of [start, way.path.at(-1)!])
    expect(buildStation(s, tile, "station").ok).toBe(true);
  const [x, y] = s.stations.slice(-2) as [(typeof s.stations)[0], (typeof s.stations)[0]];
  x.hasEngineShed = true;
  expect(buyTrain(s, x.id, rivalEngine(s.startYear).id, ["passengers", "passengers"]).ok).toBe(
    true,
  );
  const orders = [x, y].map((o) => ({ stationId: o.id, rule: "auto" as const }));
  expect(setOrders(s, s.trains.at(-1)!.id, orders).ok).toBe(true);
}

/** One long game, read by several tests: nobody plays, the rival has the West to itself. */
const alone = game();
months(alone, 12 * 6);

describe("rival railway", () => {
  it("exists only where it is asked for", () => {
    expect(game("normal", false).rival).toBeUndefined();
    expect(createGameState({ seed: 1, region: "gb" }).rival).toBeUndefined();
    expect(RIVAL_REGIONS).toEqual(["us-west"]);
    const s = game("normal", false);
    expect("rival" in serializeGameState(s)).toBe(false);
  });

  it("is founded, announces every line before it builds it, and grows", () => {
    const r = alone.rival!;
    expect(r.status).toBe("running");
    expect(openLines(r).length).toBeGreaterThanOrEqual(3);
    for (const l of openLines(r)) {
      expect(l.openedTick! - l.surveyTick).toBeGreaterThanOrEqual(SURVEY_MONTHS * MONTH_TICKS);
      expect(l.route!.length).toBeGreaterThan(2);
    }
    expect(r.months.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(r.cash).toBeGreaterThan(0);
  });

  it("plays the same game from the same start, also through a save", () => {
    const a = game();
    months(a, 20);
    const b = reload(a);
    expect(b.rival).toEqual(a.rival);
    months(a, 8);
    months(b, 8);
    expect(b.rival).toEqual(a.rival);
  });

  it("starts away from the player and knows which towns were the player's first", () => {
    const s = game();
    playerLine(s, "San Francisco", "Sacramento");
    months(s, 7);
    const r = s.rival!;
    expect(r.status).toBe("running");
    const home = r.towns[0]!.tile;
    for (const st of s.stations)
      expect(tileDistance(s.map.width, st.tile, home)).toBeGreaterThan(20);
    expect(r.first[city(s, "Sacramento").id]).toBe("you");
  });

  it("pays the bonus of a town once, to the first railway there", () => {
    const s = game();
    months(s, 13);
    expect(s.rival!.status).toBe("running");
    playerLine(s, "Portland", "Seattle");
    months(s, 3);
    const won = s.news.filter((n) => n.kind === "rival" && n.event === "youFirst");
    expect(won.map((n) => (n.kind === "rival" ? n.cityId : 0)).sort()).toEqual(
      [city(s, "Portland").id, city(s, "Seattle").id].sort(),
    );
    expect(s.rival!.first[city(s, "Seattle").id]).toBe("you");
  });

  it("shares the travellers of a town both serve, within limits", () => {
    const s = game();
    playerLine(s, "San Francisco", "Sacramento");
    months(s, 7);
    const sf = city(s, "San Francisco");
    const travellers = (): number =>
      [...s.stationEconomy.values()]
        .filter((e) => e.passengerTownId === sf.id)
        .reduce((n, e) => n + (e.passengerRoutes ?? []).reduce((m, x) => m + x.perMonth, 0), 0);
    refreshStationEconomy(s);
    const before = travellers();
    expect(before).toBeGreaterThan(0);
    s.rival!.towns.push({ cityId: sf.id, tile: sf.tiles[0]!, playerShare: SHARE_START.you });
    refreshStationEconomy(s);
    expect(travellers()).toBeCloseTo(before * SHARE_START.you, 5);
    // a journey counts by the worse end, not by both
    applyRivalShare(s);
    const deserved = deservedShare(s, sf);
    expect(deserved).toBeGreaterThanOrEqual(SHARE_MIN);
    expect(deserved).toBeLessThanOrEqual(SHARE_MAX);
  });

  it("sells in quarters; two protect against a bid, four bring its lines and trains", () => {
    const s = reload(alone);
    const lines = openLines(s.rival!);
    const trains = lines.reduce((n, l) => n + l.trains, 0);
    expect(forSale(s)).toBe(true);
    s.cash = 0;
    expect(buyRivalQuarter(s)).toEqual({ ok: false, reason: "cant-afford" });
    s.cash = 1e8;
    s.rival!.bid = { dueTick: s.ticks + BID_MONTHS * MONTH_TICKS };
    for (let i = 1; i < QUARTERS; i++) expect(buyRivalQuarter(s).ok).toBe(true);
    expect(s.trains.length).toBe(0);
    monthlyRivalStep(s);
    expect(s.rival!.bid).toBeUndefined();
    const price = quarterPrice(s);
    const cash = s.cash;
    expect(buyRivalQuarter(s).ok).toBe(true);
    expect(s.cash).toBeCloseTo(cash - price, 0);
    expect(s.rival!.status).toBe("bought");
    expect(s.trains.length).toBe(trains);
    expect(s.stations.length).toBeGreaterThanOrEqual(lines.length);
    expect(buyRivalQuarter(s)).toEqual({ ok: false, reason: "rival-not-for-sale" });
    months(s, 6);
    expect(s.trains.filter((t) => t.lifetimeRevenue > 0).length).toBeGreaterThan(trains / 2);
  });

  it("bids for a player it has outgrown, and takes over when nothing changes; never on Easy", () => {
    const run = (difficulty: "easy" | "normal"): GameState => {
      const s = reload(alone);
      s.difficulty = difficulty;
      s.rival!.foundedTick = s.ticks - 8 * 12 * MONTH_TICKS;
      s.cash = 0;
      expect(rivalValue(s)).toBeGreaterThan(0);
      for (let i = 0; i <= BID_MONTHS + 1; i++) {
        monthlyRivalStep(s);
        s.ticks += MONTH_TICKS;
      }
      return s;
    };
    const lost = run("normal");
    expect(lost.rival!.status).toBe("tookOver");
    expect(lost.finance.bankrupt).toBe(true);
    const easy = run("easy");
    expect(easy.rival!.bid).toBeUndefined();
    expect(easy.finance.bankrupt).toBe(false);
  });
});
