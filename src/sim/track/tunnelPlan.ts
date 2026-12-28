/**
 * "Over the hill, or through it?" (Phase 114): for a drawn line, the tunnel version of it, if one is worth offering. The
 * tunnel may follow the drawn line, or take the straighter way through the hills that the drawn line went round. Pure; the
 * Track tool shows it as one chip, and other build tools can ask the same question.
 */
import type { BridgeType } from "../../data/track";
import { computeBuildPlan, type BuildPlan } from "../commands";
import { landPrices } from "../economy/land";
import type { GameState } from "../state";
import { findBuildPath } from "./pathfind";
import { edgeClimb, runningDays, tunnelMaxTiles } from "./tunnels";

export interface TunnelOption {
  /** The line to build for the tunnel version (the drawn one, or the straight way through). */
  path: number[];
  plan: BuildPlan;
  /** What the tunnels themselves cost. */
  tunnelCost: number;
  /** How much less time a full goods train takes over the whole line than over the drawn one over the hill (0..1). */
  quicker: number;
  /** The tiles of each tunnel, portal to portal. */
  runs: number[][];
}

/** Days a full goods train takes there and back over the line as `plan` would build it. */
function planDays(
  state: GameState,
  path: readonly number[],
  plan: BuildPlan,
  year: number,
): number {
  return runningDays(state.map, path, year, (i, a, b) => {
    const s = plan.steps[i]!;
    const bore = s.tunnel ? { a: Math.min(s.a, s.b), tunnel: s.tunnel } : undefined;
    return edgeClimb(state.map, bore ?? state.trackGraph.getEdge(a, b), a, b);
  });
}

export function tunnelOption(
  state: GameState,
  drawn: readonly number[],
  year: number,
  bridge?: BridgeType,
): TunnelOption | null {
  if (drawn.length < 2 || tunnelMaxTiles(year) === 0) return null;
  const over = computeBuildPlan(state, drawn, bridge);
  if (!over.valid) return null;
  const overDays = planDays(state, drawn, over, year);
  const straight = findBuildPath(
    state.map,
    drawn[0] as number,
    drawn[drawn.length - 1] as number,
    year,
    {
      respectTurns: {
        graph: state.trackGraph,
        stationTiles: new Set(state.stations.map((s) => s.tile)),
      },
      land: landPrices(state),
      throughHills: true,
    },
  );
  let best: TunnelOption | null = null;
  for (const path of [drawn, straight]) {
    if (!path) continue;
    const plan = computeBuildPlan(state, path, bridge, true);
    if (!plan.valid || plan.tunnels.length === 0) continue;
    const quicker = 1 - planDays(state, path, plan, year) / overDays;
    // The line as drawn wins unless the straight way is clearly better.
    if (quicker <= 0 || (best && quicker < best.quicker * 1.25)) continue;
    best = {
      path: [...path],
      plan,
      tunnelCost: plan.tunnels.reduce((sum, t) => sum + t.cost, 0),
      quicker,
      runs: plan.tunnels.map((t) => path.slice(t.from, t.to + 1)),
    };
  }
  return best;
}
