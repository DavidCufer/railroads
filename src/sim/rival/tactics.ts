/**
 * What the rival does with the lines it has (Phase 114): its money, how many trains run where, newer engines, second tracks, giving up what does
 * not pay, defending a shared town and fare wars.
 */
import {
  BIG_STATION_COST,
  DOUBLE_COST,
  LINE_SALVAGE,
  MODERNISE_SPEED,
  RIVAL_CHARACTERS,
  RIVAL_INTEREST,
  RIVAL_MAX_TRAINS,
  RIVAL_STRENGTH,
  SERVICE_TRAINS_MAX,
  TACTICS,
  TRAIN_RESALE,
  WAR_MONTHS,
  WAR_PULL,
  WAR_REST_MONTHS,
} from "../../data/rival";
import { locomotiveById } from "../../data/trains";
import { panicCreditMult } from "../finance/panics";
import { pushNews } from "../news";
import type { GameState } from "../state";
import { DAYS_PER_MONTH, HOURS_PER_DAY } from "../time";
import {
  freightTraffic,
  linkOf,
  maxTrains,
  money,
  monthlyTraffic,
  rivalEngine,
  rivalPart,
  speedOfLine,
  townLines,
  traffic,
  trainKeep,
  trainPrice,
  upkeepOf,
  yearOf,
  type Link,
} from "./economy";
import { playerBestTown } from "./intel";
import { serviceOf } from "./share";
import type { RivalIntent, RivalLine, RivalState } from "./types";

const MONTH_TICKS = DAYS_PER_MONTH * HOURS_PER_DAY;

export const characterOf = (rival: RivalState) => RIVAL_CHARACTERS[rival.who ?? "crane"];
export const yearProfit = (rival: RivalState): number => rival.months.reduce((a, b) => a + b, 0);

export function setPlan(
  state: GameState,
  rival: RivalState,
  kind: RivalIntent,
  cityId?: number,
): void {
  if (rival.plan?.kind === kind && rival.plan.cityId === cityId) return;
  rival.plan = { kind, since: state.ticks, ...(cityId === undefined ? {} : { cityId }) };
}

// --- Money --------------------------------------------------------------------------------------------------------------

export const interestOf = (rival: RivalState): number => ((rival.loan ?? 0) * RIVAL_INTEREST) / 12;

/** What the banks would still lend it: a base and some years of its profit, less in a panic. */
export function loanRoom(state: GameState, rival: RivalState): number {
  const c = characterOf(rival);
  const limit =
    (money(state, c.loanBase) + c.loanYears * Math.max(0, yearProfit(rival))) *
    panicCreditMult(state);
  return Math.max(0, limit - (rival.loan ?? 0));
}

export function borrow(state: GameState, rival: RivalState, amount: number): void {
  const got = Math.min(Math.max(0, amount), loanRoom(state, rival));
  if (got <= 0) return;
  rival.loan = (rival.loan ?? 0) + got;
  rival.cash += got;
}

/** Cash it may spend without touching its reserve. */
export const spare = (state: GameState, rival: RivalState): number =>
  rival.cash - money(state, characterOf(rival).reserve);

export function repay(state: GameState, rival: RivalState): void {
  const owed = rival.loan ?? 0;
  const free = spare(state, rival) - money(state, characterOf(rival).reserve);
  if (owed <= 0 || free <= 0) return;
  const paid = Math.min(owed, free);
  rival.loan = owed - paid;
  rival.cash -= paid;
}

/** In trouble: it loses money, or is deep in debt. */
export const struggling = (state: GameState, rival: RivalState): boolean =>
  (rival.months.length >= 6 && yearProfit(rival) < 0) ||
  rival.cash < 0 ||
  (rival.loan ?? 0) > money(state, characterOf(rival).loanBase) + 3 * yearProfit(rival);

// --- The network's worth ----------------------------------------------------------------------------------------------------

/** A year of what `links` take in, less the keep of their trains. */
function yearly(state: GameState, links: Link[]): number {
  const trains = links.reduce((n, l) => n + l.trains, 0);
  const t = traffic(state, links, (id) => rivalPart(state, id));
  return 12 * (t.takings - trains * trainKeep(state));
}

const openLines = (rival: RivalState): RivalLine[] =>
  rival.lines.filter((l) => l.openedTick !== undefined);

/** A year of what the open network earns with `line` changed by `change`, less what it earns as it is. */
function gainOf(
  state: GameState,
  rival: RivalState,
  line: RivalLine,
  change: Partial<Link>,
): number {
  if (line.freight) {
    const { tiles, trains, speed } = { ...linkOf(state, line), ...change };
    const at = (n: number, v: number) =>
      freightTraffic(state, line.freight!, tiles, n, v).takings - n * trainKeep(state, line);
    return 12 * (at(trains, speed) - at(line.trains, speedOfLine(state, line)));
  }
  const open = townLines(openLines(rival));
  const links = open.map((l) => linkOf(state, l));
  const before = yearly(state, links);
  Object.assign(links[open.indexOf(line)]!, change);
  return yearly(state, links) - before;
}

// --- Trains, engines, second tracks -----------------------------------------------------------------------------------------

function sellTrain(state: GameState, rival: RivalState, line: RivalLine): void {
  line.trains--;
  rival.cash += TRAIN_RESALE * trainPrice(state, line.engine, line.freight);
}

/** Sells a train that rides empty, or buys one where it pays for itself within a few years. One change a month. */
export function trainStep(state: GameState, rival: RivalState): void {
  const { lines } = monthlyTraffic(state, rival);
  for (const [line, t] of lines) {
    if (line.trains > 1 && (t.room / line.trains) * (line.trains - 1) > t.load * 1.25) {
      // trains in a contested town count for their calls, full or not
      if (contested(rival, line) && t.load > 0.3 * t.room && !struggling(state, rival)) continue;
      sellTrain(state, rival, line);
      return;
    }
  }
  let best: { line: RivalLine; back: number; price: number } | undefined;
  // only the most crowded lines are worth the sum
  const crowded = [...lines]
    .filter(([line, t]) => line.trains < maxTrains(line) && t.load > t.room * 1.05)
    .sort((a, b) => b[1].load / b[1].room - a[1].load / a[1].room)
    .slice(0, 3);
  for (const [line] of crowded) {
    const price = trainPrice(state, line.engine, line.freight);
    const gain = gainOf(state, rival, line, { trains: line.trains + 1 });
    if (gain > 0 && price / gain < 5 && (!best || price / gain < best.back))
      best = { line, back: price / gain, price };
  }
  if (!best) return;
  if (spare(state, rival) < best.price) borrow(state, rival, best.price - spare(state, rival));
  if (rival.cash < best.price) return;
  best.line.trains++;
  rival.cash -= best.price;
}

const contested = (rival: RivalState, line: RivalLine): boolean =>
  rival.towns.some(
    (t) => t.playerShare !== undefined && (t.cityId === line.a || t.cityId === line.b),
  ) || line.freight?.playerShare !== undefined;

export function modernise(state: GameState, rival: RivalState): void {
  if (!TACTICS.modernise || struggling(state, rival)) return;
  const best = rivalEngine(yearOf(state));
  for (const line of openLines(rival)) {
    const old = line.engine ? locomotiveById(line.engine) : undefined;
    if (!old || best.maxSpeedKmh < MODERNISE_SPEED * old.maxSpeedKmh) continue;
    const price =
      line.trains *
      (trainPrice(state, best.id, line.freight) -
        TRAIN_RESALE * trainPrice(state, old.id, line.freight));
    const gain = gainOf(state, rival, line, { speed: 1 });
    if (gain <= 0 || price / gain > 6) continue;
    if (spare(state, rival) < price) borrow(state, rival, price - spare(state, rival));
    if (rival.cash < price) continue;
    line.engine = best.id;
    rival.cash -= price;
    setPlan(state, rival, "modernise", line.freight ? undefined : line.b);
    return;
  }
}

export function doubleTrack(state: GameState, rival: RivalState): void {
  if (!TACTICS.modernise || struggling(state, rival)) return;
  for (const [line, t] of monthlyTraffic(state, rival).lines) {
    if (line.double || line.freight || line.trains < RIVAL_MAX_TRAINS || t.load <= t.room * 1.15)
      continue;
    const price = DOUBLE_COST * line.cost;
    const train = trainPrice(state, line.engine);
    const gain =
      gainOf(state, rival, line, { double: true, trains: line.trains + 1 }) - 12 * upkeepOf(price);
    if (gain <= 0 || (price + train) / gain > 7) continue;
    const need = price + train;
    if (spare(state, rival) < need) borrow(state, rival, need - spare(state, rival));
    if (rival.cash < need) continue;
    line.double = true;
    line.spent += price;
    line.trains++;
    rival.cash -= need;
    setPlan(state, rival, "modernise", line.b);
    return;
  }
}

// --- Giving up ----------------------------------------------------------------------------------------------------------------

/** Whether every town stays joined to the others without `line`. */
function joinedWithout(lines: readonly RivalLine[], line: RivalLine): boolean {
  const seen = new Set([line.a]);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of lines)
      if (l !== line && l.openedTick !== undefined && seen.has(l.a) !== seen.has(l.b)) {
        seen.add(l.a).add(l.b);
        grew = true;
      }
  }
  return seen.has(line.b);
}

/** A line that loses money twice in a row is taken up and its trains sold: a freight line, a branch, or one the others go round. Looked at twice a
 * year. */
export function retreat(state: GameState, rival: RivalState): void {
  if (!TACTICS.retreat || Math.round(state.ticks / MONTH_TICKS) % 6 !== 0) return;
  const open = openLines(rival);
  const towns = townLines(open);
  const degree = (id: number): number =>
    townLines(rival.lines).filter((l) => l.a === id || l.b === id).length;
  const links = towns.map((l) => linkOf(state, l));
  const all = yearly(state, links);
  for (const line of open) {
    // not before it had two years to find its travellers
    if (state.ticks - line.openedTick! < 24 * MONTH_TICKS) continue;
    let worth: number;
    let end: number | undefined;
    if (line.freight) {
      const f = freightTraffic(state, line.freight, linkOf(state, line).tiles, line.trains);
      worth = 12 * (f.takings - line.trains * trainKeep(state, line));
    } else {
      end = [line.b, line.a].find((id) => degree(id) === 1);
      if (end === undefined ? !joinedWithout(towns, line) : towns.length < 2) continue;
      worth =
        all -
        yearly(
          state,
          links.filter((_, i) => towns[i] !== line),
        );
    }
    worth -= 12 * upkeepOf(line.spent);
    line.poor = worth < 0 ? (line.poor ?? 0) + 1 : 0;
    if (line.poor < 2) continue;
    rival.cash += LINE_SALVAGE * line.spent;
    while (line.trains > 0) sellTrain(state, rival, line);
    rival.lines.splice(rival.lines.indexOf(line), 1);
    if (end !== undefined) rival.towns = rival.towns.filter((t) => t.cityId !== end);
    rival.revision = (rival.revision ?? 0) + 1;
    setPlan(state, rival, "consolidate", end);
    pushNews(state, {
      kind: "rival",
      event: "retreat",
      ...(end === undefined ? {} : { cityId: end }),
    });
    return;
  }
}

// --- Shared towns ---------------------------------------------------------------------------------------------------------------

/** A shared town it is losing gets a train or a bigger station, if the travellers to be kept pay for it. */
export function defend(state: GameState, rival: RivalState): void {
  if (!TACTICS.defend || struggling(state, rival)) return;
  const open = townLines(openLines(rival));
  const t = traffic(
    state,
    open.map((l) => linkOf(state, l)),
    (id) => rivalPart(state, id),
  );
  for (const town of rival.towns) {
    if (town.playerShare === undefined) continue;
    const city = state.cities[town.cityId]!;
    const service = serviceOf(state, city);
    // losing: the player's service deserves more than the player has
    if (service.you / Math.max(1e-9, service.you + service.rival) < town.playerShare + 0.03)
      continue;
    const earns = 12 * (t.byTown.get(town.cityId) ?? 0);
    const line = open
      .filter((l) => (l.a === town.cityId || l.b === town.cityId) && l.trains < maxTrains(l))
      .sort((a, b) => a.trains - b.trains)[0];
    const count = open
      .filter((l) => l.a === town.cityId || l.b === town.cityId)
      .reduce((n, l) => n + l.trains, 0);
    // what a tenth or so of the town's trade more is worth, against the price
    if (line && count < SERVICE_TRAINS_MAX) {
      const price = trainPrice(state, line.engine);
      if (price < 6 * (0.15 * earns - 12 * trainKeep(state))) {
        if (spare(state, rival) < price) borrow(state, rival, price - spare(state, rival));
        if (rival.cash < price) continue;
        line.trains++;
        rival.cash -= price;
        setPlan(state, rival, "defend", town.cityId);
        return;
      }
    }
    const station = money(state, BIG_STATION_COST);
    if (!town.big && station < 6 * 0.15 * earns && spare(state, rival) >= station) {
      town.big = true;
      rival.cash -= station;
      setPlan(state, rival, "defend", town.cityId);
      return;
    }
  }
}

/** Starts or ends a fare war: it charges less in one shared town so that its trains there count for more. Only one it can expect to win. */
export function fareWar(state: GameState, rival: RivalState): void {
  if (rival.war) {
    const over = state.ticks >= rival.war.untilTick || rival.cash < 0;
    if (!over) return;
    pushNews(state, { kind: "rival", event: "peace", cityId: rival.war.cityId });
    delete rival.war;
    rival.warTick = state.ticks;
    return;
  }
  const c = characterOf(rival);
  if (!TACTICS.fare || !c.fareWars || !RIVAL_STRENGTH[state.difficulty].fareWars) return;
  if (struggling(state, rival) || spare(state, rival) < money(state, c.reserve)) return;
  if (rival.warTick !== undefined && state.ticks < rival.warTick + WAR_REST_MONTHS * MONTH_TICKS)
    return;
  if (state.ticks < (rival.foundedTick ?? 0) + 24 * MONTH_TICKS) return;
  const best = TACTICS.attack ? playerBestTown(state) : undefined;
  const target = rival.towns
    .filter((t) => (t.playerShare ?? 0) > 0.45)
    .map((t) => ({ t, city: state.cities[t.cityId]! }))
    .filter(({ city }) => {
      const s = serviceOf(state, city);
      return s.rival * WAR_PULL > 1.2 * s.you;
    })
    // the player's best town first, when it goes on the attack
    .sort(
      (a, b) =>
        Number(b.city.id === best) - Number(a.city.id === best) ||
        b.city.population - a.city.population,
    )[0];
  if (!target) return;
  rival.war = { cityId: target.city.id, untilTick: state.ticks + WAR_MONTHS * MONTH_TICKS };
  setPlan(state, rival, "attack", target.city.id);
  pushNews(state, { kind: "rival", event: "fareWar", cityId: target.city.id });
}
