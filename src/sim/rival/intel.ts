/** What the rival makes of the player (Phase 114): where the player's track is heading, and which town is the player's best. Pure reads but for
 * what it remembers in its own state. */
import { RACE_TILES, WATCH_CLOSING, WATCH_TILES } from "../../data/rival";
import { cityTile, nearestStation, stationCoversCity, tileDistance } from "../contracts/places";
import type { City } from "../economy/types";
import type { GameState } from "../state";
import { playerTowns } from "./share";
import type { RivalState } from "./types";

export const nearPlayer = (state: GameState, city: City): boolean =>
  (nearestStation(state, cityTile(state, city))?.distance ?? Infinity) <= RACE_TILES;

/** Towns without a train of the player that its track closes in on, or that already have its station. Called once a month. */
export function watchPlayer(state: GameState, rival: RivalState): void {
  const w = state.map.width;
  const served = playerTowns(state);
  // the player's track by squares of the map, so a town looks only at what is near it
  const squares = new Map<number, number[]>();
  const square = (x: number, y: number): number =>
    Math.floor(y / WATCH_TILES) * w + Math.floor(x / WATCH_TILES);
  const seen = new Set<number>();
  for (const e of state.trackGraph.allEdges())
    for (const t of [e.a, e.b]) {
      if (seen.has(t)) continue;
      seen.add(t);
      const key = square(t % w, Math.floor(t / w));
      const list = squares.get(key);
      if (list) list.push(t);
      else squares.set(key, [t]);
    }
  const before = rival.watch;
  const watch: Record<number, number> = {};
  const hunted: number[] = [];
  for (const city of state.cities) {
    if (city.tiles.length === 0 || served.has(city.id) || rival.first[city.id] !== undefined)
      continue;
    const home = cityTile(state, city);
    let d = Infinity;
    const [x, y] = [home % w, Math.floor(home / w)];
    for (const dy of [-WATCH_TILES, 0, WATCH_TILES])
      for (const dx of [-WATCH_TILES, 0, WATCH_TILES]) {
        if (x + dx < 0 || x + dx >= w + WATCH_TILES || y + dy < 0) continue;
        for (const t of squares.get(square(Math.min(w - 1, x + dx), y + dy)) ?? [])
          d = Math.min(d, tileDistance(w, t, home));
      }
    if (d <= WATCH_TILES) watch[city.id] = d;
    const station = state.stations.some((s) => !s.passingLoop && stationCoversCity(state, s, city));
    // a town that was out of sight last month was at least so far; the first look only takes note
    const closing =
      d <= WATCH_TILES && !!before && (before[city.id] ?? WATCH_TILES + 1) - d >= WATCH_CLOSING;
    // once on its way it stays hunted while the track stays near
    if (station || closing || (d <= WATCH_TILES && rival.hunted?.includes(city.id)))
      hunted.push(city.id);
  }
  rival.watch = watch;
  rival.hunted = hunted;
}

/** The town where the player loads the most people and mail. */
export function playerBestTown(state: GameState): number | undefined {
  const sent = new Map<number, number>();
  for (const s of state.stations) {
    const town = state.stationEconomy.get(s.id)?.passengerTownId;
    const flow = state.stationFlow.get(s.id);
    if (town === undefined || !flow) continue;
    const n = (flow.lastYear.passengers?.sent ?? 0) + (flow.year.passengers?.sent ?? 0);
    if (n > 0) sent.set(town, (sent.get(town) ?? 0) + n);
  }
  return [...sent].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
}
