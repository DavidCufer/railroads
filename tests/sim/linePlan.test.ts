import { describe, expect, it } from "vitest";
import {
  buildLine,
  buildTrackWithStations,
  founded,
  linePartners,
  planLine,
  stationsForTrack,
  type LinePlan,
  type Place,
} from "../../src/sim/linePlan";
import { createGameState, type GameState } from "../../src/sim/state";
import { recordBuild, undoable, undoLast } from "../../src/undo/undo";

const game = (): GameState =>
  createGameState({ seed: 1, region: "us-west", startYear: 1860, difficulty: "normal" });

function town(state: GameState, name: string): Place {
  const city = state.cities.find((c) => c.name === name && founded(state, c));
  if (!city) throw new Error(`no town ${name}`);
  return { kind: "city", id: city.id };
}

function plan(state: GameState, options = {}): LinePlan {
  const r = planLine(state, town(state, "Sacramento"), town(state, "San Francisco"), options);
  if (!r.ok) throw new Error(r.reason);
  return r;
}

const size = (s: GameState): number[] => [
  s.cash,
  s.stations.length,
  s.trains.length,
  s.trackGraph.edgeCount,
];

describe("Line planner (Phase 114)", () => {
  it("plans without touching the game, the same way every time", () => {
    const state = game();
    const before = size(state);
    const a = plan(state);
    expect(size(state)).toEqual(before);
    expect(plan(state).costs).toEqual(a.costs);
    expect(plan(state).path).toEqual(a.path);
    expect(a.ends).toHaveLength(2);
    expect(a.train).toBeDefined();
    expect(a.yearly.profit).toBeGreaterThan(0);
    expect(a.short).toBe(0);
  });

  it("builds track, stations and train for the quoted price, and the train runs", () => {
    const state = game();
    const before = state.cash;
    const p = plan(state);
    expect(buildLine(state, p).ok).toBe(true);
    expect(before - state.cash).toBeCloseTo(p.costs.total, 0);
    expect(state.stations).toHaveLength(2);
    expect(state.trains).toHaveLength(1);
    expect(state.trains[0]!.orders).toHaveLength(2);
  });

  it("builds nothing at all when the money is short", () => {
    const state = game();
    state.cash = 10_000;
    const p = plan(state);
    expect(p.short).toBeGreaterThan(0);
    const before = size(state);
    expect(buildLine(state, p).ok).toBe(false);
    expect(size(state)).toEqual(before);
  });

  it("is taken back by one undo", () => {
    const state = game();
    const before = size(state);
    const p = plan(state);
    expect(recordBuild(state, () => buildLine(state, p)).ok).toBe(true);
    expect(undoable(state)?.refund).toBeCloseTo(p.costs.total, 0);
    expect(undoLast(state).ok).toBe(true);
    expect(size(state)).toEqual(before);
  });

  it("offers no undo of a train that has earned", () => {
    const state = game();
    const p = plan(state);
    recordBuild(state, () => buildLine(state, p));
    state.trains[0]!.lifetimeRevenue = 1;
    expect(undoable(state)).toBeNull();
  });

  it("uses the stations already there", () => {
    const state = game();
    expect(buildLine(state, plan(state)).ok).toBe(true);
    const again = plan(state);
    expect(again.costs.stations).toBe(0);
    expect(again.costs.track).toBe(0);
    expect(again.newEdges).toEqual([]);
  });

  it("builds hand-laid track with its stations in one go", () => {
    const made = game();
    const p = plan(made, { train: false });
    const hand = game();
    const offer = stationsForTrack(hand, p.path, p.bridgeType);
    expect(offer).toBeDefined();
    const before = size(hand);
    expect(before[1]).toBe(0);
    expect(buildTrackWithStations(hand, p.path, offer!, p.bridgeType).ok).toBe(true);
    expect(hand.stations).toHaveLength(2);
    expect(hand.trains).toHaveLength(0);
    expect(hand.trackGraph.edgeCount).toBe(p.newEdges.length);
  });

  it("ranks partners without planning them", () => {
    const state = game();
    const partners = linePartners(state, town(state, "Sacramento"));
    expect(partners.length).toBeGreaterThan(0);
    expect(partners.some((x) => x.place.id === town(state, "Sacramento").id)).toBe(false);
  });
});
