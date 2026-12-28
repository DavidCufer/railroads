import type { RivalState } from "./types";

/** Tiles of the rival's track, as far as it is built. */
const tracks = new WeakMap<RivalState, { key: string; tiles: Set<number> }>();
export function rivalTiles(rival: RivalState): ReadonlySet<number> {
  const key = `${rival.revision ?? 0}:${rival.lines.map((l) => Math.floor(l.built)).join()}`;
  let known = tracks.get(rival);
  if (known?.key !== key) {
    known = {
      key,
      tiles: new Set(rival.lines.flatMap((l) => l.path.slice(0, Math.floor(l.built) + 1))),
    };
    tracks.set(rival, known);
  }
  return known!.tiles;
}
