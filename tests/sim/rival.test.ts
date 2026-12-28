/** Phase 113: the rival railway – it is founded, builds, shares towns, sells, and leaves games without it alone. */
import { describe, expect, it } from "vitest";
import {
  BID_GROWTH,
  BID_MONTHS,
  BID_REST_MONTHS,
  QUARTERS,
  RIVAL_CHARACTERS,
  RIVAL_IDS,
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
  playerValue,
  rivalValue,
} from "../../src/sim/rival/company";
import { stationSite } from "../../src/sim/rival/network";
import { applyRivalShare, deservedShare } from "../../src/sim/rival/share";
import { traffic } from "../../src/sim/rival/economy";
import { watchPlayer } from "../../src/sim/rival/intel";
import { borrow, fareWar, loanRoom, repay } from "../../src/sim/rival/tactics";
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
  it("exists only where it is asked for, on any map, under the president chosen", () => {
    expect(game("normal", false).rival).toBeUndefined();
    expect(createGameState({ seed: 1, region: "gb" }).rival).toBeUndefined();
    expect(createGameState({ seed: 1, region: "gb", rival: "vane" }).rival!.who).toBe("vane");
    const random = { size: "small", waterLevel: "normal", roughness: "normal" } as const;
    expect(createGameState({ seed: 3, ...random, rival: true }).rival!.who).toBe("crane");
    expect(Object.keys(RIVAL_CHARACTERS).sort()).toEqual([...RIVAL_IDS].sort());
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

  it("on Normal a bid asks for growth from where the player stands, and then leaves it in peace for years", () => {
    const s = reload(alone);
    s.rival!.foundedTick = s.ticks - 8 * 12 * MONTH_TICKS;
    s.cash = 1_000_000;
    s.rival!.cash += 50e6;
    monthlyRivalStep(s);
    const before = playerValue(s);
    expect(s.rival!.bid?.target).toBe(Math.round(BID_GROWTH * before));
    s.cash += (BID_GROWTH - 1) * before + 1;
    expect(playerValue(s) * 2).toBeLessThan(rivalValue(s));
    s.ticks += MONTH_TICKS;
    monthlyRivalStep(s);
    expect(s.rival!.bid).toBeUndefined();
    s.ticks += (BID_REST_MONTHS - 1) * MONTH_TICKS;
    monthlyRivalStep(s);
    expect(s.rival!.bid).toBeUndefined();
    s.ticks += MONTH_TICKS;
    monthlyRivalStep(s);
    expect(s.rival!.bid).toBeDefined();
  });
});

describe("rival strategist", () => {
  const towns = (s: GameState, names: string[]): number[] => names.map((n) => city(s, n).id);

  it("is founded and builds on a random map and another real one, by any president", () => {
    for (const [options, who] of [
      [{ seed: 2, region: "gb" as const, startYear: 1845 }, "stahl"],
      [
        { seed: 1, size: "small", waterLevel: "normal", roughness: "normal", startYear: 1860 },
        "vane",
      ],
    ] as const) {
      const s = createGameState({ ...options, rival: who });
      months(s, 40);
      expect(s.rival!.status).toBe("running");
      expect(openLines(s.rival!).length).toBeGreaterThan(0);
    }
  });

  it("earns more the more it links, and a short cut counts by the shortest way", () => {
    const s = reload(alone);
    const [a, b, c] = towns(s, ["San Francisco", "Sacramento", "Los Angeles"]) as [
      number,
      number,
      number,
    ];
    const link = (x: number, y: number, tiles: number) => ({
      a: x,
      b: y,
      tiles,
      trains: 3,
      speed: 1,
    });
    const all = (): number => 1;
    const two = traffic(s, [link(a, b, 15), link(b, c, 60)], all).takings;
    const one = traffic(s, [link(a, b, 15)], all).takings;
    expect(two).toBeGreaterThan(one);
    const mesh = traffic(s, [link(a, b, 15), link(b, c, 60), link(a, c, 50)], all);
    expect(mesh.takings).toBeGreaterThan(two);
    expect(mesh.load.length).toBe(3);
  });

  it("notices where the player's track is heading", () => {
    const s = game();
    months(s, 13);
    const town = city(s, "Portland");
    const home = cityTile(s, town);
    const w = s.map.width;
    s.cash = 1e8;
    const lay = (from: number, to: number): void => {
      const way = suggestLegalConnection(s, from, to, s.startYear)!;
      expect(buildTrack(s, way.path).ok).toBe(true);
    };
    const south = stationSite(s, town, home + 30 * w)!;
    const site = (rows: number): number => south + rows * w;
    lay(site(22), site(18));
    delete s.rival!.watch; // the first look only takes note
    watchPlayer(s, s.rival!);
    expect(s.rival!.hunted).not.toContain(town.id);
    lay(site(18), site(10));
    watchPlayer(s, s.rival!);
    expect(s.rival!.hunted).toContain(town.id);
  });

  it("takes up a line that does not pay, and sells the trains that ride empty", () => {
    const s = reload(alone);
    const r = s.rival!;
    const line = openLines(r).find((l) => !l.freight)!;
    for (const id of [line.a, line.b]) s.cities[id]!.population = 1;
    line.trains = 4;
    for (let i = 0; i < 30; i++) {
      monthlyRivalStep(s);
      s.ticks += MONTH_TICKS;
    }
    expect(r.lines.includes(line) && line.trains > 1).toBe(false);
  });

  it("starts only fare wars it can win, and they end", () => {
    const s = reload(alone);
    const r = s.rival!;
    const town = r.towns[0]!;
    town.playerShare = 0.6;
    r.cash = 1e7;
    delete r.warTick;
    fareWar(s, r);
    expect(r.war?.cityId).toBe(town.cityId);
    s.ticks = r.war!.untilTick;
    fareWar(s, r);
    expect(r.war).toBeUndefined();
    fareWar(s, r); // not again at once
    expect(r.war).toBeUndefined();
    expect(s.news.some((n) => n.kind === "rival" && n.event === "peace")).toBe(true);
  });

  it("borrows no more than its earnings bear, and pays the loan back", () => {
    const s = reload(alone);
    const r = s.rival!;
    delete r.loan;
    const room = loanRoom(s, r);
    borrow(s, r, 1e12);
    expect(r.loan).toBeCloseTo(room, 0);
    r.cash = 1e8;
    repay(s, r);
    expect(r.loan).toBe(0);
  });

  it("hands over freight lines and doubled lines when it is bought", () => {
    const s = createGameState({ seed: 1, region: "us-west", rival: "stahl" });
    months(s, 12 * 7);
    const r = s.rival!;
    expect(openLines(r).some((l) => l.freight)).toBe(true);
    openLines(r).find((l) => !l.freight)!.double = true;
    const trains = openLines(r).reduce((n, l) => n + l.trains, 0);
    s.cash = 1e9;
    r.foundedTick = 0;
    for (let i = 0; i < QUARTERS; i++) expect(buyRivalQuarter(s).ok).toBe(true);
    expect(r.status).toBe("bought");
    expect(s.trains.length).toBe(trains);
    expect(() => months(s, 3)).not.toThrow();
  });
});
