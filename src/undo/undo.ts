/**
 * Undo for the last builds (Phase 104). `recordBuild` wraps a build command and remembers what it changed; `undoLast`
 * puts it back and returns the full price. A build can be undone only while nothing depends on it: a month, the same
 * calendar year, no train on it, nothing else changed the track, no goal or contract finished since.
 *
 * Lives outside `src/sim`: it is a help for the player, and the simulation never uses it.
 */
import { locomotiveById } from "../data/trains";
import { refreshStationEconomy, type CommandReasonCode, type CommandResult } from "../sim/commands";
import type { GameState } from "../sim/state";
import type { Station } from "../sim/stations/types";
import type { Interlocking } from "../sim/works/types";
import { DAYS_PER_MONTH, DAYS_PER_YEAR, HOURS_PER_DAY } from "../sim/time";
import { edgeKey } from "../sim/track/graph";
import { derivedRoutes, routeKey } from "../sim/track/routes";
import type { TrackEdge } from "../sim/track/types";

export const UNDO_DAYS = 30;
/** So many builds back; older ones are forgotten. */
export const UNDO_MAX = 5;
/** Tiles behind the engine where its cars can still be. */
const CARS_BEHIND = 6;

const FINANCE_FIELDS = ["cash", "capitalInvested", "landSpent", "landCredit"] as const;
type Money = Record<string, number>;

interface RemovedStation {
  index: number;
  station: Station;
  economy: unknown;
  cargo: unknown;
  transfer: unknown;
}

interface UndoEntry {
  tick: number;
  /** `trackVersion` right after the build (moved on when a later build is undone). */
  version: number;
  marks: string;
  /** Edges the build added, removed or changed. */
  edges: Array<{ before?: TrackEdge; after?: TrackEdge }>;
  /** Stored routes of the nodes the build touched; undefined where the node had none stored. */
  routes: Array<[number, string[] | undefined]>;
  added: Array<{ station: Station; look: string }>;
  /** Phase 114: stations of before that the build added something to, as they were. */
  changed: Array<{ station: Station; before: StationLook; look: string }>;
  /** Phase 114: trains the build bought (the Line tool). They go back too, until one has earned a fare. */
  trains: number[];
  removed: RemovedStation[];
  washouts: GameState["washouts"];
  /** Signal boxes and flyovers built and taken down. */
  works: { added: Interlocking[]; removed: Interlocking[] };
  money: Money;
  contracts: Array<{ id: number; paid: number }>;
}

const entries = new WeakMap<GameState, UndoEntry[]>();

function moneyOf(state: GameState): Money {
  const f = state.finance;
  const out: Money = {
    cash: state.cash,
    capitalInvested: f.capitalInvested,
    landSpent: f.landSpent ?? 0,
    landCredit: f.landCredit ?? 0,
    contractIncome: state.contracts.stats.income,
  };
  for (const [k, v] of Object.entries(f.thisYear))
    if (k !== "detail") out[`ledger.${k}`] = v as number;
  for (const [k, v] of Object.entries(f.thisYear.detail ?? {})) out[`detail.${k}`] = v;
  return out;
}

const monthOf = (tick: number): number => Math.floor(tick / (HOURS_PER_DAY * DAYS_PER_MONTH));

/** What must stay the same for a build to be undone: a goal or contract it finished has already paid out. */
function marksOf(state: GameState): string {
  const year = Math.floor(state.ticks / (HOURS_PER_DAY * DAYS_PER_YEAR));
  return `${year}|${state.goalsCompleted.size}|${state.contracts.active.map((c) => c.id).join(",")}`;
}

/** Improvements bought for a new station are not part of its price: once it has any, it stays. */
function lookOf(st: Station): string {
  return `${st.type}|${st.hasEngineShed}|${st.hasWaterTower}|${st.improvements.join(",")}`;
}

type StationLook = Pick<Station, "hasEngineShed" | "hasWaterTower" | "improvements">;

const sameTrack = (x: TrackEdge, y: TrackEdge): boolean =>
  x.double === y.double &&
  x.electrified === y.electrified &&
  x.bridge === y.bridge &&
  x.cost === y.cost;

/** Runs a build command and remembers how to undo it. */
export function recordBuild(state: GameState, run: () => CommandResult): CommandResult {
  const graph = state.trackGraph;
  const version = state.trackVersion;
  const edges = new Map(graph.allEdges().map((e) => [edgeKey(e.a, e.b), { ...e }]));
  const routes = new Map(graph.allExplicitRoutes());
  const stations = [...state.stations];
  const kept = new Map(
    stations.map((st) => [
      st.id,
      {
        economy: state.stationEconomy.get(st.id),
        cargo: state.stationCargo.get(st.id),
        transfer: state.stationTransfer.get(st.id),
      },
    ]),
  );
  const washouts = [...state.washouts];
  const works = [...(state.interlockings ?? [])];
  const looks = new Map(
    stations.map((st) => [
      st,
      {
        hasEngineShed: st.hasEngineShed,
        hasWaterTower: st.hasWaterTower,
        improvements: [...st.improvements],
        text: lookOf(st),
      },
    ]),
  );
  const trains = new Set(state.trains.map((t) => t.id));
  const money = moneyOf(state);
  const paid = new Map(state.contracts.active.map((c) => [c.id, c.paid ?? 0]));

  const result = run();
  if (!result.ok) return result;

  const changed: UndoEntry["edges"] = [];
  const now = new Map(graph.allEdges().map((e) => [edgeKey(e.a, e.b), e]));
  for (const [key, before] of edges) {
    const after = now.get(key);
    if (!after) changed.push({ before });
    else if (!sameTrack(before, after)) changed.push({ before, after: { ...after } });
  }
  for (const [key, after] of now) if (!edges.has(key)) changed.push({ after: { ...after } });
  const routesNow = new Map(graph.allExplicitRoutes());
  const nodes = new Set([...routes.keys(), ...routesNow.keys()]);
  const added = state.stations.filter((st) => !stations.includes(st));
  const removed = stations.flatMap((station, index) => {
    if (state.stations.includes(station)) return [];
    const k = kept.get(station.id);
    return [{ index, station, economy: k?.economy, cargo: k?.cargo, transfer: k?.transfer }];
  });
  const worksNow = state.interlockings ?? [];
  const worksChange = {
    added: worksNow.filter((i) => !works.includes(i)),
    removed: works.filter((i) => !worksNow.includes(i)),
  };
  const worksTouched = worksChange.added.length + worksChange.removed.length > 0;
  const bought = state.trains.filter((t) => !trains.has(t.id)).map((t) => t.id);
  const altered = state.stations.flatMap((station) => {
    const was = looks.get(station);
    if (!was || was.text === lookOf(station)) return [];
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the text is left out of what is restored
    const { text, ...before } = was;
    return [{ station, before, look: lookOf(station) }];
  });
  if (
    changed.length === 0 &&
    added.length === 0 &&
    removed.length === 0 &&
    bought.length === 0 &&
    !worksTouched
  )
    return result; // dragged over old track

  const moneyNow = moneyOf(state);
  const entry: UndoEntry = {
    tick: state.ticks,
    version: state.trackVersion,
    marks: marksOf(state),
    edges: changed,
    routes: [...nodes]
      .filter((n) => routes.get(n)?.join() !== routesNow.get(n)?.join())
      .map((n) => [n, routes.get(n)]),
    added: added.map((station) => ({ station, look: lookOf(station) })),
    changed: altered,
    trains: bought,
    removed,
    washouts: washouts.filter((w) => !state.washouts.includes(w)),
    works: worksChange,
    money: Object.fromEntries(Object.entries(moneyNow).map(([k, v]) => [k, v - (money[k] ?? 0)])),
    contracts: state.contracts.active.flatMap((c) => {
      const d = (c.paid ?? 0) - (paid.get(c.id) ?? 0);
      return d > 0 ? [{ id: c.id, paid: d }] : [];
    }),
  };
  const older = entries.get(state) ?? [];
  const chain = older.length > 0 && older[older.length - 1]!.version === version ? older : [];
  entries.set(state, [...chain, entry].slice(-UNDO_MAX));
  return result;
}

/** The build "Undo" would take back now, and what it returns (negative after bulldozing: the refund goes back). */
export function undoable(state: GameState): { refund: number } | null {
  const entry = lastEntry(state);
  // never offered where the tap could only be refused (a train is using what was built)
  return entry && !blocker(state, entry) ? { refund: -(entry.money["cash"] ?? 0) } : null;
}

function lastEntry(state: GameState): UndoEntry | null {
  const list = entries.get(state);
  const entry = list?.[list.length - 1];
  if (!entry) return null;
  const valid =
    entry.version === state.trackVersion &&
    state.ticks - entry.tick <= UNDO_DAYS * HOURS_PER_DAY &&
    entry.marks === marksOf(state) &&
    [...entry.added, ...entry.changed].every(
      (s) => state.stations.includes(s.station) && lookOf(s.station) === s.look,
    ) &&
    entry.trains.every((id) => state.trains.some((t) => t.id === id && t.lifetimeRevenue === 0)) &&
    entry.works.added.every((i) => state.interlockings?.includes(i)) &&
    entry.edges.every(({ after }) => {
      const live = after && state.trackGraph.getEdge(after.a, after.b);
      return !after || (live !== undefined && sameTrack(live, after));
    });
  if (valid) return entry;
  entries.delete(state);
  return null;
}

/** Why the build can't be taken back right now. */
function blocker(state: GameState, entry: UndoEntry): CommandReasonCode | null {
  const keysOf = (list: UndoEntry["edges"]): Set<string> =>
    new Set(list.flatMap(({ after }) => (after ? [edgeKey(after.a, after.b)] : [])));
  const fresh = keysOf(entry.edges.filter((e) => !e.before));
  const upgraded = keysOf(entry.edges.filter((e) => e.before));
  const electrified = entry.edges.some(
    (e) => e.before && e.after && !e.before.electrified && e.after.electrified,
  );
  const tiles = new Set(entry.added.map((s) => s.station.tile));
  const ids = new Set(entry.added.map((s) => s.station.id));
  for (const t of state.trains) {
    if (entry.trains.includes(t.id)) continue;
    if (t.orders.some((o) => ids.has(o.stationId))) return "station-in-use";
    if (tiles.has(t.route[t.routeIndex] as number)) return "train-on-track";
    if (t.inYardOf !== undefined && ids.has(t.inYardOf)) return "train-on-track";
    const electric = electrified && locomotiveById(t.locoModelId)?.type === "electric";
    for (let i = 0; i + 1 < t.route.length; i++) {
      const key = edgeKey(t.route[i] as number, t.route[i + 1] as number);
      // new track: the whole planned route, also behind the engine, where its cars still are
      if (fresh.has(key)) return "train-on-track";
      // a second track or wires: only the trains on it now, or that need the wires
      const here = i >= t.routeIndex - CARS_BEHIND && i <= t.routeIndex + 1;
      if (upgraded.has(key) && (here || electric)) return "train-on-track";
    }
  }
  // a flyover two trains are crossing on cannot go back to one level
  for (const i of entry.works.added)
    if (
      i.kind === "flyover" &&
      state.trains.filter((t) => t.nodeClaims?.some((c) => c.node === i.node)).length > 1
    )
      return "train-on-track";
  if (state.cash - (entry.money["cash"] ?? 0) < Math.min(0, state.cash)) return "cant-afford";
  return null;
}

export type UndoResult =
  { ok: true; refund: number; tiles: number[] } | { ok: false; reason: CommandReasonCode };

/** Takes the last build back, at its full price. */
export function undoLast(state: GameState): UndoResult {
  const entry = lastEntry(state);
  if (!entry) return { ok: false, reason: "no-path" };
  const reason = blocker(state, entry);
  if (reason) return { ok: false, reason };
  const graph = state.trackGraph;

  for (const { before, after } of entry.edges) {
    if (after && !before) graph.removeEdge(after.a, after.b);
    else if (before && !after) graph.addEdge({ ...before });
    else if (before) {
      const live = graph.getEdge(before.a, before.b);
      if (live)
        Object.assign(live, {
          double: before.double,
          electrified: before.electrified,
          bridge: before.bridge,
          cost: before.cost,
        });
    }
  }
  for (const [node, stored] of entry.routes) {
    if (!graph.hasTrack(node)) continue;
    const keys = stored ?? derivedRoutes(graph, node).map(([a, b]) => routeKey(a, b));
    graph.setExplicitRoutes(node, new Set(keys));
  }

  for (const id of entry.trains)
    state.trains.splice(
      state.trains.findIndex((t) => t.id === id),
      1,
    );
  for (const { station, before } of entry.changed) Object.assign(station, before);
  for (const { station } of entry.added) {
    state.stations.splice(state.stations.indexOf(station), 1);
    state.stationEconomy.delete(station.id);
    state.stationCargo.delete(station.id);
    state.stationTransfer.delete(station.id);
  }
  for (const r of entry.removed) {
    state.stations.splice(r.index, 0, r.station);
    if (r.economy) state.stationEconomy.set(r.station.id, r.economy as never);
    if (r.cargo) state.stationCargo.set(r.station.id, r.cargo as never);
    if (r.transfer) state.stationTransfer.set(r.station.id, r.transfer as never);
  }
  state.washouts.push(...entry.washouts);
  if (entry.works.added.length + entry.works.removed.length > 0)
    state.interlockings = [
      ...(state.interlockings ?? []).filter((i) => !entry.works.added.includes(i)),
      ...entry.works.removed,
    ];

  const m = entry.money;
  state.cash -= m["cash"] ?? 0;
  for (const key of FINANCE_FIELDS) {
    if (key === "cash" || !m[key]) continue;
    state.finance[key] = (state.finance[key] ?? 0) - m[key];
  }
  state.contracts.stats.income -= m["contractIncome"] ?? 0;
  const { monthHistory, thisMonth, thisYear } = state.finance;
  const month =
    monthOf(state.ticks) === monthOf(entry.tick)
      ? thisMonth
      : monthHistory[monthHistory.length - 1];
  for (const period of month ? [month, thisYear] : [thisYear]) {
    const books = period as unknown as Record<string, number>;
    for (const k of Object.keys(books))
      if (k !== "detail") books[k] = (books[k] as number) - (m[`ledger.${k}`] ?? 0);
    const detail = period.detail;
    for (const k of Object.keys(detail ?? {})) detail![k]! -= m[`detail.${k}`] ?? 0;
  }
  for (const { id, paid } of entry.contracts) {
    const c = state.contracts.active.find((x) => x.id === id);
    if (!c) continue;
    c.paid = Math.max(0, (c.paid ?? 0) - paid);
    c.progress = Math.min(c.reward, c.paid);
  }

  state.trackVersion++;
  refreshStationEconomy(state);
  const left = (entries.get(state) ?? []).slice(0, -1);
  const top = left[left.length - 1];
  if (top) top.version = state.trackVersion;
  entries.set(state, left);

  const tiles = [
    ...entry.edges.flatMap(({ before, after }) => {
      const e = (before ?? after) as TrackEdge;
      return [e.a, ...e.bridgeSpan, e.b];
    }),
    ...entry.added.map((s) => s.station.tile),
    ...entry.works.added.map((i) => i.node),
    ...entry.works.removed.map((i) => i.node),
    ...entry.removed.map((s) => s.station.tile),
  ];
  return { ok: true, refund: -(m["cash"] ?? 0), tiles };
}
