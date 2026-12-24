/**
 * River courses (Phase 102): the tile-to-tile steps of `riverNext` as one smooth, slightly winding line per river, computed once per map.
 * A point never leaves its own tile, so bridges stand where the river is. Render-only.
 */
import { terrainId } from "../sim/map/terrain";
import type { GameMap } from "../sim/map/types";
import { gradientNoise } from "./relief";

const RIVER_ID = terrainId("river");
/** Tiles averaged on each side of a point: turns the right-angled steps into a slope. */
const SMOOTH_REACH = 4;
/** Farthest a point moves from its tile's centre, in tiles. */
export const MAX_SHIFT = 0.46;
const WINDING = 0.55;

export interface RiverPoint {
  /** Tile coordinates (tile centre = +0.5). */
  x: number;
  y: number;
  flow: number;
}

/** Every river from its source to the sea or to the river it joins, the longest first. */
export function riverPaths(map: GameMap): RiverPoint[][] {
  const w = map.width;
  const isRiver = (i: number): boolean => i >= 0 && (map.terrain[i] as number) === RIVER_ID;
  const fed = new Set<number>();
  const tiles: number[] = [];
  for (let i = 0; i < map.terrain.length; i++) {
    if (!isRiver(i)) continue;
    tiles.push(i);
    fed.add(map.riverNext[i] as number);
  }
  const chainFrom = (head: number, taken: ReadonlyMap<number, RiverPoint>): number[] => {
    const chain = [head];
    const seen = new Set(chain);
    for (let i = map.riverNext[head] as number; i >= 0 && !seen.has(i);) {
      chain.push(i);
      seen.add(i);
      if (!isRiver(i) || taken.has(i)) break;
      i = map.riverNext[i] as number;
    }
    return chain;
  };
  const placed = new Map<number, RiverPoint>();
  const heads = tiles
    .filter((i) => !fed.has(i))
    .map((i) => ({ i, n: chainFrom(i, placed).length }))
    .sort((a, b) => b.n - a.n || a.i - b.i);
  const out: RiverPoint[][] = [];
  for (const { i: head } of heads) {
    const chain = chainFrom(head, placed);
    if (chain.length < 2) continue;
    const raw = chain.map((i) => ({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 }));
    const last = chain.length - 1;
    const line = chain.map((tile, i): RiverPoint => {
      const joined = placed.get(tile);
      if (joined) return { ...joined, flow: map.riverFlow[chain[i - 1] ?? tile] as number };
      const at = raw[i]!;
      const reach = Math.min(SMOOTH_REACH, i, last - i);
      let sx = 0;
      let sy = 0;
      let sum = 0;
      for (let d = -reach; d <= reach; d++) {
        const k = reach + 1 - Math.abs(d);
        sx += raw[i + d]!.x * k;
        sy += raw[i + d]!.y * k;
        sum += k;
      }
      const wind = WINDING * Math.min(1, reach / 3);
      const dx = sx / sum + wind * gradientNoise(at.x * 0.27 + 3.1, at.y * 0.27) - at.x;
      const dy = sy / sum + wind * gradientNoise(at.x * 0.27, at.y * 0.27 + 71.9) - at.y;
      const k = Math.min(1, MAX_SHIFT / Math.max(1e-9, Math.abs(dx), Math.abs(dy)));
      return { x: at.x + dx * k, y: at.y + dy * k, flow: map.riverFlow[tile] as number };
    });
    chain.forEach((tile, i) => {
      if (isRiver(tile) && !placed.has(tile)) placed.set(tile, line[i]!);
    });
    out.push(line);
  }
  return out;
}

/** The straight pieces of all rivers, and which of them touch a tile (for keeping houses off the water). */
export class RiverCourses {
  readonly paths: RiverPoint[][];
  private byTile = new Map<number, Array<[number, number, number, number]>>();

  constructor(private map: GameMap) {
    this.paths = riverPaths(map);
    for (const line of this.paths)
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i]!;
        const b = line[i + 1]!;
        const seg: [number, number, number, number] = [a.x, a.y, b.x, b.y];
        for (let y = Math.floor(Math.min(a.y, b.y)); y <= Math.floor(Math.max(a.y, b.y)); y++)
          for (let x = Math.floor(Math.min(a.x, b.x)); x <= Math.floor(Math.max(a.x, b.x)); x++) {
            const key = y * map.width + x;
            const list = this.byTile.get(key);
            if (list) list.push(seg);
            else this.byTile.set(key, [seg]);
          }
      }
  }

  /** Whether a river runs within `gap` tiles of the rectangle (all in tile coordinates, inside tile `tileX`, `tileY`). */
  touches(
    tileX: number,
    tileY: number,
    rect: { x0: number; y0: number; x1: number; y1: number },
    gap: number,
  ): boolean {
    for (let ty = tileY - 1; ty <= tileY + 1; ty++)
      for (let tx = tileX - 1; tx <= tileX + 1; tx++)
        for (const [ax, ay, bx, by] of this.byTile.get(ty * this.map.width + tx) ?? [])
          for (let s = 0; s <= 6; s++) {
            const x = ax + ((bx - ax) * s) / 6;
            const y = ay + ((by - ay) * s) / 6;
            if (x > rect.x0 - gap && x < rect.x1 + gap && y > rect.y0 - gap && y < rect.y1 + gap)
              return true;
          }
    return false;
  }
}
