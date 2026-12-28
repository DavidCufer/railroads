/** The rival railway from month to month (Phase 113, SPEC §11g): it is founded, plans a line, builds it, earns, fights for shared towns and bids. */
import {
  ledgerOperatingProfit,
  NET_WORTH_CONSTRUCTION_FRACTION,
  startingCashFor,
} from "../../data/finance";
import {
  BACKING_YEARS,
  BID_MONTHS,
  BID_GROWTH,
  BID_OFF_RATIO,
  BID_REST_MONTHS,
  BUYOUT_FROM_YEARS,
  BUYOUT_MIN,
  BUYOUT_PREMIUM,
  DIVIDEND_ABOVE,
  DIVIDEND_PART,
  FIRST_TOWN_BONUS,
  FOUNDED_AFTER_MONTHS,
  FOUNDED_LATEST_MONTH,
  HOME_DISTANCE_TILES,
  QUARTER_PAYS,
  QUARTERS,
  QUARTERS_AGAINST_BID,
  RIVAL_STRENGTH,
  SHARE_START,
  SHARE_STEP,
  SURVEY_MONTHS,
  VALUE_PROFIT_YEARS,
  WAR_STEP,
} from "../../data/rival";
import { cityTile, nearestStation, tileDistance } from "../contracts/places";
import type { City } from "../economy/types";
import { addContractIncome, netWorth } from "../finance/ledger";
import { pushNews } from "../news";
import type { GameState } from "../state";
import { routeDemandPerMonth } from "../stations/passengerFlows";
import { DAYS_PER_MONTH, HOURS_PER_DAY, MONTHS_PER_YEAR } from "../time";
import {
  reachOf,
  invested,
  money,
  monthlyTraffic,
  rivalEngine,
  trainPrice,
  yearOf,
} from "./economy";
import { watchPlayer } from "./intel";
import { lineRoute, planLine, stationSite } from "./network";
import { survey, surveyStep } from "./planner";
import {
  activeRival,
  deservedFreightShare,
  deservedShare,
  playerServes,
  playerTowns,
} from "./share";
import {
  borrow,
  characterOf,
  defend,
  doubleTrack,
  fareWar,
  interestOf,
  modernise,
  repay,
  retreat,
  setPlan,
  struggling,
  trainStep,
  yearProfit,
} from "./tactics";
import type { RivalLine, RivalState } from "./types";

export { invested, monthlyTraffic, RIVAL_CARS, rivalEngine } from "./economy";
export { yearProfit } from "./tactics";

export const MONTH_TICKS = DAYS_PER_MONTH * HOURS_PER_DAY;

const cityOf = (state: GameState, id: number): City => state.cities[id]!;
const alive = (c: City): boolean => c.tiles.length > 0;
export const rivalYears = (state: GameState): number =>
  state.rival?.foundedTick === undefined
    ? 0
    : (state.ticks - state.rival.foundedTick) / (MONTH_TICKS * MONTHS_PER_YEAR);
export const openLines = (rival: RivalState): RivalLine[] =>
  rival.lines.filter((l) => l.openedTick !== undefined);
/** The line it surveys or builds now. */
export const projectOf = (rival: RivalState): RivalLine | undefined =>
  rival.lines.find((l) => l.openedTick === undefined);

// --- What a company is worth --------------------------------------------------------------------------------------------

export function rivalValue(state: GameState): number {
  const rival = state.rival;
  if (!rival) return 0;
  let trains = 0;
  for (const l of openLines(rival)) trains += l.trains * trainPrice(state, l.engine, l.freight);
  return Math.max(
    0,
    rival.cash -
      (rival.loan ?? 0) +
      NET_WORTH_CONSTRUCTION_FRACTION * invested(rival) +
      0.6 * trains +
      VALUE_PROFIT_YEARS * Math.max(0, yearProfit(rival)),
  );
}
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

// --- Founding --------------------------------------------------------------------------------------------------------------

/** The best pair of towns the player does not serve: rich, not on the player's doorstep, yet not at the far end of the map. */
function found(state: GameState, rival: RivalState): void {
  const w = state.map.width;
  const theirs = playerTowns(state);
  const gap = (c: City): number => nearestStation(state, cityTile(state, c))?.distance ?? Infinity;
  const free = state.cities.filter((c) => alive(c) && !theirs.has(c.id) && gap(c) > 6);
  const far = free.filter((c) => gap(c) >= HOME_DISTANCE_TILES);
  const year = yearOf(state);
  const pick = (towns: City[]): Array<[City, City]> =>
    towns
      .flatMap((a) =>
        free.flatMap((b): Array<{ pair: [City, City]; score: number }> => {
          const tiles = tileDistance(w, cityTile(state, a), cityTile(state, b));
          if (a === b || a.population < b.population || tiles > reachOf(state)) return [];
          const away = state.stations.length === 0 ? 0 : Math.min(gap(a), gap(b));
          return [
            {
              pair: [a, b],
              // fares grow with the distance, the price of the line too, and a train is worth some twenty tiles
              score:
                (routeDemandPerMonth(a.population, b.population, tiles, year) * tiles) /
                (tiles + 20) /
                (1 + away / 60),
            },
          ];
        }),
      )
      .sort((x, y) => y.score - x.score)
      .map((x) => x.pair);
  // one way a month is looked for: it is the slow part
  const pairs = [...pick(far).slice(0, 6), ...pick(free).slice(0, 6)];
  const tried = rival.tries ?? 0;
  rival.tries = (tried + 1) % Math.max(1, pairs.length);
  for (const [home, partner] of pairs.slice(tried, tried + 1)) {
    const start = stationSite(state, home, cityTile(state, partner));
    const goal = start && stationSite(state, partner, start);
    if (!start || !goal) continue;
    const plan = planLine(state, rival, start, goal);
    if (!plan) continue;
    rival.status = "running";
    delete rival.tries;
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
    setPlan(state, rival, "expand", partner.id);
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
  // one slow piece of planning a day: the survey, then its ways one by one
  if (!projectOf(rival)) {
    if (rival.pending) surveyStep(state, rival);
    else if (rival.surveyDue) {
      delete rival.surveyDue;
      survey(state, rival, rivalValue(state) / Math.max(1, playerValue(state)));
    }
  }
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
  borrow(state, rival, want * perStep - Math.max(0, rival.cash));
  const can = Math.min(want, Math.max(0, rival.cash) / perStep);
  line.built += can;
  line.spent += can * perStep;
  rival.cash -= can * perStep;
  if (line.built < steps - 1e-6) return;
  const before = new Set(openLines(rival).flatMap((l) => [l.a, l.b]));
  line.built = steps;
  line.openedTick = state.ticks;
  line.trains = 1;
  line.engine = rivalEngine(yearOf(state)).id;
  rival.cash -= trainPrice(state, line.engine, line.freight);
  line.route = lineRoute(state, rival, line);
  rival.nextSurveyTick = state.ticks + RIVAL_STRENGTH[state.difficulty].restMonths * MONTH_TICKS;
  if (line.freight) return;
  if (before.size === 0)
    rival.first[line.a] ??= playerServes(state, cityOf(state, line.a)) ? "you" : "rival"; // its own town is no news
  for (const id of before.size === 0 ? [line.b] : [line.a, line.b])
    if (!before.has(id)) rivalArrives(state, rival, id);
}

/** What the backers send this month: help that runs out. */
export function backing(state: GameState): number {
  const left = Math.max(0, 1 - rivalYears(state) / BACKING_YEARS);
  return money(state, RIVAL_STRENGTH[state.difficulty].backing) * left;
}

/** What the player must be worth to end the bid. */
export function bidTarget(state: GameState, rival: RivalState): number {
  const half = rivalValue(state) / BID_OFF_RATIO;
  return Math.min(half, rival.bid?.target ?? half);
}

function bidStep(state: GameState, rival: RivalState): void {
  if (!RIVAL_STRENGTH[state.difficulty].bids) return;
  const [theirs, yours] = [rivalValue(state), playerValue(state)];
  if (rival.bid) {
    if (yours >= bidTarget(state, rival) || rival.quarters >= QUARTERS_AGAINST_BID) {
      delete rival.bid;
      rival.nextBidTick = state.ticks + BID_REST_MONTHS * MONTH_TICKS;
      pushNews(state, { kind: "rival", event: "bidOff" });
    } else if (state.ticks >= rival.bid.dueTick) {
      rival.status = "tookOver";
      state.finance.bankrupt = true; // the company is gone: the same end as a bankruptcy
      pushNews(state, { kind: "rival", event: "tookOver" });
    }
  } else if (
    rival.quarters < QUARTERS_AGAINST_BID &&
    state.ticks >= (rival.nextBidTick ?? 0) &&
    rivalYears(state) >= characterOf(rival).bidFromYears &&
    theirs > characterOf(rival).bidRatio * yours
  ) {
    rival.bid = {
      dueTick: state.ticks + BID_MONTHS * MONTH_TICKS,
      ...(state.difficulty === "normal"
        ? { target: Math.round(Math.max(BID_GROWTH * yours, money(state, BUYOUT_MIN))) }
        : {}),
    };
    pushNews(state, { kind: "rival", event: "bid" });
  }
}

/** The shares of the shared towns and freight sources move towards what the service of each deserves. */
function moveShares(state: GameState, rival: RivalState): void {
  const towards = (now: number, goal: number, step: number): number =>
    now + Math.max(-step, Math.min(step, goal - now));
  for (const town of rival.towns) {
    if (town.playerShare === undefined) continue;
    const step = SHARE_STEP * (rival.war?.cityId === town.cityId ? WAR_STEP : 1);
    town.playerShare = towards(
      town.playerShare,
      deservedShare(state, cityOf(state, town.cityId)),
      step,
    );
  }
  for (const line of openLines(rival)) {
    const f = line.freight;
    if (!f) continue;
    const goal = deservedFreightShare(state, line, f);
    if (goal === undefined) delete f.playerShare;
    else f.playerShare = towards(f.playerShare ?? SHARE_START.you, goal, SHARE_STEP);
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
  watchPlayer(state, rival);
  const net = monthlyTraffic(state, rival).profit - interestOf(rival);
  rival.months.push(net);
  if (rival.months.length > MONTHS_PER_YEAR) rival.months.shift();
  rival.cash += net + backing(state);
  if (rival.quarters > 0 && net > 0) {
    const paid = net * QUARTER_PAYS * (rival.quarters / QUARTERS);
    rival.cash -= paid;
    state.cash += paid;
    addContractIncome(state, paid, "i:dividend");
  }
  rival.cash -= DIVIDEND_PART * Math.max(0, rival.cash - money(state, DIVIDEND_ABOVE));
  // it cannot pay: the banks first, then a train goes
  if (rival.cash < 0) borrow(state, rival, -rival.cash);

  moveShares(state, rival);
  trainStep(state, rival);
  const line = projectOf(rival);
  if (line) build(state, rival, line);
  else {
    defend(state, rival);
    modernise(state, rival);
    doubleTrack(state, rival);
    retreat(state, rival);
    if (struggling(state, rival)) setPlan(state, rival, "consolidate");
    else if (state.ticks >= rival.nextSurveyTick && !rival.pending) rival.surveyDue = true;
    repay(state, rival);
  }
  fareWar(state, rival);
  bidStep(state, rival);
}
