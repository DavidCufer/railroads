/** The rival railway from month to month (Phase 113, SPEC §11g): it is founded, surveys a line, builds it, earns, fights for shared towns and bids. */
import { CARGO } from "../../data/cargo";
import {
  ledgerOperatingProfit,
  NET_WORTH_CONSTRUCTION_FRACTION,
  startingCashFor,
} from "../../data/finance";
import { eraReferenceTilesPerDay, priceIndex } from "../../data/economy";
import {
  BACKING_LOST_MAX,
  BID_FROM_YEARS,
  BID_MONTHS,
  BID_OFF_RATIO,
  BID_RATIO,
  BUYOUT_FROM_YEARS,
  BUYOUT_MIN,
  BUYOUT_PREMIUM,
  CASH_BEFORE_SURVEY,
  CHALLENGE_BONUS,
  CHALLENGE_FROM_YEARS,
  DIVIDEND_ABOVE,
  DIVIDEND_PART,
  FIRST_TOWN_BONUS,
  FOUNDED_AFTER_MONTHS,
  FOUNDED_LATEST_MONTH,
  GUESS_COST_PER_TILE,
  HOME_DISTANCE_TILES,
  NEW_TOWN_BONUS,
  QUARTER_PAYS,
  QUARTERS,
  QUARTERS_AGAINST_BID,
  RACE_BONUS,
  RACE_TILES,
  RIVAL_MARGIN,
  RIVAL_MAX_TRAINS,
  RIVAL_OTHER_INCOME,
  RIVAL_REACH_TILES,
  RIVAL_STRENGTH,
  RIVAL_TRAIN_LOAD,
  RIVAL_TRIP_TILES,
  RIVAL_UPKEEP,
  SHARE_START,
  SHARE_STEP,
  SURVEY_MONTHS,
  VALUE_PROFIT_YEARS,
} from "../../data/rival";
import { locomotiveById, LOCOMOTIVES } from "../../data/trains";
import { computeBuyTrainPlan } from "../commands";
import { cityTile, nearestStation, tileDistance } from "../contracts/places";
import type { City } from "../economy/types";
import { addContractIncome, netWorth } from "../finance/ledger";
import { fareOf } from "../economy/fare";
import { pushNews } from "../news";
import { nextFloat } from "../rng";
import type { GameState } from "../state";
import { routeDemandPerMonth } from "../stations/passengerFlows";
import { calendarFromTicks, DAYS_PER_MONTH, HOURS_PER_DAY, MONTHS_PER_YEAR } from "../time";
import { lineRoute, planLine, stationSite } from "./network";
import { activeRival, deservedShare, playerServes, playerTowns } from "./share";
import type { RivalLine, RivalState } from "./types";

export const MONTH_TICKS = DAYS_PER_MONTH * HOURS_PER_DAY;

const yearOf = (state: GameState): number => calendarFromTicks(state.startYear, state.ticks).year;
const cityOf = (state: GameState, id: number): City => state.cities[id]!;
const alive = (c: City): boolean => c.tiles.length > 0;
/** Dollars of now for dollars of 1830. */
const money = (state: GameState, amount: number): number => amount * priceIndex(yearOf(state));
export const rivalYears = (state: GameState): number =>
  state.rival?.foundedTick === undefined
    ? 0
    : (state.ticks - state.rival.foundedTick) / (MONTH_TICKS * MONTHS_PER_YEAR);
export const openLines = (rival: RivalState): RivalLine[] =>
  rival.lines.filter((l) => l.openedTick !== undefined);
/** The line it surveys or builds now. */
export const projectOf = (rival: RivalState): RivalLine | undefined =>
  rival.lines.find((l) => l.openedTick === undefined);

// --- What it earns -------------------------------------------------------------------------------------------------

/** Tiles between every two towns the rival's open lines link. */
function distances(state: GameState, rival: RivalState): Map<string, number> {
  const w = state.map.width;
  const next = new Map<number, Array<{ to: number; tiles: number }>>();
  const add = (a: number, b: number, tiles: number): void => {
    next.set(a, [...(next.get(a) ?? []), { to: b, tiles }]);
  };
  for (const l of openLines(rival)) {
    const tiles = tileDistance(
      w,
      cityTile(state, cityOf(state, l.a)),
      cityTile(state, cityOf(state, l.b)),
    );
    add(l.a, l.b, tiles);
    add(l.b, l.a, tiles);
  }
  const out = new Map<string, number>();
  for (const from of next.keys()) {
    // the lines form a tree: every town has one way to every other
    const walk = (at: number, came: number, tiles: number): void => {
      if (at > from) out.set(`${from}:${at}`, tiles);
      for (const n of next.get(at) ?? []) if (n.to !== came) walk(n.to, at, tiles + n.tiles);
    };
    walk(from, -1, 0);
  }
  return out;
}

/** The player's part of a town the rival serves (0 when the rival is alone there), and what is left for the rival. */
const playerPart = (state: GameState, city: number): number =>
  state.rival?.towns.find((t) => t.cityId === city)?.playerShare ?? 0;
const share = (state: GameState, city: number): number => 1 - playerPart(state, city);

/** Fares a month between two towns, both ways, if every traveller got a seat; and the trains that takes. */
function pairTraffic(
  state: GameState,
  a: City,
  b: City,
  tiles: number,
  part: number,
): { fares: number; trains: number } {
  const year = yearOf(state);
  const people = 2 * routeDemandPerMonth(a.population, b.population, tiles, year) * part;
  const days = tiles / eraReferenceTilesPerDay(year);
  const fare = (fareOf(year, "passengers", tiles, days) * (state.rateLevel ?? 1)) / CAR_PEOPLE;
  return {
    fares: people * fare,
    trains: people / (RIVAL_TRAIN_LOAD * (RIVAL_TRIP_TILES / Math.max(RIVAL_TRIP_TILES, tiles))),
  };
}
/** A fare is for a car-load of so many passengers. */
const CAR_PEOPLE = CARGO.passengers.capacity;

/** Fares, mail and freight of a month over the open lines, less what running them costs (upkeep is apart). */
export function monthlyTraffic(
  state: GameState,
  rival: RivalState,
): { profit: number; need: number } {
  let fares = 0;
  let need = 0;
  for (const [key, tiles] of distances(state, rival)) {
    const [a, b] = key.split(":").map(Number) as [number, number];
    const part = Math.min(share(state, a), share(state, b));
    const t = pairTraffic(state, cityOf(state, a), cityOf(state, b), tiles, part);
    fares += t.fares;
    need += t.trains;
  }
  const trains = openLines(rival).reduce((n, l) => n + l.trains, 0);
  const seats = need > 0 ? Math.min(1, trains / need) : 0;
  return { profit: fares * seats * RIVAL_OTHER_INCOME * RIVAL_MARGIN, need };
}

export const invested = (rival: RivalState): number => rival.lines.reduce((n, l) => n + l.spent, 0);

// --- What a company is worth --------------------------------------------------------------------------------------------

export function rivalValue(state: GameState): number {
  const rival = state.rival;
  if (!rival) return 0;
  const trains = openLines(rival).reduce((n, l) => n + l.trains, 0);
  return Math.max(
    0,
    rival.cash +
      NET_WORTH_CONSTRUCTION_FRACTION * invested(rival) +
      0.6 * trains * trainPrice(state) +
      VALUE_PROFIT_YEARS * Math.max(0, yearProfit(rival)),
  );
}
export const yearProfit = (rival: RivalState): number => rival.months.reduce((a, b) => a + b, 0);
export function playerYearProfit(state: GameState): number {
  return state.finance.monthHistory
    .slice(-MONTHS_PER_YEAR)
    .reduce((n, m) => n + ledgerOperatingProfit(m), 0);
}
export function playerValue(state: GameState): number {
  return Math.max(0, netWorth(state)) + VALUE_PROFIT_YEARS * Math.max(0, playerYearProfit(state));
}
/** What the rival's owners ask for a quarter of the company, and whether they sell yet. */
export function quarterPrice(state: GameState): number {
  const whole = Math.max(money(state, BUYOUT_MIN), BUYOUT_PREMIUM * rivalValue(state));
  return Math.ceil(whole / QUARTERS / 1000) * 1000;
}
export const forSale = (state: GameState): boolean =>
  activeRival(state) !== undefined && rivalYears(state) >= BUYOUT_FROM_YEARS;

// --- Trains -------------------------------------------------------------------------------------------------------------

/** The rival's engine: the fastest of the day that is not a heavy freight one. */
export function rivalEngine(year: number) {
  const now = LOCOMOTIVES.filter(
    (l) => l.introYear <= year && l.weightClass !== "heavy" && l.type !== "electric",
  );
  return [...now].sort((a, b) => b.maxSpeedKmh - a.maxSpeedKmh || b.introYear - a.introYear)[0]!;
}
export const RIVAL_CARS = ["passengers", "passengers", "passengers", "mail"] as const;
function trainPrice(state: GameState): number {
  const engine = locomotiveById(rivalEngine(yearOf(state)).id)!;
  return computeBuyTrainPlan(state, engine.id, RIVAL_CARS).cost;
}

// --- Choosing the next town -----------------------------------------------------------------------------------------------

interface Option {
  from: number;
  to: number;
  score: number;
}
/** What a new town would bring a year for what the line there costs, by rule of thumb. */
function options(state: GameState, rival: RivalState): Option[] {
  const w = state.map.width;
  const theirs = playerTowns(state);
  const linked = rival.towns.map((t) => t.cityId);
  const known = distances(state, rival);
  const between = (a: number, b: number): number =>
    a === b ? 0 : (known.get(`${Math.min(a, b)}:${Math.max(a, b)}`) ?? Infinity);
  const out: Option[] = [];
  const challenge = rivalYears(state) >= CHALLENGE_FROM_YEARS ? CHALLENGE_BONUS : 1;
  const raceFor = (c: City): boolean =>
    !theirs.has(c.id) &&
    (nearestStation(state, cityTile(state, c))?.distance ?? Infinity) <= RACE_TILES;
  for (const to of state.cities) {
    if (!alive(to) || linked.includes(to.id)) continue;
    const near = linked
      .map((id) => ({
        id,
        tiles: tileDistance(w, cityTile(state, cityOf(state, id)), cityTile(state, to)),
      }))
      .sort((a, b) => a.tiles - b.tiles || a.id - b.id)[0];
    if (!near || near.tiles > RIVAL_REACH_TILES) continue;
    const part = theirs.has(to.id) ? 1 - SHARE_START.you : 1;
    let gain = 0;
    for (const id of linked) {
      const tiles = near.tiles + between(near.id, id);
      if (Number.isFinite(tiles))
        gain += pairTraffic(state, to, cityOf(state, id), tiles, part).fares;
    }
    const cost = near.tiles * GUESS_COST_PER_TILE;
    const luck = 0.8 + 0.4 * nextFloat(rival.rng);
    out.push({
      from: near.id,
      to: to.id,
      score:
        (gain / cost) *
        luck *
        (theirs.has(to.id) ? challenge : NEW_TOWN_BONUS) *
        (raceFor(to) ? RACE_BONUS : 1),
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Announces the next line, if there is a town worth it and a way there. */
function survey(state: GameState, rival: RivalState): void {
  for (const { from, to } of options(state, rival).slice(0, 3)) {
    const start = rival.towns.find((t) => t.cityId === from)!.tile;
    const goal = stationSite(state, cityOf(state, to), start);
    const plan = goal === undefined ? null : planLine(state, rival, start, goal);
    if (goal === undefined || !plan) continue;
    if (rival.cash < CASH_BEFORE_SURVEY * plan.cost) return; // saves up for the best one
    rival.lines.push({
      a: from,
      b: to,
      path: plan.path,
      cost: plan.cost,
      spent: 0,
      built: 0,
      surveyTick: state.ticks,
      trains: 0,
    });
    rival.towns.push({ cityId: to, tile: goal });
    pushNews(state, { kind: "rival", event: "survey", cityId: to });
    return;
  }
}

// --- Founding --------------------------------------------------------------------------------------------------------------

/** The best pair of towns the player does not serve; far from the player's stations if the map allows. */
function found(state: GameState, rival: RivalState): void {
  const w = state.map.width;
  const theirs = playerTowns(state);
  const free = state.cities.filter(
    (c) =>
      alive(c) &&
      !theirs.has(c.id) &&
      (nearestStation(state, cityTile(state, c))?.distance ?? 99) > 6,
  );
  const far = free.filter(
    (c) => (nearestStation(state, cityTile(state, c))?.distance ?? Infinity) >= HOME_DISTANCE_TILES,
  );
  const pick = (towns: City[]): Array<[City, City]> =>
    towns
      .flatMap((a) =>
        free.flatMap((b): Array<{ pair: [City, City]; score: number }> => {
          const tiles = tileDistance(w, cityTile(state, a), cityTile(state, b));
          if (a === b || a.population < b.population || tiles > RIVAL_REACH_TILES) return [];
          return [
            {
              pair: [a, b],
              score: pairTraffic(state, a, b, tiles, 1).fares / (tiles + 60),
            },
          ];
        }),
      )
      .sort((x, y) => y.score - x.score)
      .map((x) => x.pair);
  for (const [home, partner] of [...pick(far), ...pick(free)].slice(0, 6)) {
    const start = stationSite(state, home, cityTile(state, partner));
    const goal = start && stationSite(state, partner, start);
    if (!start || !goal) continue;
    const plan = planLine(state, rival, start, goal);
    if (!plan) continue;
    rival.status = "running";
    rival.foundedTick = state.ticks;
    rival.cash =
      RIVAL_STRENGTH[state.difficulty].startCash * startingCashFor("normal", state.startYear);
    for (const id of theirs) rival.first[id] = "you";
    rival.towns.push({ cityId: home.id, tile: start }, { cityId: partner.id, tile: goal });
    rival.lines.push({
      a: home.id,
      b: partner.id,
      path: plan.path,
      cost: plan.cost,
      spent: 0,
      built: 0,
      surveyTick: state.ticks,
      trains: 0,
    });
    pushNews(state, { kind: "rival", event: "founded", cityId: home.id, otherCityId: partner.id });
    return;
  }
}

// --- Arrivals --------------------------------------------------------------------------------------------------------------

const townBonus = (state: GameState): number =>
  Math.round(money(state, FIRST_TOWN_BONUS) / 1000) * 1000;

/** The rival's first train is in a town. */
function rivalArrives(state: GameState, rival: RivalState, cityId: number): void {
  const shared = playerServes(state, cityOf(state, cityId));
  const town = rival.towns.find((t) => t.cityId === cityId)!;
  if (rival.first[cityId] === undefined) {
    rival.first[cityId] = shared ? "you" : "rival";
    if (!shared) rival.cash += townBonus(state);
  }
  if (shared) town.playerShare = SHARE_START[rival.first[cityId]];
  pushNews(state, {
    kind: "rival",
    event: rival.first[cityId] === "rival" ? "arrived" : "second",
    cityId,
  });
}

/** Every day: has a train of the player taken up service in a new town? */
export function dailyRivalStep(state: GameState): void {
  const rival = activeRival(state);
  if (!rival) return;
  const open = new Set(openLines(rival).flatMap((l) => [l.a, l.b]));
  const news = state.cities.filter((c) => {
    if (!alive(c)) return false;
    const town = rival.towns.find((t) => t.cityId === c.id);
    const settled = open.has(c.id) ? town?.playerShare !== undefined : rival.first[c.id] === "you";
    return !settled;
  });
  if (news.length === 0) return;
  const served = playerTowns(state);
  for (const city of news) {
    if (!served.has(city.id)) continue;
    if (open.has(city.id)) {
      const town = rival.towns.find((t) => t.cityId === city.id)!;
      town.playerShare = SHARE_START[rival.first[city.id] ?? "rival"];
      pushNews(state, { kind: "rival", event: "youSecond", cityId: city.id });
    } else {
      rival.first[city.id] = "you";
      const bonus = townBonus(state);
      state.cash += bonus;
      addContractIncome(state, bonus, "i:bonus");
      pushNews(state, { kind: "rival", event: "youFirst", cityId: city.id, amount: bonus });
    }
  }
}

// --- The month ------------------------------------------------------------------------------------------------------------

function build(state: GameState, rival: RivalState, line: RivalLine): void {
  if (state.ticks < line.surveyTick + SURVEY_MONTHS * MONTH_TICKS) return;
  const steps = line.path.length - 1;
  const perStep = line.cost / steps;
  const want = Math.min(steps - line.built, RIVAL_STRENGTH[state.difficulty].tilesPerMonth);
  const can = Math.min(want, Math.max(0, rival.cash) / perStep);
  line.built += can;
  line.spent += can * perStep;
  rival.cash -= can * perStep;
  if (line.built < steps - 1e-6) return;
  line.built = steps;
  line.openedTick = state.ticks;
  line.trains = 1;
  rival.cash -= trainPrice(state);
  line.route = lineRoute(state, rival, line);
  rival.nextSurveyTick = state.ticks + RIVAL_STRENGTH[state.difficulty].restMonths * MONTH_TICKS;
  const first = openLines(rival).length === 1;
  if (first) rival.first[line.a] ??= playerServes(state, cityOf(state, line.a)) ? "you" : "rival"; // its own town is no news
  rivalArrives(state, rival, line.b);
}

/** Months without the money for a train come first; then the busiest line, or the one to a town it is losing, gets one. */
function buyTrains(state: GameState, rival: RivalState, need: number): void {
  const lines = openLines(rival).filter((l) => l.trains < RIVAL_MAX_TRAINS);
  const price = trainPrice(state);
  if (lines.length === 0 || rival.cash < 2.5 * price) return;
  const lost = (l: RivalLine): number => Math.max(playerPart(state, l.a), playerPart(state, l.b));
  const line = lines.sort((a, b) => lost(b) - lost(a) || a.trains - b.trains)[0]!;
  const have = openLines(rival).reduce((n, l) => n + l.trains, 0);
  if (have >= need && lost(line) < 0.5) return;
  line.trains++;
  rival.cash -= price;
}

/** What the backers send this month. */
export function backing(state: GameState, rival: RivalState): number {
  const s = RIVAL_STRENGTH[state.difficulty];
  const firsts = Object.values(rival.first);
  const yours = firsts.filter((f) => f === "you").length / Math.max(1, firsts.length);
  return (
    money(state, s.backing) *
    s.backingGrowth ** rivalYears(state) *
    (1 - Math.min(BACKING_LOST_MAX, yours))
  );
}

function bidStep(state: GameState, rival: RivalState): void {
  if (!RIVAL_STRENGTH[state.difficulty].bids) return;
  const [theirs, yours] = [rivalValue(state), playerValue(state)];
  if (rival.bid) {
    if (yours * BID_OFF_RATIO >= theirs || rival.quarters >= QUARTERS_AGAINST_BID) {
      delete rival.bid;
      pushNews(state, { kind: "rival", event: "bidOff" });
    } else if (state.ticks >= rival.bid.dueTick) {
      rival.status = "tookOver";
      state.finance.bankrupt = true; // the company is gone: the same end as a bankruptcy
      pushNews(state, { kind: "rival", event: "tookOver" });
    }
  } else if (
    rival.quarters < QUARTERS_AGAINST_BID &&
    rivalYears(state) >= BID_FROM_YEARS &&
    theirs > BID_RATIO * yours
  ) {
    rival.bid = { dueTick: state.ticks + BID_MONTHS * MONTH_TICKS };
    pushNews(state, { kind: "rival", event: "bid" });
  }
}

/** Month boundary, before the stations' supply is worked out for the month. */
export function monthlyRivalStep(state: GameState): void {
  const rival = state.rival;
  if (!rival || state.finance.bankrupt) return;
  if (rival.status === "waiting") {
    const month = Math.round(state.ticks / MONTH_TICKS);
    if (rival.nextSurveyTick === 0 && playerTowns(state).size > 0)
      rival.nextSurveyTick = state.ticks + FOUNDED_AFTER_MONTHS * MONTH_TICKS;
    if (
      month >= FOUNDED_LATEST_MONTH ||
      (rival.nextSurveyTick > 0 && state.ticks >= rival.nextSurveyTick)
    )
      found(state, rival);
    return;
  }
  if (rival.status !== "running") return;
  const { profit, need } = monthlyTraffic(state, rival);
  const net = profit - (invested(rival) * RIVAL_UPKEEP) / MONTHS_PER_YEAR;
  rival.months.push(net);
  if (rival.months.length > MONTHS_PER_YEAR) rival.months.shift();
  rival.cash += net + backing(state, rival);
  if (rival.quarters > 0 && net > 0) {
    const paid = net * QUARTER_PAYS * (rival.quarters / QUARTERS);
    rival.cash -= paid;
    state.cash += paid;
    addContractIncome(state, paid, "i:dividend");
  }
  rival.cash -= DIVIDEND_PART * Math.max(0, rival.cash - money(state, DIVIDEND_ABOVE));

  const line = projectOf(rival);
  if (line) build(state, rival, line);
  else {
    buyTrains(state, rival, need);
    if (state.ticks >= rival.nextSurveyTick) survey(state, rival);
  }
  for (const town of rival.towns) {
    if (town.playerShare === undefined) continue;
    const goal = deservedShare(state, cityOf(state, town.cityId));
    const step = Math.max(-SHARE_STEP, Math.min(SHARE_STEP, goal - town.playerShare));
    town.playerShare += step;
  }
  bidStep(state, rival);
}
