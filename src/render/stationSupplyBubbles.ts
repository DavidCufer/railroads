/**
 * Station supply bubbles on the map (STYLE §5: "Reuse the same pictograms on the map (station
 * supply bubbles) and in panels"). A small, self-contained addition — deliberately its own file
 * rather than a change to src/render/stations.ts, so it stays out of the way of any other work
 * touching that renderer.
 */
import { CARGO, type CargoType } from "../data/cargo";
import { cargoIconDataUrl } from "../ui/icons";
import type { GameState } from "../sim/state";
import { Camera, TILE_SIZE } from "./camera";
import { stationTopExtent, stationWorldOf } from "./stations";

const BUBBLE_RADIUS = 9;
const MAX_BUBBLES_PER_STATION = 2;
const MIN_ZOOM = 0.75;
const BADGE_COLOR = "#F2E8D5";
/** The palest cargo colours are made for the dark panels; on the cream badge they are drawn darker instead. */
const BADGE_CARGO_COLOR: Partial<Record<CargoType, string>> = {
  passengers: "#2B3A42",
  silverBars: "#66707C",
  enrichedUranium: "#5E7D14",
};

function badgeColor(cargo: CargoType): string {
  return BADGE_CARGO_COLOR[cargo] ?? CARGO[cargo].color;
}

const bubbleImages = new Map<CargoType, HTMLImageElement>();

function getBubbleImage(cargo: CargoType): HTMLImageElement {
  let img = bubbleImages.get(cargo);
  if (!img) {
    img = new Image();
    img.src = cargoIconDataUrl(cargo, badgeColor(cargo));
    bubbleImages.set(cargo, img);
  }
  return img;
}

/** The (up to two) top supplied cargo types a station shows as bubbles. */
function topSupplied(state: GameState, station: GameState["stations"][number]): CargoType[] {
  const economy = state.stationEconomy.get(station.id);
  if (!economy) return [];
  return (Object.entries(economy.supply) as Array<[CargoType, number]>)
    .filter(([, amount]) => amount > 0.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_BUBBLES_PER_STATION)
    .map(([cargo]) => cargo);
}

/** Screen-space point just above a station's building and its supply bubbles (if drawn) — where
 * floating delivery labels stack upward from, so they never sit on top of the bubbles. */
export function stationLabelAnchor(
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
  station: GameState["stations"][number],
): { x: number; y: number } {
  const size = TILE_SIZE * camera.zoom;
  const tx = station.tile % state.map.width;
  const ty = Math.floor(station.tile / state.map.width);
  const screen = camera.worldToScreen(
    (tx + 0.5) * TILE_SIZE,
    (ty + 0.5) * TILE_SIZE,
    viewportW,
    viewportH,
  );
  let y = screen.y - size * stationTopExtent(station, stationWorldOf(state)) - 4;
  if (camera.zoom >= MIN_ZOOM && topSupplied(state, station).length > 0) {
    const r = BUBBLE_RADIUS * Math.min(1.3, camera.zoom);
    y -= r * 2 + 6;
  }
  return { x: screen.x, y };
}

/** Draws up to two small pictogram bubbles above each station showing its top supplied cargo
 * types, once the camera is zoomed in enough for them to be legible. */
export function drawStationSupplyBubbles(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
): void {
  if (camera.zoom < MIN_ZOOM) return;
  const size = TILE_SIZE * camera.zoom;
  const r = BUBBLE_RADIUS * Math.min(1.3, camera.zoom);

  for (const station of state.stations) {
    const top = topSupplied(state, station);
    if (top.length === 0) continue;

    const tx = station.tile % state.map.width;
    const ty = Math.floor(station.tile / state.map.width);
    const screen = camera.worldToScreen(
      (tx + 0.5) * TILE_SIZE,
      (ty + 0.5) * TILE_SIZE,
      viewportW,
      viewportH,
    );
    if (
      screen.x < -size ||
      screen.x > viewportW + size ||
      screen.y < -size * 2 ||
      screen.y > viewportH + size
    ) {
      continue;
    }

    const rowY = screen.y - size * stationTopExtent(station, stationWorldOf(state)) - r - 3;
    const spacing = r * 2 + 3;
    const startX = screen.x - ((top.length - 1) * spacing) / 2;
    top.forEach((cargo, i) => {
      const bx = startX + i * spacing;
      // Cream badge with a cargo-coloured ring, so dark cargoes (coal) still read; a small tail
      // points down at the station.
      ctx.beginPath();
      ctx.moveTo(bx - r * 0.35, rowY + r * 0.85);
      ctx.lineTo(bx, rowY + r * 1.45);
      ctx.lineTo(bx + r * 0.35, rowY + r * 0.85);
      ctx.closePath();
      ctx.fillStyle = BADGE_COLOR;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, rowY, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(20, 16, 10, 0.25)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, rowY - 0.5, r, 0, Math.PI * 2);
      ctx.fillStyle = BADGE_COLOR;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = badgeColor(cargo);
      ctx.stroke();
      const img = getBubbleImage(cargo);
      if (img.complete && img.naturalWidth > 0) {
        const s = r * 1.3;
        ctx.drawImage(img, bx - s / 2, rowY - s / 2, s, s);
      }
    });
  }
}
