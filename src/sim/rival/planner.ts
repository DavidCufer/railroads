/**
 * What the rival builds next (Phase 114). Every candidate - a line to a new town, a short cut between two of its towns, a freight line - is worth what
 * the whole network would earn with it less what it earns without, against its price; a town that a second line would open counts that line too.
 * What the player does, and the president's character, weigh on the choice.
 */
import {
  ATTACK_WORTH,
  BESIDE_MAX,
  CASH_BEFORE_SURVEY,
  CHALLENGE_FROM_YEARS,
  FIRST_TOWN_BONUS,
  GUESS_COST_PER_TILE,
  MESH_DETOUR,
  NEW_TOWN_BONUS,
  RIVAL_REACH_TILES,
  RIVAL_STRENGTH,
  SHARE_START,
  SMALL_GAIN,
  TACTICS,
} from "../../data/rival";
import { INDUSTRIES } from "../../data/industries";
import type { CargoType } from "../../data/cargo";
import { cityTile, tileDistance } from "../contracts/places";
import type { Industry } from "../economy/types";
import { pushNews } from "../news";
import { nextFloat } from "../rng";
import type { GameState } from "../state";
import { DAYS_PER_MONTH, HOURS_PER_DAY, MONTHS_PER_YEAR } from "../time";
import {
  freightTraffic,
  linkOf,
  money,
  outputOf,
  rivalPart,
  straightTiles,
  townLines,
  traffic,
  trainKeep,
  trainPrice,
  upkeepOf,
  type Link,
} from "./economy";
import { nearPlayer, playerBestTown } from "./intel";
import { industrySite, planLine, stationSite } from "./network";
import { playerTowns } from "./share";
import { borrow, characterOf, loanRoom, setPlan, spare } from "./tactics";
import { rivalTiles } from "./tiles";
import type {
  RivalFreight,
  RivalIntent,
  RivalLine,
  RivalOption as Option,
  RivalState,
} from "./types";

const MONTH_TICKS = DAYS_PER_MONTH * HOURS_PER_DAY;
/** New towns it weighs at one survey at most. */
const LOOKED_AT = 30;
/** A line runs about this much longer than the straight way. */
const WINDING = 1.15;

/** What a tile of line has cost it so far. */
function perTile(state: GameState, rival: RivalState): number {
  const tiles = rival.lines.reduce((n, l) => n + l.path.length - 1, 0);
  const cost = rival.lines.reduce((n, l) => n + l.cost, 0);
  return tiles > 0 ? cost / tiles : money(state, GUESS_COST_PER_TILE);
}

/** A year of the takings of `links`, each given the trains its travellers ask for, and those trains. */
function worthOf(state: GameState, links: Link[], part: (id: number) => number) {
  const filled = links.map((l) => ({ ...l }));
  const t = traffic(state, filled, part, true);
  const trains = filled.reduce((n, l) => n + l.trains, 0);
  return { year: 12 * (t.takings - trains * trainKeep(state)), trains };
}

/** The rival's part of a town as it would be once there. */
const partThere =
  (state: GameState, theirs: ReadonlySet<number>) =>
  (id: number): number => {
    const town = state.rival!.towns.find((t) => t.cityId === id);
    if (town?.playerShare !== undefined) return rivalPart(state, id);
    return theirs.has(id) ? 1 - SHARE_START.you + 0.1 : 1;
  };

/** All candidates, best first. */
export function options(state: GameState, rival: RivalState, worth: number): Option[] {
  const c = characterOf(rival);
  const theirs = playerTowns(state);
  const linked = rival.towns.map((t) => t.cityId);
  const has = new Set(linked);
  const best = TACTICS.attack ? playerBestTown(state) : undefined;
  const years = (state.ticks - rival.foundedTick!) / (MONTH_TICKS * MONTHS_PER_YEAR);
  const part = partThere(state, theirs);
  const cost = perTile(state, rival);
  const train = trainPrice(state);
  const base = townLines(rival.lines).map((l) => linkOf(state, { ...l, trains: l.trains || 1 }));
  const now = worthOf(state, base, part);
  const link = (a: number, b: number): Link => ({
    a,
    b,
    tiles: Math.round(straightTiles(state, a, b) * WINDING),
    trains: 1,
    speed: 1,
  });
  const priceOf = (l: Link): number => l.tiles * cost;
  const judge = (added: Link[]) => {
    const w = worthOf(state, [...base, ...added], part);
    const price = added.reduce((n, l) => n + priceOf(l), 0);
    return {
      gain: w.year - now.year - 12 * upkeepOf(price),
      capital: price + train * Math.max(0, w.trains - now.trains),
    };
  };
  const mood = (to: number): { mult: number; intent: RivalIntent } => {
    const city = state.cities[to]!;
    if (theirs.has(to)) {
      let mult = years >= CHALLENGE_FROM_YEARS ? c.challenge : 0.7;
      const attack = to === best && worth >= ATTACK_WORTH;
      if (attack) mult *= c.attack;
      return { mult, intent: attack ? "attack" : "expand" };
    }
    if (TACTICS.race && rival.hunted?.includes(to))
      return { mult: NEW_TOWN_BONUS * c.race, intent: "race" };
    return { mult: NEW_TOWN_BONUS * (nearPlayer(state, city) ? c.near : 1), intent: "expand" };
  };

  const out: Option[] = [];
  const open: number[] = state.cities
    .filter((x) => x.tiles.length > 0 && !has.has(x.id))
    .map((x) => x.id);
  const bonus = money(state, FIRST_TOWN_BONUS);
  // the sum is run for the likeliest only: big, near towns, and those the player is heading for
  const gap = (id: number): number => Math.min(...linked.map((x) => straightTiles(state, x, id)));
  const promise = (id: number): number =>
    (Math.sqrt(state.cities[id]!.population) * (rival.hunted?.includes(id) ? 3 : 1)) /
    (30 + gap(id));
  const likely = [...open].sort((a, b) => promise(b) - promise(a) || a - b).slice(0, LOOKED_AT);
  for (const to of likely) {
    const froms = linked
      .map((id) => ({ id, d: straightTiles(state, id, to) }))
      .filter((f) => f.d <= RIVAL_REACH_TILES)
      .sort((a, b) => a.d - b.d || a.id - b.id)
      .slice(0, 2);
    const m = mood(to);
    let found: Option | undefined;
    for (const f of froms) {
      const j = judge([link(f.id, to)]);
      const capital = j.capital - (theirs.has(to) ? 0 : bonus);
      const score = (j.gain * m.mult) / Math.max(1, capital);
      if (!found || score > found.score)
        found = { from: f.id, to, gain: j.gain, capital, score, intent: m.intent };
    }
    if (found) out.push(found);
  }
  out.sort((a, b) => b.score - a.score);
  // a poor town may open the way to a rich one
  if (TACTICS.twoStep)
    for (const first of out.slice(0, 8)) {
      const then = open
        .filter((id) => id !== first.to)
        .map((id) => ({ id, d: straightTiles(state, first.to, id) }))
        .filter((x) => x.d <= RIVAL_REACH_TILES / 2)
        .sort((a, b) => a.d - b.d || a.id - b.id)
        .slice(0, 3);
      for (const x of then) {
        const j = judge([link(first.from, first.to), link(first.to, x.id)]);
        const score = (0.9 * j.gain * mood(first.to).mult) / Math.max(1, j.capital - bonus);
        if (score <= first.score) continue;
        Object.assign(first, { gain: j.gain, capital: j.capital, score, twoStep: true });
      }
    }
  if (TACTICS.mesh)
    for (const a of linked)
      for (const b of linked) {
        if (a >= b) continue;
        const d = straightTiles(state, a, b);
        if (d > RIVAL_REACH_TILES / 2 || wayTiles(base, a, b) <= MESH_DETOUR * WINDING * d)
          continue;
        const j = judge([link(a, b)]);
        out.push({
          from: a,
          to: b,
          gain: j.gain,
          capital: j.capital,
          score: j.gain / Math.max(1, j.capital),
          intent: "expand",
        });
      }
  if (TACTICS.freight) out.push(...freightOptions(state, rival, cost));
  return out
    .filter((o) => {
      // the threshold bends a little for what the president wants
      const keen = o.capital > 0 ? Math.min(1.5, (o.score * o.capital) / Math.max(1, o.gain)) : 1.5;
      return o.gain > 0 && (o.gain / Math.max(1, o.capital)) * Math.max(1, keen) >= c.minReturn;
    })
    .map((o) => ({ ...o, score: (o.score * o.gain) / (o.gain + money(state, SMALL_GAIN)) }))
    .sort((a, b) => b.score - a.score);
}

/** Tiles of the shortest way between two towns over `links`. */
function wayTiles(links: readonly Link[], from: number, to: number): number {
  const dist = new Map([[from, 0]]);
  const todo = [from];
  while (todo.length > 0) {
    const at = todo.shift()!;
    for (const l of links) {
      if (l.a !== at && l.b !== at) continue;
      const next = l.a === at ? l.b : l.a;
      const d = dist.get(at)! + l.tiles;
      if (d < (dist.get(next) ?? Infinity)) {
        dist.set(next, d);
        todo.push(next);
      }
    }
  }
  return dist.get(to) ?? Infinity;
}

const industryTile = (state: GameState, i: Industry): number => i.y * state.map.width + i.x;

/** From a mine, farm or works to a works that takes its cargo, not far from the rival's towns. */
function freightOptions(state: GameState, rival: RivalState, cost: number): Option[] {
  const c = characterOf(rival);
  const run = rival.lines.filter((l) => l.freight);
  // freight goes beside the passenger business, never instead of it
  const lineCount = townLines(rival.lines).length;
  if (run.length >= Math.min(c.freightLines, lineCount - 1)) return [];
  const w = state.map.width;
  const towns = rival.towns.map((t) => t.tile);
  const near = (i: Industry): number =>
    Math.min(...towns.map((t) => tileDistance(w, t, industryTile(state, i))));
  const taken = new Set(run.map((l) => l.freight!.from));
  const out: Option[] = [];
  for (const from of state.industries) {
    if (taken.has(from.id)) continue;
    const made = Object.keys(INDUSTRIES[from.type].produces) as CargoType[];
    for (const cargo of made) {
      if (outputOf(state, from.id, cargo) <= 0) continue;
      const to = state.industries
        .filter((i) => i.type !== "port" && (INDUSTRIES[i.type].consumes[cargo] ?? 0) > 0)
        .map((i) => ({ i, d: tileDistance(w, industryTile(state, from), industryTile(state, i)) }))
        // a works takes only so much: one line to it for each cargo
        .filter((x) => !run.some((l) => l.freight!.to === x.i.id && l.freight!.cargo === cargo))
        .filter((x) => x.d >= 8 && x.d <= RIVAL_REACH_TILES / 2)
        .sort((a, b) => a.d - b.d || a.i.id - b.i.id)[0];
      if (!to || Math.min(near(from), near(to.i)) > RIVAL_REACH_TILES / 3) continue;
      const freight: RivalFreight = {
        from: from.id,
        to: to.i.id,
        fromTile: industryTile(state, from),
        toTile: industryTile(state, to.i),
        cargo,
      };
      const tiles = Math.round(to.d * WINDING);
      const train = trainPrice(state, undefined, freight);
      let best: { gain: number; capital: number } | undefined;
      for (let trains = 1; trains <= 3; trains++) {
        const takings = freightTraffic(state, freight, tiles, trains).takings;
        const gain =
          12 * (takings - trains * trainKeep(state, { freight } as RivalLine)) -
          12 * upkeepOf(tiles * cost);
        const capital = tiles * cost + trains * train;
        if (!best || gain / capital > best.gain / best.capital) best = { gain, capital };
      }
      out.push({
        from: -1,
        to: -1,
        freight,
        ...best!,
        score: (best!.gain * c.freight) / best!.capital,
        intent: "freight",
      });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

/** Whether most of a new way would run next to track it has: two lines side by side. */
function beside(state: GameState, rival: RivalState, path: readonly number[]): boolean {
  const own = rivalTiles(rival);
  const w = state.map.width;
  const middle = path.slice(6, -6).filter((t) => !own.has(t));
  if (middle.length < 8) return false;
  const close = middle.filter((t) =>
    [-2, -1, 0, 1, 2].some((dy) => [-2, -1, 0, 1, 2].some((dx) => own.has(t + dy * w + dx))),
  );
  return close.length > BESIDE_MAX * middle.length;
}

/** The stations of a candidate and the way between them, by the building rules; null where there is none. */
function wayFor(state: GameState, rival: RivalState, o: Option) {
  if (o.freight) {
    const [from, to] = [state.industries[o.freight.from]!, state.industries[o.freight.to]!];
    const start = industrySite(state, from, o.freight.toTile);
    const goal = start === undefined ? undefined : industrySite(state, to, start);
    if (start === undefined || goal === undefined) return null;
    const plan = planLine(state, rival, start, goal);
    return plan && { ...plan, start, goal };
  }
  const start = rival.towns.find((t) => t.cityId === o.from)!.tile;
  const goal =
    rival.towns.find((t) => t.cityId === o.to)?.tile ??
    stationSite(state, state.cities[o.to]!, start);
  if (goal === undefined) return null;
  const plan = planLine(state, rival, start, goal);
  return plan && { ...plan, start, goal };
}

const nearestCity = (state: GameState, tile: number): number =>
  state.cities
    .filter((c) => c.tiles.length > 0)
    .map((c) => ({ id: c.id, d: tileDistance(state.map.width, tile, cityTile(state, c)) }))
    .sort((a, b) => a.d - b.d || a.id - b.id)[0]!.id;

/** Ways it tries after one survey at most. */
const TRIES = 3;

/** Chooses what is worth building. The ways are searched on the following days, one a day (`surveyStep`): it is the slow part. */
export function survey(state: GameState, rival: RivalState, worth: number): void {
  const doubt = RIVAL_STRENGTH[state.difficulty].doubt;
  const list = options(state, rival, worth).map((o) => ({
    o,
    s: o.score * (1 + doubt * (nextFloat(rival.rng) - 0.5)),
  }));
  list.sort((a, b) => b.s - a.s);
  if (list.length === 0) return later(state, rival, 3);
  rival.pending = list
    .slice(0, TRIES)
    .filter((x) => x.s >= 0.6 * list[0]!.s)
    .map((x) => x.o);
  later(state, rival, 1);
}

/** Rather than try and try where nothing is worth it. */
function later(state: GameState, rival: RivalState, months: number): void {
  rival.nextSurveyTick = state.ticks + months * MONTH_TICKS;
}

/** Announces the next line of the survey's list, if there is a way there at a price still worth it. */
export function surveyStep(state: GameState, rival: RivalState): void {
  const o = rival.pending?.shift();
  if (!o) return;
  if (rival.pending!.length === 0) delete rival.pending;
  const done = (months: number): void => {
    delete rival.pending;
    later(state, rival, months);
  };
  // none of the best would do: it stays out of the way for a while
  const way = wayFor(state, rival, o);
  if (!way || beside(state, rival, way.path)) {
    if (!rival.pending) later(state, rival, 4);
    return;
  }
  // the real way may be much dearer than the guess
  const capital = o.capital + (way.cost - (way.path.length - 1) * perTile(state, rival));
  if (!o.twoStep && o.gain / Math.max(1, capital) < 0.75 * characterOf(rival).minReturn) {
    if (!rival.pending) later(state, rival, 4);
    return;
  }
  const need = CASH_BEFORE_SURVEY * way.cost;
  // saves up for this one
  if (spare(state, rival) + loanRoom(state, rival) < need) return done(1);
  if (spare(state, rival) < need) borrow(state, rival, need - spare(state, rival));
  done(1);
  announce(state, rival, o, way);
}

function announce(
  state: GameState,
  rival: RivalState,
  o: Option,
  way: { path: number[]; cost: number; start: number; goal: number },
): void {
  const freight = o.freight && { ...o.freight, fromTile: way.start, toTile: way.goal };
  rival.lines.push({
    a: o.from,
    b: o.to,
    path: way.path,
    cost: way.cost,
    spent: 0,
    built: 0,
    surveyTick: state.ticks,
    trains: 0,
    ...(freight ? { freight } : {}),
  });
  if (freight) {
    const cityId = nearestCity(state, freight.fromTile);
    setPlan(state, rival, "freight", cityId);
    rival.plan!.cargo = freight.cargo;
    pushNews(state, { kind: "rival", event: "freight", cityId });
  } else if (!rival.towns.some((t) => t.cityId === o.to)) {
    rival.towns.push({ cityId: o.to, tile: way.goal });
    setPlan(state, rival, o.intent, o.to);
    pushNews(state, { kind: "rival", event: "survey", cityId: o.to });
  } else setPlan(state, rival, "expand", o.to);
}
