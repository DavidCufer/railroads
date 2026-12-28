/** Track graph data model (SPEC §5.1). */
import type { BridgeType } from "../../data/track";

/** Phase 114: an edge inside a tunnel. */
export interface TunnelEdge {
  /** Height of the rail (elevation levels, may be fractional) at the edge's ends `a` and `b`: the grade runs evenly from
   * portal to portal, whatever the hill above does. */
  ea: number;
  eb: number;
  /** Whether end `a` / `b` is underground; false means that end is a portal. */
  inA: boolean;
  inB: boolean;
  /** Length of the whole tunnel in tiles (edges). */
  len: number;
}

export interface TrackEdge {
  /** Tile index (`y * map.width + x`) of each endpoint. `a < b` always (canonical order). */
  a: number;
  b: number;
  /** Index into DIRS8 (sim/map/grid.ts) for the direction from `a` to `b`. For a bridge this is
   * the compass direction of the straight span, not necessarily a single grid step. */
  direction: number;
  double: boolean;
  electrified: boolean;
  bridge: BridgeType | null;
  /** Tile indices the bridge structure passes over (empty for a non-bridge edge). */
  bridgeSpan: readonly number[];
  /** Cost paid to build this edge as it currently stands (single, pre-upgrade) — used for the
   * bulldoze refund and to compute the upgrade-to-double delta. */
  cost: number;
  /** Phase 30A: wear units accumulated since the track was laid or last relaid (all lanes together). Absent = 0. */
  wear?: number;
  /** Phase 114: set on the edges of a tunnel. Absent on open line. */
  tunnel?: TunnelEdge;
  /** Phase 30A: year the rail was laid or last relaid (decides how long it lasts). Absent in older saves = game start. */
  laid?: number;
}
