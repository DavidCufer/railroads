/**
 * Markers for industries and stations when zoomed out (Phase 25B, 102): below the zoom where the
 * baked industry art is legible each industry is a badge with the picture of its main cargo and
 * each station a white-bordered dot in the station colour. They fade in between `MARKER_FADE_START`
 * and `MARKER_FULL_ZOOM`, so the art and the marker cross-fade instead of popping. Screen-space, drawn
 * every frame (cached badges); picking is tile based, so a tap on the dot's tile still hits.
 */
import { CARGO } from "../data/cargo";
import { INDUSTRIES } from "../data/industries";
import type { CargoType } from "../data/cargo";
import type { IndustryType } from "../data/industries";
import type { GameMap } from "../sim/map/types";
import type { Industry } from "../sim/economy/types";
import type { Station } from "../sim/stations/types";
import { Camera, TILE_SIZE } from "./camera";
import { drawCargoBadge, type BadgeShape } from "./cargoBadge";
import { MINIMAP_STATION_COLOR } from "./palette";

/** Zoom at (and below) which markers are fully opaque. */
export const MARKER_FULL_ZOOM = 0.5;
/** Zoom at (and above) which markers are gone. */
export const MARKER_FADE_START = 0.8;
/** Badge radius from zoom 0.25 up; it shrinks to `INDUSTRY_MARKER_FAR_RADIUS_PX` when the whole map is in view. */
export const INDUSTRY_MARKER_RADIUS_PX = 8;
export const INDUSTRY_MARKER_FAR_RADIUS_PX = 5;
const FAR_ZOOM = 0.1;
export const STATION_MARKER_RADIUS_PX = 4;

export function industryMarkerRadius(zoom: number): number {
  const t = Math.min(1, Math.max(0, (zoom - FAR_ZOOM) / (0.25 - FAR_ZOOM)));
  const r =
    INDUSTRY_MARKER_FAR_RADIUS_PX + t * (INDUSTRY_MARKER_RADIUS_PX - INDUSTRY_MARKER_FAR_RADIUS_PX);
  return Math.round(r * 2) / 2;
}

/** Works that buy a cargo get a square badge, places that only ship a round one. */
export function industryMarkerShape(type: IndustryType): BadgeShape {
  const def = INDUSTRIES[type];
  const buys = Object.keys(def.consumes).length + Object.keys(def.acceptancePoints).length > 0;
  return buys ? "square" : "round";
}

export function markerAlpha(zoom: number): number {
  const t = (MARKER_FADE_START - zoom) / (MARKER_FADE_START - MARKER_FULL_ZOOM);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/** The cargo whose colour marks an industry: its biggest product, else its first input. */
export function mainCargoOf(type: IndustryType): CargoType | null {
  const def = INDUSTRIES[type];
  let best: CargoType | null = null;
  let bestAmount = 0;
  for (const [cargo, amount] of Object.entries(def.produces) as Array<[CargoType, number]>) {
    if (amount > bestAmount) {
      best = cargo;
      bestAmount = amount;
    }
  }
  return (
    best ??
    (Object.keys(def.consumes)[0] as CargoType | undefined) ??
    // a pure customer (the Mint) is coloured by what it buys
    (Object.keys(def.acceptancePoints)[0] as CargoType | undefined) ??
    null
  );
}

export function industryMarkerColor(type: IndustryType): string {
  const cargo = mainCargoOf(type);
  return cargo ? CARGO[cargo].color : "#B8BDC4";
}

function dot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  outline: string,
  outlineWidth: number,
): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = outlineWidth;
  ctx.strokeStyle = outline;
  ctx.stroke();
}

export function drawZoomMarkers(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  map: GameMap,
  industries: readonly Industry[],
  stations: readonly Station[],
): void {
  const alpha = markerAlpha(camera.zoom);
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const m = INDUSTRY_MARKER_RADIUS_PX + 4;
  const r = industryMarkerRadius(camera.zoom);
  industries.forEach((ind, i) => {
    // Only industries the map still lists on their tile (demolition/tests clear the map).
    if ((map.industryId[ind.y * map.width + ind.x] as number) !== i) return;
    const s = camera.worldToScreen(
      (ind.x + 0.5) * TILE_SIZE,
      (ind.y + 0.5) * TILE_SIZE,
      viewportW,
      viewportH,
    );
    if (s.x < -m || s.y < -m || s.x > viewportW + m || s.y > viewportH + m) return;
    const cargo = mainCargoOf(ind.type);
    if (cargo) drawCargoBadge(ctx, cargo, industryMarkerShape(ind.type), s.x, s.y, r);
  });
  for (const st of stations) {
    const x = st.tile % map.width;
    const y = Math.floor(st.tile / map.width);
    const s = camera.worldToScreen(
      (x + 0.5) * TILE_SIZE,
      (y + 0.5) * TILE_SIZE,
      viewportW,
      viewportH,
    );
    if (s.x < -m || s.y < -m || s.x > viewportW + m || s.y > viewportH + m) continue;
    dot(ctx, s.x, s.y, STATION_MARKER_RADIUS_PX, MINIMAP_STATION_COLOR, "#FFFFFF", 2);
    ctx.beginPath();
    ctx.arc(s.x, s.y, STATION_MARKER_RADIUS_PX + 1.25, 0, Math.PI * 2);
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = "rgba(14,14,18,0.8)";
    ctx.stroke();
  }
  ctx.restore();
}
