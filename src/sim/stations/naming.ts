/** Default station naming (SPEC §6.1: "defaults to the nearest city name, with 'Junction',
 * 'Mine', 'Crossing' etc. suffixes when not in a city, e.g. 'Harlow Coal Mine'"). */
import { INDUSTRIES } from "../../data/industries";
import type { StationType } from "../../data/stations";
import { STATION_TYPE_DEFS } from "../../data/stations";
import type { City, Industry } from "../economy/types";
import type { TrackGraph } from "../track/graph";
import type { GameMap } from "../map/types";
import { stationCatchmentTiles } from "./placement";

function nearestCity(map: GameMap, cities: readonly City[], tile: number): City | null {
  const cx = tile % map.width;
  const cy = Math.floor(tile / map.width);
  let best: City | null = null;
  let bestDist = Infinity;
  for (const city of cities) {
    for (const t of city.tiles) {
      const tx = t % map.width;
      const ty = Math.floor(t / map.width);
      const d = Math.hypot(tx - cx, ty - cy);
      if (d < bestDist) {
        bestDist = d;
        best = city;
      }
    }
  }
  return best;
}

/** Nearest industry within `tile`'s catchment for the given station type, if any (the "Coal
 * Mine" in "Harlow Coal Mine"). */
function nearestIndustryInCatchment(
  map: GameMap,
  industries: readonly Industry[],
  tile: number,
  type: StationType,
): Industry | null {
  const cx = tile % map.width;
  const cy = Math.floor(tile / map.width);
  const catchment = stationCatchmentTiles(map, tile, STATION_TYPE_DEFS[type].catchmentRadius);
  let best: Industry | null = null;
  let bestDist = Infinity;
  for (const idx of catchment) {
    const industryId = map.industryId[idx] as number;
    if (industryId < 0) continue;
    const industry = industries[industryId];
    if (!industry) continue;
    const ix = idx % map.width;
    const iy = Math.floor(idx / map.width);
    const d = Math.hypot(ix - cx, iy - cy);
    if (d < bestDist) {
      bestDist = d;
      best = industry;
    }
  }
  return best;
}

/** True if a track junction (3+ edges) sits directly next to `tile` — the "Junction" suffix case.
 * (`tile` itself can never be a junction: only a dead-end or straight-through tile can take a
 * station at all, per src/sim/stations/placement.ts.) */
function nextToJunction(graph: TrackGraph, tile: number): boolean {
  return graph.neighborsOf(tile).some((n) => graph.edgesAt(n).length >= 3);
}

/** Which side of the town the tile is on: "North" ... "West", or "Central" near its middle. */
function sideOf(map: GameMap, city: City, tile: number): string {
  const dx = (tile % map.width) - city.anchorX;
  const dy = Math.floor(tile / map.width) - city.anchorY;
  if (Math.hypot(dx, dy) < 2) return "Central";
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "East" : "West";
  return dy > 0 ? "South" : "North";
}

/** Second names in the manner of real stations, once the side of the town is taken as well. */
const MORE_NAMES = ["Road", "Park", "Bridge", "Gate", "Hill", "Market", "Green", "Yard"] as const;

/** Picks a default name for a new station at `tile`. When it is taken, a town's next station is called after its side ("Harlow North"), then
 * "Harlow Road", "Harlow Park" and so on (Phase 111: not "Harlow 2" ... "Harlow 8"); numbers only when all of those are used. */
export function defaultStationName(
  map: GameMap,
  graph: TrackGraph,
  cities: readonly City[],
  industries: readonly Industry[],
  tile: number,
  type: StationType,
  existingNames: ReadonlySet<string>,
): string {
  const named = (town: City, what: string): string => {
    const join = (extra: string): string => [town.name, extra, what].filter(Boolean).join(" ");
    const options = ["", sideOf(map, town, tile), ...MORE_NAMES].map(join);
    const free = options.find((name) => !existingNames.has(name));
    return free ?? numbered(join(""));
  };
  const numbered = (base: string): string => {
    if (!existingNames.has(base)) return base;
    let n = 2;
    while (existingNames.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  };

  const town = cities[map.cityId[tile] as number];
  if (town) return named(town, "");
  const nearest = nearestCity(map, cities, tile);
  if (!nearest) return numbered(STATION_TYPE_DEFS[type].name);
  const industry = nearestIndustryInCatchment(map, industries, tile, type);
  if (industry) return named(nearest, INDUSTRIES[industry.type].name);
  return named(nearest, nextToJunction(graph, tile) ? "Junction" : "Crossing");
}
