/** What the Line tool draws on the map (Phase 114): the first place, the partners with their yearly profit, the planned
 * stations and the line dragged by a finger. Screen coordinates, over everything else. */
import { TILE_SIZE, type Camera } from "./camera";
import {
  GHOST_BUILDABLE_COLOR,
  GHOST_CASING_COLOR,
  STATION_CATCHMENT_BORDER,
  STATION_CATCHMENT_FILL,
} from "./palette";

export interface LineMark {
  key: string;
  /** World px. */
  x: number;
  y: number;
  /** The yearly profit, once planned. */
  label?: string;
  good: boolean;
}

export interface LineOverlay {
  from?: { x: number; y: number };
  marks: LineMark[];
  stations: Array<{ x: number; y: number; radius: number }>;
  drag?: { x: number; y: number };
}

export interface MarkHit {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const GOOD = "#7FD67A";
const POOR = "#C9C4B5";
const PLATE = "rgba(16, 34, 27, 0.94)";
const PILL_H = 20;
/** How far above the place its mark stands. */
const LIFT = 14;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Draws the overlay and returns where each mark can be tapped. `covered` are screen areas under other controls. */
export function drawLineOverlay(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  overlay: LineOverlay,
  covered: readonly Rect[],
): MarkHit[] {
  const at = (p: { x: number; y: number }) => camera.worldToScreen(p.x, p.y, viewportW, viewportH);
  const hits: MarkHit[] = [];
  ctx.save();

  for (const st of overlay.stations) {
    const c = at(st);
    const half = (st.radius + 0.5) * TILE_SIZE * camera.zoom;
    ctx.fillStyle = STATION_CATCHMENT_FILL;
    ctx.fillRect(c.x - half, c.y - half, half * 2, half * 2);
    ctx.strokeStyle = STATION_CATCHMENT_BORDER;
    ctx.lineWidth = 2;
    ctx.strokeRect(c.x - half, c.y - half, half * 2, half * 2);
    dot(ctx, c.x, c.y, 6, GHOST_BUILDABLE_COLOR);
  }

  if (overlay.from) {
    const c = at(overlay.from);
    for (const [color, width] of [
      [GHOST_CASING_COLOR, 6],
      [GHOST_BUILDABLE_COLOR, 3],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 16, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (overlay.drag) {
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = GHOST_BUILDABLE_COLOR;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(overlay.drag.x, overlay.drag.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Marks stand just above the place, so the name on the map stays readable. Every dot first, so a figure is never under a
  // neighbour's dot; then the figures, best first, where there is room.
  for (const m of overlay.marks) {
    const c = at(m);
    dot(ctx, c.x, c.y - LIFT, m.label ? 5 : 4, m.good ? GOOD : POOR);
    hits.push({ key: m.key, x: c.x - 14, y: c.y - LIFT - 14, w: 28, h: 28 + LIFT / 2 });
  }
  const placed: Rect[] = [...covered];
  if (overlay.from) {
    const c = at(overlay.from);
    placed.push({ x: c.x - 18, y: c.y - 18, w: 36, h: 36 });
  }
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const m of overlay.marks) {
    if (!m.label) continue;
    const c = at(m);
    const w = ctx.measureText(m.label).width + 14;
    const spots: Rect[] = [
      { x: c.x - w / 2, y: c.y - LIFT - 8 - PILL_H, w, h: PILL_H },
      { x: c.x - w / 2, y: c.y + LIFT - 4, w, h: PILL_H },
      { x: c.x + 10, y: c.y - LIFT - PILL_H / 2, w, h: PILL_H },
      { x: c.x - 10 - w, y: c.y - LIFT - PILL_H / 2, w, h: PILL_H },
    ];
    const spot = spots.find(
      (r) =>
        r.x >= 2 &&
        r.y >= 2 &&
        r.x + r.w <= viewportW - 2 &&
        r.y + r.h <= viewportH - 2 &&
        !placed.some((o) => overlaps(o, r)),
    );
    if (!spot) continue;
    placed.push(spot);
    ctx.fillStyle = PLATE;
    ctx.beginPath();
    ctx.roundRect(spot.x, spot.y, spot.w, spot.h, PILL_H / 2);
    ctx.fill();
    ctx.strokeStyle = m.good ? GOOD : POOR;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = m.good ? GOOD : POOR;
    ctx.fillText(m.label, spot.x + spot.w / 2, spot.y + spot.h / 2 + 0.5);
    hits.push({ key: m.key, ...spot });
  }
  ctx.restore();
  return hits;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = GHOST_CASING_COLOR;
  ctx.lineWidth = 2;
  ctx.stroke();
}
