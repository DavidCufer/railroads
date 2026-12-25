/**
 * Real World tab region cards (SPEC §4.4: "card per region, with a small preview thumbnail
 * rendered from the map data"). Draws one pixel per tile at the region's native grid size (a
 * region is at most 192x144, so this is cheap and only ever runs once per card) using the same
 * flat terrain palette the overview zoom bucket uses, then lets CSS scale it down with
 * `image-rendering: pixelated` for a crisp, retro thumbnail rather than a blurry resize.
 */
import { decodeUint8 } from "../sim/regions/codec";
import { terrainName } from "../sim/map/terrain";
import type { RegionJson } from "../sim/regions/types";
import { TERRAIN_COLORS } from "./palette";
import { hexToRgb } from "./color";

const TERRAIN_RGB: Record<string, [number, number, number]> = Object.fromEntries(
  Object.entries(TERRAIN_COLORS).map(([terrain, hex]) => [terrain, hexToRgb(hex)]),
);

const CITY_DOT_RGB: [number, number, number] = [242, 181, 68];

interface Thumbnail {
  width: number;
  height: number;
  /** Terrain ids, one byte per tile. */
  terrain: ArrayLike<number>;
  /** Largest first: a big town's dot is drawn, and stays, before a village's. */
  towns: ReadonlyArray<{ x: number; y: number; population: number }>;
  /** Dot size in tiles. */
  dot: (population: number) => number;
}

export function drawMapThumbnail(canvas: HTMLCanvasElement, map: Thumbnail): void {
  canvas.width = map.width;
  canvas.height = map.height;
  canvas.style.imageRendering = "pixelated";
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(map.width, map.height);
  for (let i = 0; i < map.terrain.length; i++) {
    const [r, g, b] = TERRAIN_RGB[terrainName(map.terrain[i] as number)] ?? [0, 0, 0];
    image.data[i * 4] = r;
    image.data[i * 4 + 1] = g;
    image.data[i * 4 + 2] = b;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  for (const town of map.towns) {
    const size = map.dot(town.population);
    const x = Math.round(town.x) - Math.floor(size / 2);
    const y = Math.round(town.y) - Math.floor(size / 2);
    if (size > 1) {
      ctx.fillStyle = "rgba(20, 16, 10, 0.75)";
      ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
    }
    ctx.fillStyle = `rgb(${CITY_DOT_RGB[0]}, ${CITY_DOT_RGB[1]}, ${CITY_DOT_RGB[2]})`;
    ctx.fillRect(x, y, size, size);
  }
}

export function renderRegionThumbnail(region: RegionJson): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  drawMapThumbnail(canvas, {
    width: region.width,
    height: region.height,
    terrain: decodeUint8(region.terrainB64),
    // the towns already founded at the region's start year
    towns: region.cities
      .filter((c) => c.tiles.length > 0)
      .sort((a, b) => b.population - a.population)
      .map((c) => ({ x: c.anchorX, y: c.anchorY, population: c.population })),
    dot: () => 1,
  });
  return canvas;
}
