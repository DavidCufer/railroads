/** Diagnosis for a traffic jam (Playtest 2, Bug 3): instead of the bare "Traffic jam", say how many trains use the
 * stretch and whether it is single track, so the fix (passing loop, double track) is named. Read-only. */
import type { GameState } from "../sim/state";
import type { Station } from "../sim/stations/types";
import { computeInterlockingPlan } from "../sim/works/interlocking";

export interface JamDiagnosis {
  /** Trains whose current route runs through the jam tile (the stalled one included). */
  trains: number;
  /** True when every track leg at the tile is single. */
  singleTrack: boolean;
}

export function diagnoseJam(state: GameState, tile: number): JamDiagnosis {
  const trains = state.trains.filter((t) => t.route.includes(tile)).length;
  const edges = state.trackGraph.edgesAt(tile);
  return { trains, singleTrack: edges.length > 0 && edges.every((e) => !e.double) };
}

/** A queue this close to a station (tiles) is a queue for its platforms. */
const PLATFORM_QUEUE_TILES = 6;

/** What helps a queue on double track: a signal box or flyover where the works department would build one, else
 * bigger platforms at the station beside it, else nothing to offer. */
export type QueueFix =
  { kind: "signals" } | { kind: "upgrade"; stationId: number } | { kind: "none" };

export function queueFix(state: GameState, tile: number): QueueFix {
  const w = state.map.width;
  const away = (a: number, b: number): number =>
    Math.max(Math.abs((a % w) - (b % w)), Math.abs(Math.floor(a / w) - Math.floor(b / w)));
  // the same eight neighbours a tap with the Signals tool reaches
  const junction = [0, -1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]
    .map((d) => tile + d)
    .some(
      (n) =>
        n >= 0 &&
        state.trackGraph.hasTrack(n) &&
        (["box", "flyover"] as const).some((k) => computeInterlockingPlan(state, n, k).valid),
    );
  if (junction) return { kind: "signals" };
  let best: Station | undefined;
  for (const s of state.stations)
    if (!s.passingLoop && (!best || away(s.tile, tile) < away(best.tile, tile))) best = s;
  return best && away(best.tile, tile) <= PLATFORM_QUEUE_TILES && best.type !== "terminal"
    ? { kind: "upgrade", stationId: best.id }
    : { kind: "none" };
}
